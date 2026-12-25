// @vitest-environment node
// The locked data layer (kit/runtime/db/**) at the source. Everything dialect-dependent runs on SQLite always and on
// MySQL when TEST_MYSQL_URL points at a server where `test_*` schemas may be created (the kit gate provides one).
import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { sql, type CompiledQuery, type DatabaseConnection, type Dialect, type Driver, type GeneratedAlways, type Kysely } from 'kysely'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { runWithContext } from '../runtime/api/context'
import { databaseChecks } from '../runtime/db/checks'
import { runDbCli, runShellCommand } from '../runtime/db/cli'
import { newId, now, setClock, setIdGenerator } from '../runtime/db/clock'
import { openDatabase, parseDatabaseUrl } from '../runtime/db/connect'
import { appliedMigrations, backupSqlite, backupsToPrune, verifySqliteFile, migrateDown, migrateReset, migrateUp, schemaState, type Migrations } from '../runtime/db/migrate'
import { DbTimeoutError } from '../runtime/db/mysql'
import { audited, created, fromJson, isUniqueViolation, softDeleted, toJson, touched, withTransaction, writeAudit } from '../runtime/db/repo'
import { retryTransient, transientKind, type RetryEvent } from '../runtime/db/resilient'
import { addLiveUnique, baseMigration, dropLiveUnique, liveValue, standardColumns, type BaseTables } from '../runtime/db/schema'
import { createTestDb, mysqlSkipNotice, mysqlTestUrl, type TestDb } from '../runtime/testing/test-db'

interface Things { id: string; name: string; count: number; createdAt: string; updatedAt: string; deletedAt: string | null; liveName: GeneratedAlways<string | null> }
interface Schema extends BaseTables { things: Things }

const migrations: Migrations = {
  '0001_base': baseMigration,
  '0002_things': {
    up: async (db) => {
      await standardColumns(db.schema.createTable('things'))
        .addColumn('name', 'varchar(191)', (c) => c.notNull())
        .addColumn('count', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('liveName', 'varchar(191)', (c) => c.generatedAlwaysAs(liveValue('name')))
        .execute()
    },
    down: async (db) => { await db.schema.dropTable('things').execute() },
  },
}

const MYSQL = mysqlTestUrl() !== null
const DIALECTS = MYSQL ? (['sqlite', 'mysql'] as const) : (['sqlite'] as const)
if (!MYSQL) mysqlSkipNotice('every MySQL case of kit/tests/runtime-db.spec.ts (npm run gate:kit runs them)')

const open: TestDb<any>[] = []
async function testDb(options: Parameters<typeof createTestDb>[0] = {}): Promise<TestDb<Schema>> {
  const db = await createTestDb<Schema>({ label: 'kit', ...options })
  open.push(db)
  return db
}
afterAll(async () => { for (const db of open.splice(0)) await db.cleanup() })
afterEach(() => { setClock(); setIdGenerator() })

// --- fault injection: a dialect whose connections fail on demand, underneath the retry layer -------------------------
const fault = (fields: Record<string, unknown>, message = 'injected') => Object.assign(new Error(message), fields)
const DEADLOCK = () => fault({ errno: 1213, code: 'ER_LOCK_DEADLOCK' }, 'Deadlock found when trying to get lock')
const LOCK_WAIT = () => fault({ errno: 1205, code: 'ER_LOCK_WAIT_TIMEOUT' })
const RESET = () => fault({ code: 'ECONNRESET' }, 'read ECONNRESET')
const REFUSED = () => fault({ code: 'ECONNREFUSED' }, 'connect ECONNREFUSED')
const CLOSED = () => fault({ fatal: true }, "Can't add new command when connection is in closed state")
const DUPLICATE = () => fault({ errno: 1062, code: 'ER_DUP_ENTRY' }, 'Duplicate entry')

interface Flaky {
  /** Fail the next `times` statements matching `on` (after they ran, when `applied` is set — a lost acknowledgement). */
  failQuery(on: RegExp, error: () => Error, times?: number, applied?: boolean): void
  failAcquire(error: () => Error, times?: number): void
  /** Every statement that reached the (flaky) connection. */
  sent: string[]
  acquired: number
  wrap(dialect: Dialect): Dialect
}

function flaky(): Flaky {
  const queries: { on: RegExp; error: () => Error; times: number; applied: boolean }[] = []
  let acquire: { error: () => Error; times: number } | undefined
  const state: Flaky = {
    sent: [],
    acquired: 0,
    failQuery: (on, error, times = 1, applied = false) => { queries.push({ on, error, times, applied }) },
    failAcquire: (error, times = 1) => { acquire = { error, times } },
    wrap: (dialect) => ({
      createQueryCompiler: () => dialect.createQueryCompiler(),
      createAdapter: () => dialect.createAdapter(),
      createIntrospector: (db: Kysely<any>) => dialect.createIntrospector(db),
      createDriver: (): Driver => {
        const inner = dialect.createDriver()
        const real = new WeakMap<DatabaseConnection, DatabaseConnection>()
        return {
          init: () => inner.init(),
          destroy: () => inner.destroy(),
          async acquireConnection() {
            if (acquire && acquire.times > 0) { acquire.times--; throw acquire.error() }
            state.acquired++
            const connection = await inner.acquireConnection()
            const wrapped: DatabaseConnection = {
              async executeQuery<R>(query: CompiledQuery) {
                state.sent.push(query.sql)
                const hit = queries.find((q) => q.times > 0 && q.on.test(query.sql))
                if (hit) {
                  hit.times--
                  if (hit.applied) await connection.executeQuery<R>(query)
                  throw hit.error()
                }
                return connection.executeQuery<R>(query)
              },
              streamQuery: (query, chunkSize) => connection.streamQuery(query, chunkSize),
            }
            real.set(wrapped, connection)
            return wrapped
          },
          beginTransaction: (connection, settings) => inner.beginTransaction(connection, settings),
          commitTransaction: (connection) => inner.commitTransaction(connection),
          rollbackTransaction: (connection) => inner.rollbackTransaction(connection),
          releaseConnection: (connection) => inner.releaseConnection(real.get(connection) ?? connection),
        }
      },
    }),
  }
  return state
}

async function flakyDb(dialect: 'sqlite' | 'mysql', retries = 2) {
  const f = flaky()
  const events: RetryEvent[] = []
  const database = await testDb({ migrations, dialect, options: { retries, backoffMs: 1, wrapDialect: f.wrap, onRetry: (e) => events.push(e), ...(dialect === 'sqlite' ? { connectTimeoutMs: 1 } : {}) } }) // SQLite: no lock budget, so `retries` is the bound
  f.sent.length = 0
  const count = async () => Number((await database.db.selectFrom('things').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()).n)
  const insert = (name: string) => database.db.insertInto('things').values({ ...created(), name, count: 0 }).execute()
  return { f, events, database, db: database.db, count, insert }
}

// ---------------------------------------------------------------------------------------------------------------------

describe('DATABASE_URL', () => {
  const mysqlUrl = ['mysql://app', 'p%40ss@db.internal:3307/shop_db'].join(':')

  it('selects the dialect', () => {
    expect(parseDatabaseUrl('sqlite:./data/app.db')).toEqual({ dialect: 'sqlite', file: './data/app.db' })
    expect(parseDatabaseUrl('sqlite:/var/data/app.db')).toEqual({ dialect: 'sqlite', file: '/var/data/app.db' })
    expect(parseDatabaseUrl('sqlite::memory:')).toEqual({ dialect: 'sqlite', file: ':memory:' })
    expect(parseDatabaseUrl(mysqlUrl)).toEqual({ dialect: 'mysql', host: 'db.internal', port: 3307, user: 'app', password: 'p@ss', database: 'shop_db' })
    // TLS is opt-in through the URL, and nothing else may ride along (a typo must not quietly mean "no TLS")
    for (const on of ['true', '1', 'required']) expect(parseDatabaseUrl(`${mysqlUrl}?ssl=${on}`)).toMatchObject({ dialect: 'mysql', database: 'shop_db', ssl: true })
    for (const off of ['false', '0']) expect(parseDatabaseUrl(`${mysqlUrl}?ssl=${off}`)).not.toHaveProperty('ssl')
    for (const bad of ['?ssl=yes', '?sslmode=require', '?ssl=true&x=1', '?ssl=false&ssl=true', '?tls=true']) {
      expect(() => parseDatabaseUrl(mysqlUrl + bad), bad).toThrow('the only option a mysql:// URL takes is ?ssl=true')
      try { parseDatabaseUrl(mysqlUrl + bad) } catch (e) { expect((e as Error).message).not.toContain('p@ss') }
    }
    expect(parseDatabaseUrl(mysqlUrl.replace(':3307', ''))).toMatchObject({ port: 3306 })
  })

  it('rejects what it cannot use without ever repeating the URL (it may hold a password)', () => {
    for (const bad of [['postgres://u', 'hunter2@h/db'].join(':'), 'sqlite:', ['mysql://u', 'hunter2@/db'].join(':'), ['mysql://u', 'hunter2@host'].join(':'), 'hunter2']) {
      let message = ''
      try { parseDatabaseUrl(bad) } catch (e) { message = (e as Error).message }
      expect(message, bad).toMatch(/^DATABASE_URL: /)
      expect(message, bad).not.toContain('hunter2')
    }
  })
})

describe('clock and ids', () => {
  it('timestamps are ISO-8601 UTC strings, ids are UUIDs, and both can be pinned', () => {
    expect(now()).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    setClock(() => new Date('2030-05-05T05:05:05.000Z'))
    setIdGenerator(() => 'fixed')
    expect([now(), newId()]).toEqual(['2030-05-05T05:05:05.000Z', 'fixed'])
    expect(created()).toEqual({ id: 'fixed', createdAt: '2030-05-05T05:05:05.000Z', updatedAt: '2030-05-05T05:05:05.000Z', deletedAt: null })
    expect(touched()).toEqual({ updatedAt: '2030-05-05T05:05:05.000Z' })
    expect(softDeleted()).toEqual({ deletedAt: '2030-05-05T05:05:05.000Z', updatedAt: '2030-05-05T05:05:05.000Z' })
    expect(fromJson(toJson(['a']), [])).toEqual(['a'])
    expect(fromJson('{broken', ['fallback'])).toEqual(['fallback'])
    expect(fromJson(null, 1)).toBe(1)
  })
})

describe.each(DIALECTS)('migrations on %s', (dialect) => {
  it('up -> down -> up with one migration set; base tables carry the standard columns', async () => {
    const { db } = await testDb({ dialect })
    const names = Object.keys(migrations)
    expect(await appliedMigrations(db)).toBeNull()
    expect(await schemaState(db, migrations)).toMatchObject({ state: 'behind', pending: names, current: null, expected: '0002_things' })

    expect((await migrateUp(db, migrations)).map((r) => `${r.migrationName} ${r.direction} ${r.status}`)).toEqual(['0001_base Up Success', '0002_things Up Success'])
    expect(await schemaState(db, migrations)).toEqual({ state: 'ok', current: '0002_things', expected: '0002_things', pending: [], unknown: [] })
    const columns = async () => Object.fromEntries((await db.introspection.getTables()).map((t) => [t.name, t.columns.map((c) => c.name).sort()]))
    const up = await columns()
    expect(up.users).toEqual(['createdAt', 'deletedAt', 'email', 'id', 'name', 'roles', 'subject', 'updatedAt'])
    expect(up.audit).toEqual(['action', 'actor', 'after', 'before', 'id', 'target', 'traceId', 'ts'])
    expect(up.service_tokens).toEqual(['createdAt', 'deletedAt', 'expiresAt', 'hash', 'id', 'lastUsedAt', 'name', 'revokedAt', 'roles', 'updatedAt'])
    // (SQLite's table_info does not list a generated column; MySQL does)
    expect(up.things!.filter((c) => c !== 'liveName')).toEqual(['count', 'createdAt', 'deletedAt', 'id', 'name', 'updatedAt'])

    expect((await migrateDown(db, migrations)).map((r) => `${r.migrationName} ${r.direction}`)).toEqual(['0002_things Down'])
    expect(await schemaState(db, migrations)).toMatchObject({ state: 'behind', pending: ['0002_things'], current: '0001_base' })
    await migrateReset(db, migrations)
    expect(await appliedMigrations(db)).toEqual([])
    expect(Object.keys(await columns()).filter((t) => ['users', 'audit', 'service_tokens', 'things'].includes(t))).toEqual([])

    await migrateUp(db, migrations)
    expect(await columns()).toEqual(up)
    expect(await migrateUp(db, migrations)).toEqual([])
  })

  it('a database with a migration this build does not know is "ahead", and a migration without down() is refused', async () => {
    const { db } = await testDb({ dialect, migrations })
    expect(await schemaState(db, { '0001_base': baseMigration })).toMatchObject({ state: 'ahead', unknown: ['0002_things'] })
    await expect(migrateUp(db, { ...migrations, '0003_oneway': { up: async () => {} } })).rejects.toThrow(/0003_oneway has no down\(\)/)
  })

  it('a failing migration reports which one and leaves the database on the previous version', async () => {
    const { db } = await testDb({ dialect, migrations })
    const broken: Migrations = { ...migrations, '0003_broken': { up: async (d) => { await d.schema.createTable('things').addColumn('id', 'integer').execute() }, down: async () => {} } }
    await expect(migrateUp(db, broken)).rejects.toThrow(/migrate up failed at 0003_broken/)
    expect(await appliedMigrations(db)).toEqual(['0001_base', '0002_things'])
  })
})

describe.each(DIALECTS)('audit + soft delete on %s', (dialect) => {
  it('audited() commits the write and its audit row together, with actor and trace id from the request context', async () => {
    const { db } = await testDb({ dialect, migrations })
    const row = { ...created(), name: 'a', count: 1 }
    const result = await runWithContext({ traceId: 'trace-abc', user: { subject: 'u-7', roles: [] } }, () =>
      audited(db, { action: 'thing.create' }, async (trx) => {
        await trx.insertInto('things').values(row).execute()
        return { result: row.id, target: `thing:${row.id}`, after: row }
      }),
    )
    expect(result).toBe(row.id)
    const audit = await db.selectFrom('audit').selectAll().execute()
    expect(audit).toHaveLength(1)
    expect(audit[0]).toMatchObject({ actor: 'u-7', action: 'thing.create', target: `thing:${row.id}`, before: null, traceId: 'trace-abc' })
    expect(JSON.parse(audit[0]!.after!)).toEqual(row)
    expect(audit[0]!.ts).toMatch(/Z$/)
  })

  it('a write that fails leaves neither data nor audit; an unchanged write leaves no audit; outside a request the actor is system', async () => {
    const { db } = await testDb({ dialect, migrations })
    await expect(
      audited(db, { action: 'thing.create', target: 'thing:x' }, async (trx) => {
        await trx.insertInto('things').values({ ...created(), name: 'never', count: 0 }).execute()
        throw new Error('validation failed after the insert')
      }),
    ).rejects.toThrow('validation failed')
    expect(await db.selectFrom('things').selectAll().execute()).toEqual([])
    expect(await db.selectFrom('audit').selectAll().execute()).toEqual([])

    await audited(db, { action: 'thing.sync', target: 'thing:y' }, async () => ({ result: null, before: { n: 1 }, after: { n: 1 } }))
    expect(await db.selectFrom('audit').selectAll().execute()).toEqual([])
    await audited(db, { action: 'thing.sync', target: 'thing:y' }, async () => ({ result: null, before: { n: 1 }, after: { n: 2 } }))
    await writeAudit(db, { action: 'job.run', target: 'job:nightly', actor: 'cron' })
    expect((await db.selectFrom('audit').select(['actor', 'action', 'traceId']).orderBy('action').execute())).toEqual([
      { actor: 'cron', action: 'job.run', traceId: null },
      { actor: 'system', action: 'thing.sync', traceId: null },
    ])
    await expect(audited(db, { action: 'thing.x' }, async () => ({ result: 1 }))).rejects.toThrow(/no target/)
  })

  it('soft delete keeps the row and hides it from live reads', async () => {
    const { db } = await testDb({ dialect, migrations })
    const a = { ...created(), name: 'a', count: 0 }
    const b = { ...created(), name: 'b', count: 0 }
    await db.insertInto('things').values([a, b]).execute()
    await db.updateTable('things').set(softDeleted()).where('id', '=', a.id).execute()
    expect((await db.selectFrom('things').select('id').where('deletedAt', 'is', null).execute()).map((r) => r.id)).toEqual([b.id])
    const all = await db.selectFrom('things').select(['id', 'deletedAt']).orderBy('name').execute()
    expect(all.map((r) => r.deletedAt === null)).toEqual([false, true])
  })
})

// fix4 B5: a project that already shipped its create-table migration adds the rule in a NEW migration. DROP INDEX
// differs between the engines — the helpers hide that, and refuse to start when live duplicates exist.
describe.each(DIALECTS)('addLiveUnique / dropLiveUnique for an existing table on %s', (dialect) => {
  interface Orders { id: string; name: string; createdAt: string; updatedAt: string; deletedAt: string | null; liveName: GeneratedAlways<string | null> }
  const shipped: Migrations = {
    '0001_base': baseMigration,
    '0002_orders': {
      up: async (db) => { await standardColumns(db.schema.createTable('orders')).addColumn('name', 'varchar(191)', (c) => c.notNull()).execute() },
      down: async (db) => { await db.schema.dropTable('orders').execute() },
    },
  }
  const withRule: Migrations = { ...shipped, '0003_orders_live_name': { up: (db) => addLiveUnique(db, 'orders', 'name'), down: (db) => dropLiveUnique(db, 'orders', 'name') } }
  const order = (name: string, deleted = false) => ({ ...created(), name, ...(deleted ? softDeleted() : {}) })

  it('up on a table with data, down, and up again: live names become unique, deleted ones do not count', async () => {
    const database = await testDb({ dialect, migrations: shipped })
    const db = database.db as unknown as Kysely<{ orders: Orders }>
    await db.insertInto('orders').values([order('kept'), order('gone', true), order('gone', true), order('gone')]).execute()

    expect((await migrateUp(database.db, withRule)).map((r) => `${r.migrationName} ${r.status}`)).toEqual(['0003_orders_live_name Success'])
    expect(await db.selectFrom('orders').select(['name', 'liveName']).orderBy('createdAt').orderBy('id').execute()).toHaveLength(4)
    expect((await db.selectFrom('orders').select('liveName').where('deletedAt', 'is not', null).execute()).map((r) => r.liveName)).toEqual([null, null])
    const refused = await db.insertInto('orders').values(order('kept')).execute().then(() => null, (e: unknown) => e)
    expect(isUniqueViolation(refused)).toBe(true)
    await db.insertInto('orders').values(order('new')).execute()

    // down: index and column are gone on this engine, the rows are untouched, duplicates are possible again
    expect((await migrateDown(database.db, withRule)).map((r) => `${r.migrationName} ${r.direction}`)).toEqual(['0003_orders_live_name Down'])
    expect(await schemaState(database.db, shipped)).toMatchObject({ state: 'ok' })
    await db.insertInto('orders').values(order('new')).execute()
    expect(await db.selectFrom('orders').select('name').where('name', '=', 'new').execute()).toHaveLength(2)

    // and now `up` refuses — before it changes anything — because two live rows share a name
    const again = await migrateUp(database.db, withRule).then(() => null, (e: Error) => e)
    expect(`${again?.message} ${(again?.cause as Error | undefined)?.message ?? ''}`).toMatch(/orders\.name: 1 value\(s\) are used by more than one live row/)
    expect(await schemaState(database.db, shipped)).toMatchObject({ state: 'ok' })
    await db.updateTable('orders').set(softDeleted()).where('name', '=', 'new').execute()
    await migrateUp(database.db, withRule)
    expect(await schemaState(database.db, withRule)).toMatchObject({ state: 'ok' })
  })

  it('names can be chosen', async () => {
    const database = await testDb({ dialect, migrations: shipped })
    await addLiveUnique(database.db, 'orders', 'name', { liveColumn: 'activeName', index: 'orders_active_name_uq', length: 100 })
    const db = database.db as unknown as Kysely<{ orders: Orders & { activeName: GeneratedAlways<string | null> } }>
    await db.insertInto('orders').values(order('a')).execute()
    expect((await db.selectFrom('orders').select('activeName').executeTakeFirstOrThrow()).activeName).toBe('a')
    await dropLiveUnique(database.db, 'orders', 'name', { liveColumn: 'activeName', index: 'orders_active_name_uq' })
    await addLiveUnique(database.db, 'orders', 'name') // the defaults: liveName, orders_live_name_uq
    expect((await (database.db as unknown as Kysely<{ orders: Orders }>).selectFrom('orders').select('liveName').executeTakeFirstOrThrow()).liveName).toBe('a')
  })
})

// M8 (review t1097): "unique among live rows" by check-then-insert lets two concurrent requests both through.
// liveValue() + a UNIQUE index makes the database refuse the second one, on both engines.
describe.each(DIALECTS)('unique among live rows on %s', (dialect) => {
  const unique: Migrations = {
    ...migrations,
    '0003_things_unique': {
      up: async (db) => { await db.schema.createIndex('things_live_name_uq').on('things').column('liveName').unique().execute() },
      down: async (db) => { await (dialect === 'mysql' ? db.schema.dropIndex('things_live_name_uq').on('things') : db.schema.dropIndex('things_live_name_uq')).execute() },
    },
  }
  const createThing = (db: Kysely<Schema>, name: string) =>
    audited(db, { action: 'thing.create' }, async (trx) => {
      const row = { ...created(), name, count: 0 }
      await trx.insertInto('things').values(row).execute()
      return { result: row.id, target: `thing:${row.id}`, after: row }
    })

  it('a second live row with the same value is refused as a unique violation; a soft-deleted row frees the value', async () => {
    const { db } = await testDb({ dialect, migrations: unique })
    const first = await createThing(db, 'taken')
    const error = await createThing(db, 'taken').then(() => null, (e: unknown) => e)
    expect(isUniqueViolation(error)).toBe(true)
    expect(isUniqueViolation(new Error('boom'))).toBe(false)
    expect(isUniqueViolation(DEADLOCK())).toBe(false)
    expect(await db.selectFrom('audit').select('id').execute()).toHaveLength(1) // the refused write left no audit row
    expect((await db.selectFrom('things').select(['name', 'liveName']).execute())).toEqual([{ name: 'taken', liveName: 'taken' }])

    await db.updateTable('things').set(softDeleted()).where('id', '=', first).execute()
    expect((await db.selectFrom('things').select('liveName').executeTakeFirstOrThrow()).liveName).toBeNull()
    await createThing(db, 'taken') // the name is free again
    await createThing(db, 'another')
    // renaming a live row onto a taken name is refused too
    expect(isUniqueViolation(await db.updateTable('things').set({ name: 'taken' }).where('name', '=', 'another').execute().then(() => null, (e: unknown) => e))).toBe(true)
    // migrate down removes it again (reversible)
    expect((await migrateDown(db, unique)).map((r) => r.migrationName)).toEqual(['0003_things_unique'])
  })

  it('concurrent creates of one value: exactly one is stored', async () => {
    const { db } = await testDb({ dialect, migrations: unique, options: { poolMax: 8 } })
    const results = await Promise.all(Array.from({ length: 8 }, () => createThing(db, 'race').then(() => 'ok', (e: unknown) => (isUniqueViolation(e) ? 'duplicate' : `other: ${(e as Error).message}`))))
    expect(results.filter((r) => r === 'ok')).toHaveLength(1)
    expect(results.filter((r) => r === 'duplicate')).toHaveLength(7)
    expect(await db.selectFrom('things').select('id').execute()).toHaveLength(1)
    expect(await db.selectFrom('audit').select('id').execute()).toHaveLength(1)
  })
})

describe('transient errors — what is retried and what is not', () => {
  it('classifies', () => {
    expect([DEADLOCK(), LOCK_WAIT()].map(transientKind)).toEqual(['lock', 'lock'])
    expect(transientKind(fault({ code: 'ERR_SQLITE_ERROR', errcode: 5 }))).toBe('lock') // SQLITE_BUSY
    expect(transientKind(fault({ code: 'ERR_SQLITE_ERROR', errcode: 261 }))).toBe('lock') // SQLITE_BUSY_RECOVERY
    expect(transientKind(fault({ code: 'ERR_SQLITE_ERROR', errcode: 19 }))).toBeNull() // SQLITE_CONSTRAINT
    expect([REFUSED(), fault({ code: 'EPIPE' }), fault({ code: 'POOL_ACQUIRE_TIMEOUT' }), fault({}, "Can't add new command when connection is in closed state")].map(transientKind)).toEqual(['unsent', 'unsent', 'unsent', 'unsent'])
    expect([RESET(), fault({ code: 'PROTOCOL_CONNECTION_LOST' }), fault({ errno: 2013 })].map(transientKind)).toEqual(['connection', 'connection', 'connection'])
    for (const permanent of [DUPLICATE(), fault({ errno: 1064 }), new DbTimeoutError('QUERY_TIMEOUT', 5), new Error('boom'), null, 'text']) expect(transientKind(permanent)).toBeNull()
  })

  it('retryTransient is bounded and backs off', async () => {
    const attempts: number[] = []
    await expect(retryTransient(async (n) => { attempts.push(n); throw DEADLOCK() }, { retries: 2, backoffMs: 1 })).rejects.toThrow(/Deadlock/)
    expect(attempts).toEqual([0, 1, 2])
    expect(await retryTransient(async (n) => { if (n < 1) throw REFUSED(); return 'ok' }, { backoffMs: 1 })).toBe('ok')
    const never = vi.fn(async () => { throw DUPLICATE() })
    await expect(retryTransient(never, { backoffMs: 1 })).rejects.toThrow(/Duplicate/)
    expect(never).toHaveBeenCalledTimes(1)
    await expect(retryTransient(async () => { throw DEADLOCK() }, { retries: 0 })).rejects.toThrow()
  })

  it('retryTransient budgets: no new attempt once `budgetMs` is spent; a lock is retried past `retries` while `lockBudgetMs` lasts', async () => {
    // L9: a connect that already used the whole deadline is not started again (the deadline is not (1 + retries) x timeout)
    let attempts = 0
    await expect(retryTransient(async () => { attempts++; await new Promise((r) => setTimeout(r, 40)); throw REFUSED() }, { retries: 5, backoffMs: 1, budgetMs: 30 })).rejects.toMatchObject({ code: 'ECONNREFUSED' })
    expect(attempts).toBe(1)
    attempts = 0
    await expect(retryTransient(async () => { attempts++; throw REFUSED() }, { retries: 2, backoffMs: 1, budgetMs: 5000 })).rejects.toMatchObject({ code: 'ECONNREFUSED' })
    expect(attempts).toBe(3) // fast failures are still retried
    // M7: lock errors keep being retried while the lock budget lasts — other kinds are not
    attempts = 0
    const started = Date.now()
    await expect(retryTransient(async () => { attempts++; throw LOCK_WAIT() }, { retries: 0, backoffMs: 5, lockBudgetMs: 120 })).rejects.toMatchObject({ errno: 1205 })
    expect(attempts).toBeGreaterThan(2)
    expect(Date.now() - started).toBeGreaterThanOrEqual(110)
    attempts = 0
    await expect(retryTransient(async () => { attempts++; throw REFUSED() }, { retries: 0, backoffMs: 5, lockBudgetMs: 120 })).rejects.toMatchObject({ code: 'ECONNREFUSED' })
    expect(attempts).toBe(1)
  })

  describe.each(DIALECTS)('fault injection on %s', (dialect) => {
    it('a deadlock on a write is replayed and applied exactly once', async () => {
      const t = await flakyDb(dialect)
      t.f.failQuery(/insert into .things./i, DEADLOCK)
      await t.insert('a')
      expect(await t.count()).toBe(1)
      expect(t.events).toEqual([{ attempt: 1, kind: 'lock', error: 'Deadlock found when trying to get lock' }])
      expect(t.f.sent.filter((s) => /insert into/i.test(s))).toHaveLength(2)
    })

    it('gives up after the configured number of retries', async () => {
      const t = await flakyDb(dialect, 2)
      t.f.failQuery(/insert into/i, LOCK_WAIT, 10)
      await expect(t.insert('a')).rejects.toMatchObject({ errno: 1205 })
      expect(t.f.sent.filter((s) => /insert into/i.test(s))).toHaveLength(3) // 1 + 2 retries
      expect(t.events.map((e) => e.attempt)).toEqual([1, 2])
    })

    it('a permanent error is not retried', async () => {
      const t = await flakyDb(dialect)
      t.f.failQuery(/insert into/i, DUPLICATE)
      await expect(t.insert('a')).rejects.toMatchObject({ errno: 1062 })
      expect(t.f.sent.filter((s) => /insert into/i.test(s))).toHaveLength(1)
      expect(t.events).toEqual([])
    })

    it('a connection lost mid-flight replays a read but never a write (it may have been applied)', async () => {
      const t = await flakyDb(dialect)
      t.f.failQuery(/^select/i, RESET)
      expect(await t.count()).toBe(0) // the read came back after one retry, on a fresh connection
      expect(t.events.map((e) => e.kind)).toEqual(['connection'])

      t.f.failQuery(/insert into/i, RESET, 1, true) // applied on the server, acknowledgement lost
      await expect(t.insert('once')).rejects.toMatchObject({ code: 'ECONNRESET' })
      expect(t.f.sent.filter((s) => /insert into/i.test(s))).toHaveLength(1)
      expect(await t.count()).toBe(1) // a replay would have made it 2
    })

    it('failing to get a connection is retried — nothing was sent yet', async () => {
      const t = await flakyDb(dialect)
      t.f.failAcquire(REFUSED, 2)
      await t.insert('a')
      expect(await t.count()).toBe(1)
      expect(t.events.map((e) => e.kind)).toEqual(['unsent', 'unsent'])
      t.f.failAcquire(REFUSED, 5)
      await expect(t.insert('b')).rejects.toMatchObject({ code: 'ECONNREFUSED' })
    })

    it('inside a transaction a statement is never replayed on its own; withTransaction() replays the whole unit', async () => {
      const t = await flakyDb(dialect)
      t.f.failQuery(/insert into .things./i, DEADLOCK)
      await expect(t.db.transaction().execute(async (trx) => { await trx.insertInto('things').values({ ...created(), name: 'x', count: 0 }).execute() })).rejects.toMatchObject({ errno: 1213 })
      expect(t.f.sent.filter((s) => /insert into/i.test(s))).toHaveLength(1)
      expect(await t.count()).toBe(0)

      let runs = 0
      t.f.failQuery(/update .things./i, DEADLOCK)
      await withTransaction(t.db, async (trx) => {
        runs++
        await trx.insertInto('things').values({ ...created(), name: `run ${runs}`, count: 0 }).execute()
        await trx.updateTable('things').set({ count: 5 }).execute()
      }, { backoffMs: 1 })
      expect(runs).toBe(2)
      // the first run was rolled back as a whole: only the second run's row exists
      expect(await t.db.selectFrom('things').select(['name', 'count']).execute()).toEqual([{ name: 'run 2', count: 5 }])

      let failed = 0
      await expect(withTransaction(t.db, async () => { failed++; throw DUPLICATE() }, { backoffMs: 1 })).rejects.toMatchObject({ errno: 1062 })
      expect(failed).toBe(1)
    })

    // H1 (review t1097): the COMMIT is applied, its acknowledgement is lost, and the ROLLBACK Kysely sends next fails
    // on the dead connection with mysql2's "closed state" message — which used to be classified `unsent` and replayed.
    it('a COMMIT whose acknowledgement is lost is never replayed: the unit runs once and fails COMMIT_OUTCOME_UNKNOWN', async () => {
      const t = await flakyDb(dialect)
      t.f.failQuery(/^commit$/i, () => fault({ code: 'ECONNRESET', fatal: true }, 'read ECONNRESET'), 1, true)
      t.f.failQuery(/^rollback$/i, CLOSED, 5)
      let runs = 0
      const row = { ...created(), name: 'once', count: 0 }
      const outcome = await audited(t.db, { action: 'thing.create' }, async (trx) => {
        runs++
        await trx.insertInto('things').values({ ...row, id: newId() }).execute()
        return { result: row.id, target: `thing:${row.id}`, after: row }
      }).then(() => 'ok', (e: Error & { code?: string }) => e)
      const audit = Number((await t.db.selectFrom('audit').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()).n)
      expect({ runs, things: await t.count(), audit, commits: t.f.sent.filter((s) => /^commit$/i.test(s)).length }).toEqual({ runs: 1, things: 1, audit: 1, commits: 1 })
      expect(outcome).toMatchObject({ name: 'CommitOutcomeUnknownError', code: 'COMMIT_OUTCOME_UNKNOWN' })
      expect(transientKind(outcome)).toBeNull()
      expect((outcome as Error).cause).toMatchObject({ code: 'ECONNRESET' })
      expect(t.events).toEqual([])
      // the pool is usable afterwards
      await t.insert('next')
      expect(await t.count()).toBe(2)
    })

    // K1 (review 2): the timeout destroys the connection, so the ROLLBACK Kysely sends next fails with mysql2's
    // "closed state" message — which replaced the QUERY_TIMEOUT and, being `unsent`, replayed the whole unit 3 times.
    it('a QUERY_TIMEOUT inside a transaction: the unit runs once and the caller gets QUERY_TIMEOUT, not the failed ROLLBACK', async () => {
      const t = await flakyDb(dialect)
      t.f.failQuery(/update .things./i, () => fault({ name: 'DbTimeoutError', code: 'QUERY_TIMEOUT' }, 'query exceeded 300 ms'))
      t.f.failQuery(/^rollback$/i, CLOSED, 5)
      let runs = 0
      const outcome = await withTransaction(t.db, async (trx) => {
        runs++
        await trx.insertInto('things').values({ ...created(), name: `run ${runs}`, count: 0 }).execute()
        await trx.updateTable('things').set({ count: 5 }).execute()
      }, { backoffMs: 1 }).then(() => 'ok', (e: Error) => e)
      expect(outcome).toMatchObject({ code: 'QUERY_TIMEOUT', message: 'query exceeded 300 ms' })
      expect(runs).toBe(1)
      expect(t.events).toEqual([])
      expect(t.f.sent.filter((s) => /update .things./i.test(s))).toHaveLength(1)
    })

    it('a ROLLBACK that fails for another reason than a dead connection is not hidden', async () => {
      const t = await flakyDb(dialect)
      t.f.failQuery(/^rollback$/i, () => fault({ errno: 1064, code: 'ER_PARSE_ERROR' }, 'rollback refused'))
      await expect(t.db.transaction().execute(async () => { throw new Error('unit failed') })).rejects.toMatchObject({ message: 'rollback refused' })
    })

    it('a COMMIT the database itself refused (deadlock) is known to have failed: the unit is replayed', async () => {
      const t = await flakyDb(dialect)
      t.f.failQuery(/^commit$/i, DEADLOCK)
      let runs = 0
      await withTransaction(t.db, async (trx) => { runs++; await trx.insertInto('things').values({ ...created(), name: `run ${runs}`, count: 0 }).execute() }, { backoffMs: 1 })
      expect(runs).toBe(2)
      expect(await t.db.selectFrom('things').select('name').execute()).toEqual([{ name: 'run 2' }])
    })
  })

  it('SQLite: a real SQLITE_BUSY from a second writer is classified as a lock and retried, bounded', async () => {
    const first = await testDb({ dialect: 'sqlite', migrations })
    const events: RetryEvent[] = []
    const second = openDatabase<Schema>({ url: first.url, connectTimeoutMs: 100, retries: 1, backoffMs: 1, onRetry: (e) => events.push(e) })
    try {
      await first.db.transaction().execute(async (trx) => {
        await trx.insertInto('things').values({ ...created(), name: 'holds the write lock', count: 0 }).execute()
        await expect(second.db.insertInto('things').values({ ...created(), name: 'blocked', count: 0 }).execute()).rejects.toMatchObject({ code: 'ERR_SQLITE_ERROR' })
      })
      expect(events.length).toBeGreaterThanOrEqual(1)
      expect(new Set(events.map((e) => e.kind))).toEqual(new Set(['lock']))
      // once the lock is gone the same statement goes through
      await second.db.insertInto('things').values({ ...created(), name: 'after', count: 0 }).execute()
      expect(await second.db.selectFrom('things').select('name').orderBy('name').execute()).toEqual([{ name: 'after' }, { name: 'holds the write lock' }])
    } finally {
      await second.close()
    }
  })

  // M7 (review t1097): node:sqlite is synchronous — a busy_timeout of seconds froze the whole process (every request,
  // /health/live) for (1 + retries) x timeout. The wait is now short slices with asynchronous pauses in between.
  it('SQLite: waiting for a locked database never blocks the event loop for long, and still waits out a short lock', async () => {
    const first = await testDb({ dialect: 'sqlite', migrations })
    const second = openDatabase<Schema>({ url: first.url, connectTimeoutMs: 1000, retries: 2, backoffMs: 1 })
    let last = performance.now()
    let longestStall = 0
    const ticker = setInterval(() => { const t = performance.now(); longestStall = Math.max(longestStall, t - last); last = t }, 5)
    const insert = (name: string) => second.db.insertInto('things').values({ ...created(), name, count: 0 }).execute()
    try {
      await second.ping()
      // (a) the lock outlives the whole budget: the statement fails after about connectTimeoutMs, in small steps
      await first.db.transaction().execute(async (trx) => {
        await trx.insertInto('things').values({ ...created(), name: 'holds the write lock', count: 0 }).execute()
        const started = performance.now()
        last = started
        await expect(insert('blocked')).rejects.toMatchObject({ code: 'ERR_SQLITE_ERROR' })
        const waited = performance.now() - started
        expect(waited).toBeGreaterThanOrEqual(900)
        expect(waited).toBeLessThan(2500)
      })
      expect(longestStall).toBeLessThan(500) // one slice is 50 ms; it was ~3000 ms with timeout 1000 and 2 retries
      // (b) the lock goes away while the statement waits: it succeeds, as it did with the long blocking wait
      const holder = first.db.transaction().execute(async (trx) => {
        await trx.insertInto('things').values({ ...created(), name: 'short lock', count: 0 }).execute()
        await new Promise((resolve) => setTimeout(resolve, 300))
      })
      await new Promise((resolve) => setTimeout(resolve, 50))
      await insert('patient')
      await holder
      expect((await second.db.selectFrom('things').select('name').orderBy('name').execute()).map((r) => r.name)).toEqual(['holds the write lock', 'patient', 'short lock'])
      // (c) a transaction is patient in the same way (audited() = withTransaction with the database's own settings)
      const again = first.db.transaction().execute(async (trx) => {
        await trx.updateTable('things').set({ count: 1 }).execute()
        await new Promise((resolve) => setTimeout(resolve, 300))
      })
      await new Promise((resolve) => setTimeout(resolve, 50))
      await audited(second.db, { action: 'thing.create', target: 'thing:t' }, async (trx) => {
        await trx.insertInto('things').values({ ...created(), name: 'in a transaction', count: 0 }).execute()
        return { result: null, after: { name: 'in a transaction' } }
      })
      await again
      expect(longestStall).toBeLessThan(500)
    } finally {
      clearInterval(ticker)
      await second.close()
    }
  })

  it('an unreachable server fails within the deadline, after bounded retries, and readiness reports it', async () => {
    const events: RetryEvent[] = []
    const url = ['mysql://nobody', 'x@127.0.0.1:1/nothing'].join(':') // port 1: nothing listens
    const database = openDatabase<Schema>({ url, connectTimeoutMs: 500, retries: 1, backoffMs: 5, onRetry: (e) => events.push(e) })
    try {
      const started = Date.now()
      await expect(database.ping()).rejects.toMatchObject({ code: 'ECONNREFUSED' })
      expect(Date.now() - started).toBeLessThan(3000)
      expect(events.map((e) => e.kind)).toEqual(['unsent'])
      const report = await Promise.all(databaseChecks(database, migrations).map((c) => c.run().then(() => 'ok', (e: Error) => `${e.constructor.name}: ${e.message}`)))
      expect(report).toEqual(['HealthCheckError: unreachable', 'HealthCheckError: unknown'])
    } finally {
      await database.close()
    }
  })
})

// Finding #12 (semgrep spawn-shell-true): the backup hook is started as an explicit shell with the command line as one
// argument. It is still a shell command line — pipes, &&, variables — because that is what an operator writes.
describe('DB_BACKUP_CMD runner', () => {
  it('runs the configured command line in a shell and returns its exit code', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kit-test-hook-'))
    try {
      const out = join(dir, 'dump.txt')
      const before = process.env.KIT_TEST_HOOK_OUT
      process.env.KIT_TEST_HOOK_OUT = out
      try {
        expect(runShellCommand('printf dump | tr a-z A-Z > "$KIT_TEST_HOOK_OUT" && test -s "$KIT_TEST_HOOK_OUT"')).toBe(0)
      } finally {
        if (before === undefined) delete process.env.KIT_TEST_HOOK_OUT
        else process.env.KIT_TEST_HOOK_OUT = before
      }
      expect(readFileSync(out, 'utf8')).toBe('DUMP')
      expect(runShellCommand('exit 7')).toBe(7)
      expect(runShellCommand('no-such-command-kit-test 2>/dev/null')).toBe(127)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('the locked runtime starts no process with `shell: true`', () => {
    for (const file of ['db/cli.ts', 'db/migrate.ts', 'jobs/runner.ts', 'jobs/lock.ts']) expect(readFileSync(join(__dirname, '../runtime', file), 'utf8'), file).not.toMatch(/shell:\s*true/)
  })
})

describe('readiness checks', () => {
  it('ok on a migrated database; "schema behind" names the pending migration; a closed database is unreachable', async () => {
    const database = await testDb({ dialect: 'sqlite', migrations })
    const run = (m: Migrations) => Promise.all(databaseChecks(database, m).map((c) => c.run().then(() => 'ok', (e: Error) => e.message)))
    expect(await run(migrations)).toEqual(['ok', 'ok'])
    expect(await run({ ...migrations, '0003_next': { up: async () => {}, down: async () => {} } })).toEqual(['ok', 'schema behind: 1 pending migration(s): 0003_next'])
    expect(await run({ '0001_base': baseMigration })).toEqual(['ok', 'schema ahead: the database has migration(s) this build does not know: 0002_things'])
    await database.close()
    expect(await run(migrations)).toEqual(['unreachable', 'unknown'])
  })
})

describe('db commands', () => {
  const cli = (database: TestDb<Schema>, env: Record<string, string> = {}, hook?: (cmd: string) => number) => {
    const lines: string[] = []
    const run = (...argv: string[]) => runDbCli(argv, { url: database.url, migrations, out: (l) => lines.push(l), env, runBackupCommand: hook, seed: async (d) => { if (!(await d.db.selectFrom('things').select('id').where('id', '=', 'seed-1').executeTakeFirst())) await d.db.insertInto('things').values({ ...created(), id: 'seed-1', name: 'seeded', count: 0 }).execute() } })
    return { run, lines }
  }

  it('SQLite: check / migrate / seed / status, and a file copy before a migration touches existing data', async () => {
    const database = await testDb({ dialect: 'sqlite' })
    const { run, lines } = cli(database)
    expect(await run('check')).toBe(1)
    expect(await run('migrate')).toBe(0) // `migrate` = `migrate up`
    expect(lines.filter((l) => l.startsWith('backup'))).toEqual([]) // a new database has nothing to back up
    expect(lines.at(-1)).toBe('schema ok (0002_things)')
    expect([await run('check'), await run('seed'), await run('seed')]).toEqual([0, 0, 0])
    expect(await database.db.selectFrom('things').select('id').execute()).toEqual([{ id: 'seed-1' }])

    expect(await run('migrate', 'down')).toBe(0)
    const backups = join(dirname((database.target as { file: string }).file), 'backups')
    expect(readdirSync(backups)).toHaveLength(1)
    lines.length = 0
    expect(await run('migrate', 'status')).toBe(0)
    expect(lines).toEqual(['applied  0001_base', 'pending  0002_things'])
    expect(await run('migrate', 'up', '--no-backup')).toBe(0)
    expect(readdirSync(backups)).toHaveLength(1)
    for (const bad of [['nope'], ['migrate', 'sideways'], ['check', '--force'], []]) expect(await run(...bad)).toBe(2)
  })

  // H2 (review t1097): another connection holds a read snapshot (the running API, a job, the old container), so the
  // WAL cannot be checkpointed — a plain file copy then misses pages or is malformed.
  it('SQLite: the backup is a consistent, verified snapshot while another connection holds a read', async () => {
    const database = await testDb({ dialect: 'sqlite', migrations })
    const file = (database.target as { file: string }).file
    const reader = new DatabaseSync(file)
    try {
      reader.exec('BEGIN')
      reader.prepare('select count(*) from things').get()
      for (let i = 0; i < 40; i++) await database.db.insertInto('things').values({ ...created(), name: `row ${i} ${'x'.repeat(400)}`, count: i }).execute()
      const copy = (await backupSqlite(database, '2026-01-01T00:00:00.000Z'))!
      expect(copy).toMatch(/backups\/.*\.20260101T000000000Z\.bak$/)
      const backup = new DatabaseSync(copy, { readOnly: true })
      try {
        expect(backup.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }])
        expect((backup.prepare('select count(*) as n from things').get() as { n: number }).n).toBe(40)
      } finally { backup.close() }
      // the same stamp twice never overwrites an earlier backup
      const again = (await backupSqlite(database, '2026-01-01T00:00:00.000Z'))!
      expect(again).not.toBe(copy)
      expect(existsSync(copy) && existsSync(again)).toBe(true)
    } finally {
      reader.exec('ROLLBACK')
      reader.close()
    }
  })

  it('SQLite: a backup that cannot be taken or does not verify refuses the migration (exit 3, schema untouched)', async () => {
    const database = await testDb({ dialect: 'sqlite', migrations: { '0001_base': baseMigration } })
    const file = (database.target as { file: string }).file
    writeFileSync(join(dirname(file), 'backups'), 'not a directory') // the backup cannot be written
    const { run, lines } = cli(database)
    expect(await run('migrate', 'up')).toBe(3)
    expect(lines.at(-1)).toMatch(/^REFUSED: the backup before migrating failed/)
    expect(await schemaState(database.db, migrations)).toMatchObject({ state: 'behind', pending: ['0002_things'] })
    expect(await run('migrate', 'down')).toBe(3)
    expect(await appliedMigrations(database.db)).toEqual(['0001_base'])

    // a copy that is not a healthy database is rejected by the verification
    const broken = join(dirname(file), 'broken.bak')
    writeFileSync(broken, Buffer.concat([readFileSync(file).subarray(0, 100), Buffer.alloc(8192, 0x5a)]))
    expect(() => verifySqliteFile(broken)).toThrow(/backup verification failed/)
    expect(() => verifySqliteFile(file)).not.toThrow()
  })

  describe('retention of the SQLite backups', () => {
    const setup = async (days: number[]) => {
      const database = await testDb({ dialect: 'sqlite', migrations: { '0001_base': baseMigration } })
      const file = (database.target as { file: string }).file
      const dir = join(dirname(file), 'backups')
      mkdirSync(dir)
      const name = (day: number) => `${basename(file)}.202001${day}T000000000Z.bak`
      const good = (path: string) => { const db = new DatabaseSync(path); db.exec('create table kysely_migration (name)'); db.close() }
      for (const day of days) good(join(dir, name(day)))
      return { database, file, dir, name, left: () => readdirSync(dir).sort() }
    }

    it('picks the oldest by stamp then serial, of this database file only', () => {
      const b = (stamp: string) => `app.db.${stamp}.bak`
      const [old, mid, mid2, mid10, newest] = ['20260101T000000000Z', '20260102T000000000Z', '20260102T000000000Z-2', '20260102T000000000Z-10', '20260103T000000000Z'].map(b) as [string, string, string, string, string]
      expect(backupsToPrune([newest, mid10, old, mid2, mid], 'app.db', 2)).toEqual([old, mid, mid2])
      expect(backupsToPrune([old, newest], 'app.db', 2)).toEqual([])
      expect(backupsToPrune([old, newest], 'app.db', 0)).toEqual([])
      const others = ['jobs.db.20250101T000000000Z.bak', 'my-app.db.20250101T000000000Z.bak', 'app.db.before-rename.bak', `${old}.gz`, 'app.db']
      expect(backupsToPrune([...others, old, newest], 'app.db', 1)).toEqual([old])
      expect(backupsToPrune([`${old}.partial`, mid, newest], 'app.db', 1)).toEqual([mid])
    })

    it('counts only good backups, and asks about no more of them than it has to', () => {
      const names = [1, 2, 3, 4, 5].map((day) => `app.db.2026010${day}T000000000Z.bak`)
      const prune = (keep: number, ...broken: number[]) => {
        const asked: number[] = []
        const old = backupsToPrune(names, 'app.db', keep, (name) => { const day = names.indexOf(name) + 1; asked.push(day); return !broken.includes(day) })
        return { old: old.map((name) => names.indexOf(name) + 1), asked }
      }
      expect(prune(2)).toEqual({ old: [1, 2, 3], asked: [5, 4] })
      expect(prune(2, 5)).toEqual({ old: [1, 2], asked: [5, 4, 3] })
      expect(prune(1, 2, 3)).toEqual({ old: [1, 2, 3, 4], asked: [5] })
      expect(prune(2, 2, 3, 4, 5)).toEqual({ old: [], asked: [5, 4, 3, 2, 1] })
      expect(prune(5, 5)).toEqual({ old: [], asked: [] })
    })

    it('keeps everything unless DB_BACKUPS_KEEP is set', async () => {
      for (const env of [{}, { DB_BACKUPS_KEEP: '' }, { DB_BACKUPS_KEEP: '0' }]) {
        const { database, left } = await setup([10, 11, 12])
        expect(await cli(database, env).run('migrate', 'up')).toBe(0)
        expect(left()).toHaveLength(4)
      }
    })

    it('migrate up and predeploy keep the newest n, the one just taken included; other commands, down too, delete nothing', async () => {
      const { database, name, left } = await setup([10, 11, 12])
      const { run, lines } = cli(database, { DB_BACKUPS_KEEP: '2', DB_MIGRATE_ON_DEPLOY: '1' })
      for (const other of [['migrate', 'status'], ['check'], ['nope']]) await run(...other)
      expect(left()).toHaveLength(3)
      expect(await run('migrate', 'up')).toBe(0)
      expect(left()).toHaveLength(2)
      expect(left()[0]).toBe(name(12))
      expect(lines.slice(-3)).toEqual(['backups: keeping the newest 2', `backup removed: ${name(10)}`, `backup removed: ${name(11)}`])
      expect(await run('migrate', 'down')).toBe(0)
      expect(left()).toHaveLength(3)
      expect(left()).toContain(name(12))
      expect(await run('predeploy')).toBe(0)
      expect(left()).toHaveLength(2)
      expect(left()).not.toContain(name(12))
    })

    it('a failed backup leaves no file, and a broken or empty leftover of an older kit takes no place in the count', async () => {
      const { database, dir, name, left } = await setup([10])
      const failAfterWrite = (damage: (file: string) => void) => ({
        ...database,
        db: database.db.withPlugin({
          transformQuery: ({ node }) => node,
          transformResult: async ({ result }) => {
            for (const file of readdirSync(dir).filter((f) => f.endsWith('.partial'))) damage(join(dir, file))
            return result
          },
        }),
      })
      await expect(backupSqlite(failAfterWrite((file) => writeFileSync(file, 'x'.repeat(8192))), now())).rejects.toThrow(/backup verification failed/)
      await expect(backupSqlite(failAfterWrite(() => { throw new Error('disk is full') }), now())).rejects.toThrow('backup failed: disk is full')
      expect(left()).toEqual([name(10)])

      writeFileSync(join(dir, name(11)), '')
      writeFileSync(join(dir, name(12)), readFileSync(join(dir, name(10))).subarray(0, 4096)) // cut off by a full disk
      const { run, lines } = cli(database, { DB_BACKUPS_KEEP: '1' })
      expect(await run('migrate', 'up', '--no-backup')).toBe(0)
      expect(left()).toEqual([name(10), name(11), name(12)])
      expect(lines.filter((l) => l.startsWith('backup not counted'))).toEqual([
        expect.stringMatching(`${name(12)}: backup verification failed`), `backup not counted: ${name(11)}: backup verification failed: no table kysely_migration`,
      ])
      // a good backup newer than the broken ones: now they go too
      expect(await run('migrate', 'down')).toBe(0)
      expect(await run('migrate', 'up', '--no-backup')).toBe(0)
      expect(left()).toHaveLength(1)
      expect(left()[0]).not.toMatch(/202001/)
    })

    it('a healthy database without the migration table is no backup: it does not push out a good one', async () => {
      const { database, dir, name, left } = await setup([10])
      const noTables = new DatabaseSync(join(dir, name(11)))
      noTables.exec('PRAGMA user_version = 1') // a file copy that missed the WAL: a header and nothing else
      noTables.close()
      expect(() => verifySqliteFile(join(dir, name(11)))).not.toThrow()
      expect(await cli(database, { DB_BACKUPS_KEEP: '1' }).run('migrate', 'up', '--no-backup')).toBe(0)
      expect(left()).toEqual([name(10), name(11)])
    })

    it('files SQLite left next to an old backup go with it', async () => {
      const { database, dir, name, left } = await setup([10, 11])
      for (const suffix of ['-journal', '-wal', '-shm']) for (const day of [10, 11]) writeFileSync(join(dir, name(day) + suffix), '')
      expect(await cli(database, { DB_BACKUPS_KEEP: '1' }).run('migrate', 'up', '--no-backup')).toBe(0)
      expect(left()).toEqual(['', '-journal', '-shm', '-wal'].map((suffix) => name(11) + suffix))
    })

    it('verifying a copy of a WAL database leaves no -wal or -shm file next to it', async () => {
      const { database, file, dir, name, left } = await setup([10])
      await sql`PRAGMA wal_checkpoint(TRUNCATE)`.execute(database.db)
      copyFileSync(file, join(dir, name(11)))
      expect(readFileSync(join(dir, name(11)))[18]).toBe(2) // the header says WAL
      expect(await cli(database, { DB_BACKUPS_KEEP: '1' }).run('migrate', 'up', '--no-backup')).toBe(0)
      expect(left()).toEqual([name(11)])
    })

    it('the unfinished copy of a killed backup is removed after a day, of this database only, with or without a limit', async () => {
      for (const env of [{}, { DB_BACKUPS_KEEP: '1' }]) {
        const { database, dir, name, left } = await setup([12])
        const leave = (partial: string, hoursAgo: number) => {
          writeFileSync(join(dir, partial), 'half a copy')
          const at = new Date(Date.now() - hoursAgo * 3_600_000)
          utimesSync(join(dir, partial), at, at)
          return partial
        }
        const abandoned = leave(`${name(10)}.partial`, 25)
        leave(`${name(10)}.partial-journal`, 25)
        // a running backup writes its journal once, at the start: only the age of the copy itself counts
        const kept = [leave(`${name(11)}.partial`, 23), leave(`${name(11)}.partial-journal`, 25), leave('jobs.db.20200110T000000000Z.bak.partial', 25), leave('by-hand.partial', 25)]
        const { run, lines } = cli(database, env)
        expect(await run('migrate', 'up', '--no-backup')).toBe(0)
        expect(left()).toEqual([name(12), ...kept].sort())
        expect(lines.filter((l) => l.startsWith('unfinished'))).toEqual([`unfinished backup removed: ${abandoned}`])
      }
    })

    it('a failed migration or a failed check deletes nothing', async () => {
      const { database, left } = await setup([10, 11, 12])
      expect(await cli(database, { DB_BACKUPS_KEEP: '1' }).run('predeploy')).toBe(1)
      expect(left()).toHaveLength(3)
      const lines: string[] = []
      const failing = { ...migrations, '0002_things': { up: async () => { throw new Error('boom') }, down: async () => {} } }
      expect(await runDbCli(['migrate', 'up'], { url: database.url, migrations: failing, env: { DB_BACKUPS_KEEP: '1' }, out: (l) => lines.push(l) })).toBe(1)
      expect(lines.at(-1)).toContain('boom')
      expect(left()).toHaveLength(4)
    })

    it('a limit that cannot be trusted deletes nothing and does not fail the command', async () => {
      for (const bad of ['all', '-1', '1.5', '2 weeks']) {
        const { database, left } = await setup([10, 11])
        const { run, lines } = cli(database, { DB_BACKUPS_KEEP: bad })
        expect(await run('migrate', 'up')).toBe(0)
        expect(lines.at(-1)).toBe(`backups not pruned: DB_BACKUPS_KEEP is not a whole number (0 = keep all): ${bad}`)
        expect(left()).toHaveLength(3)
      }
    })

    it('backupsKeep replaces the variable; when it throws nothing is deleted', async () => {
      const { database, left } = await setup([10, 11, 12])
      const lines: string[] = []
      const run = (backupsKeep: () => number) => runDbCli(['migrate', 'up', '--no-backup'], { url: database.url, migrations, env: { DB_BACKUPS_KEEP: '1' }, out: (l) => lines.push(l), backupsKeep })
      expect(await run(() => { throw new Error('settings unreadable') })).toBe(0)
      expect(lines.at(-1)).toBe('backups not pruned: settings unreadable')
      expect(await run(() => Number.NaN)).toBe(0)
      expect(left()).toHaveLength(3)
      expect(await run(() => 2)).toBe(0)
      expect(left()).toHaveLength(2)
    })

    it('goes on past a backup it cannot delete', async () => {
      const { database, dir, name, left } = await setup([11, 12])
      mkdirSync(join(dir, name(10))) // unlink of a directory fails
      const { run, lines } = cli(database, { DB_BACKUPS_KEEP: '1' })
      expect(await run('migrate', 'up', '--no-backup')).toBe(0)
      expect(left()).toEqual([name(10), name(12)])
      expect(lines.some((l) => l.startsWith(`backup not removed: ${name(10)}`))).toBe(true)
    })
  })

  // L7: `down` on a database that was never migrated used to create the migration tables — after which a MySQL
  // `up` was refused for lack of a backup of a database that "has data".
  it('migrate down on a database that was never migrated changes nothing', async () => {
    const database = await testDb({ dialect: 'sqlite' })
    const { run, lines } = cli(database)
    expect(await run('migrate', 'down')).toBe(0)
    expect(lines).toEqual(['nothing to revert'])
    expect(await appliedMigrations(database.db)).toBeNull()
    expect((await database.db.introspection.getTables({ withInternalKyselyTables: true })).map((t) => t.name)).toEqual([])
  })

  it('predeploy only checks — unless DB_MIGRATE_ON_DEPLOY=1, then it migrates first', async () => {
    const database = await testDb({ dialect: 'sqlite' })
    expect(await cli(database).run('predeploy')).toBe(1)
    expect(await appliedMigrations(database.db)).toBeNull()
    expect(await cli(database, { DB_MIGRATE_ON_DEPLOY: '1' }).run('predeploy')).toBe(0)
    expect(await appliedMigrations(database.db)).toEqual(['0001_base', '0002_things'])
    expect(await cli(database).run('predeploy')).toBe(0)
  })

  it('a database ahead of the code is never migrated', async () => {
    const database = await testDb({ dialect: 'sqlite', migrations: { ...migrations, '0003_future': { up: async () => {}, down: async () => {} } } })
    const { run, lines } = cli(database)
    expect(await run('migrate', 'up')).toBe(1)
    expect(lines.at(-1)).toContain('schema ahead')
  })

  it.skipIf(!MYSQL)('MySQL: refuses to migrate existing data without a backup — hook, explicit override, or nothing', async () => {
    const database = await testDb({ dialect: 'mysql' })
    // a database that was never migrated holds nothing: no backup needed
    expect(await cli(database).run('migrate', 'up')).toBe(0)
    const down = () => cli(database, { DB_MIGRATE_NO_BACKUP: '1' }).run('migrate', 'down')
    expect(await down()).toBe(0)

    const refused = cli(database)
    expect(await refused.run('migrate', 'up')).toBe(3)
    expect(refused.lines.at(-1)).toMatch(/^REFUSED: no backup before migrating MySQL/)
    expect(await schemaState(database.db, migrations)).toMatchObject({ state: 'behind' })

    const hook = vi.fn(() => 1)
    expect(await cli(database, { DB_BACKUP_CMD: 'dump-it' }, hook).run('migrate', 'up')).toBe(3)
    expect(hook).toHaveBeenCalledWith('dump-it')
    expect(await schemaState(database.db, migrations)).toMatchObject({ state: 'behind' })

    const ok = vi.fn(() => 0)
    expect(await cli(database, { DB_BACKUP_CMD: 'dump-it' }, ok).run('migrate', 'up')).toBe(0)
    expect(ok).toHaveBeenCalledTimes(1)
    expect(await down()).toBe(0)
    expect(await cli(database).run('migrate', 'up', '--no-backup')).toBe(0)
    expect(await schemaState(database.db, migrations)).toMatchObject({ state: 'ok' })
  })
})

describe.skipIf(!MYSQL)('MySQL: timeouts and dropped connections', () => {
  const admin = async (statement: string) => {
    const { createConnection } = await import('mysql2/promise')
    const url = new URL(mysqlTestUrl()!)
    const connection = await createConnection({ host: url.hostname, port: Number(url.port || 3306), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), allowPublicKeyRetrieval: true })
    try { await connection.query(statement) } finally { await connection.end() }
  }
  const connectionId = async (db: Kysely<Schema>) => Number((await sql<{ id: number }>`select connection_id() as id`.execute(db)).rows[0]!.id)

  // GHSA-f763-mv98-7rv9: Kysely's values are escaped on the client; with `\'` escaping this mode lets the quote end the literal.
  it('a value cannot leave its string literal when the server runs with NO_BACKSLASH_ESCAPES', async () => {
    const { db } = await testDb({ dialect: 'mysql', migrations, options: { poolMax: 1 } }) // one connection: the mode is per session
    await sql`set session sql_mode = 'NO_BACKSLASH_ESCAPES'`.execute(db)
    const attack = "x\\' or 1 = 1 -- "
    await db.insertInto('things').values({ ...created(), name: 'bystander', count: 0 }).execute()
    const named = (name: string) => db.selectFrom('things').select('name').where('name', '=', name).execute()
    expect(await named(attack)).toEqual([])
    await db.insertInto('things').values({ ...created(), name: "it's a \\ value", count: 0 }).execute()
    expect(await named("it's a \\ value")).toEqual([{ name: "it's a \\ value" }])
  })

  // A user the server has not seen since its start gets the full caching_sha2_password exchange, which needs the
  // server's RSA key on a connection without TLS. A new user is always in that state; root is not once a test has run.
  it('logs in without TLS as a user that is not in the server\'s auth cache (every user, after a server restart)', async () => {
    const user = `test_cold_${randomBytes(6).toString('hex')}`
    const password = randomBytes(16).toString('hex')
    await admin(`CREATE USER '${user}'@'%' IDENTIFIED WITH caching_sha2_password BY '${password}'`)
    try {
      const url = new URL(mysqlTestUrl()!)
      Object.assign(url, { username: user, password, pathname: '/information_schema' })
      const database = openDatabase({ url: url.toString(), retries: 0 })
      try { await database.ping() } finally { await database.close() }
    } finally {
      await admin(`DROP USER '${user}'@'%'`)
    }
  })

  it('recovers after the server drops the connection: reads and writes work again on a new one', async () => {
    const database = await testDb({ dialect: 'mysql', migrations, options: { poolMax: 1, retries: 2, backoffMs: 20 } })
    const before = await connectionId(database.db)
    await admin(`KILL ${before}`)
    // straight away — the pool may not have noticed yet; the read is replayed on a fresh connection if it has not
    const after = await connectionId(database.db)
    expect(after).not.toBe(before)
    await database.db.insertInto('things').values({ ...created(), name: 'after the drop', count: 0 }).execute()
    expect(await database.db.selectFrom('things').select('name').execute()).toEqual([{ name: 'after the drop' }])
    await database.ping()
  })

  it('a statement that passes its deadline fails with QUERY_TIMEOUT, is not retried, and does not poison the pool', async () => {
    const events: RetryEvent[] = []
    const database = await testDb({ dialect: 'mysql', options: { poolMax: 1, queryTimeoutMs: 300, retries: 2, onRetry: (e) => events.push(e) } })
    const started = Date.now()
    await expect(sql`select sleep(5)`.execute(database.db)).rejects.toMatchObject({ name: 'DbTimeoutError', code: 'QUERY_TIMEOUT' })
    expect(Date.now() - started).toBeLessThan(2000)
    expect(events).toEqual([])
    expect((await sql<{ one: number }>`select 1 as one`.execute(database.db)).rows).toEqual([{ one: 1 }])
  })

  // M6 (review t1097): closing the client socket does not stop the statement — an autocommit write went on and
  // committed after the caller had been told it failed.
  it('a write that passes its deadline is killed on the server: it does not commit later, and no statement is left running', async () => {
    const database = await testDb({ dialect: 'mysql', migrations, options: { poolMax: 2, queryTimeoutMs: 300, retries: 0 } })
    const row = { ...created(), name: 'slow write', count: 0 }
    await database.db.insertInto('things').values(row).execute()
    await expect(sql`update things set count = count + 1 + sleep(2) where id = ${row.id}`.execute(database.db)).rejects.toMatchObject({ code: 'QUERY_TIMEOUT' })
    await new Promise((resolve) => setTimeout(resolve, 2600)) // longer than the statement would have needed
    expect((await database.db.selectFrom('things').select('count').where('id', '=', row.id).executeTakeFirstOrThrow()).count).toBe(0)
    const running = await sql<{ n: number }>`select count(*) as n from information_schema.processlist where info like ${'update things set count = count + 1 + sleep%'}`.execute(database.db)
    expect(Number(running.rows[0]!.n)).toBe(0)
  })

  // K1 (review 2), on the real server: the statement is killed, the connection destroyed, the ROLLBACK cannot be sent.
  it('a statement that passes its deadline inside withTransaction(): the body runs once, the caller gets QUERY_TIMEOUT, nothing is written', async () => {
    const events: RetryEvent[] = []
    const database = await testDb({ dialect: 'mysql', migrations, options: { poolMax: 2, queryTimeoutMs: 300, retries: 2, backoffMs: 5, onRetry: (e) => events.push(e) } })
    let runs = 0
    const started = Date.now()
    const outcome = await withTransaction(database.db, async (trx) => {
      runs++
      await trx.insertInto('things').values({ ...created(), name: `run ${runs}`, count: 0 }).execute()
      await sql`select sleep(5)`.execute(trx)
    }).then(() => 'ok', (e: Error) => e)
    expect(outcome).toMatchObject({ name: 'DbTimeoutError', code: 'QUERY_TIMEOUT' })
    expect(runs).toBe(1)
    expect(events).toEqual([])
    expect(Date.now() - started).toBeLessThan(2000)
    // the insert of the abandoned transaction was rolled back by the server, and the pool still works
    expect(await database.db.selectFrom('things').select('name').execute()).toEqual([])
    await database.ping()
  })

  it('a real lock wait timeout between two sessions is retried, then surfaces', async () => {
    const database = await testDb({ dialect: 'mysql', migrations, options: { poolMax: 2, retries: 1, backoffMs: 5 } })
    const events: RetryEvent[] = []
    const other = openDatabase<Schema>({ url: database.url, poolMax: 1, retries: 1, backoffMs: 5, onRetry: (e) => events.push(e) })
    try {
      const row = { ...created(), name: 'contended', count: 0 }
      await database.db.insertInto('things').values(row).execute()
      await database.db.transaction().execute(async (trx) => {
        await trx.updateTable('things').set({ count: 1 }).where('id', '=', row.id).execute()
        await sql`set session innodb_lock_wait_timeout = 1`.execute(other.db)
        await expect(other.db.updateTable('things').set({ count: 2 }).where('id', '=', row.id).execute()).rejects.toMatchObject({ errno: 1205 })
      })
      expect(events.map((e) => e.kind)).toEqual(['lock'])
      await other.db.updateTable('things').set({ count: 3 }).where('id', '=', row.id).execute()
      expect((await database.db.selectFrom('things').select('count').executeTakeFirstOrThrow()).count).toBe(3)
    } finally {
      await other.close()
    }
  })
})

describe('SQLite driver (node:sqlite)', () => {
  it('binds booleans, dates and undefined; returns change counts; creates the directory of a new file', async () => {
    const database = await testDb({ dialect: 'sqlite' })
    await sql`create table t (a integer, b text, c text)`.execute(database.db)
    const result = await sql`insert into t (a, b, c) values (${true}, ${new Date('2026-02-03T04:05:06.000Z')}, ${undefined})`.execute(database.db)
    expect(result.numAffectedRows).toBe(1n)
    expect((await sql`select * from t`.execute(database.db)).rows).toEqual([{ a: 1, b: '2026-02-03T04:05:06.000Z', c: null }])
    await expect(sql`insert into t (a) values (${{ nested: true }})`.execute(database.db)).rejects.toThrow(/cannot bind/)
    expect((await sql<{ journal_mode: string }>`PRAGMA journal_mode`.execute(database.db)).rows[0]!.journal_mode).toBe('wal')
    expect((await sql<{ foreign_keys: number }>`PRAGMA foreign_keys`.execute(database.db)).rows[0]!.foreign_keys).toBe(1)

    const nested = join(dirname((database.target as { file: string }).file), 'a', 'b', 'new.db')
    const fresh = openDatabase({ url: `sqlite:${nested}` })
    await fresh.ping()
    await fresh.close()
    await fresh.close() // closing twice is fine (shutdown hooks may race)
    expect(existsSync(nested)).toBe(true)
  })
})
