// DO NOT EDIT — locked file from the nuxt-base kit (runtime/db/migrate.ts). Its hash is recorded in .scaffold.json;
// `scaffold check` reports local edits and `scaffold update` overwrites them. Change it in the kit instead.
//
// Migrations: one ordered set (name -> { up, down }) that runs on SQLite and MySQL, plus the question every deploy and
// every readiness probe asks — "does the database have exactly the schema this build was written for?".
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { sql, type Kysely } from 'kysely'
import { Migrator, NO_MIGRATIONS, type Migration, type MigrationResult } from 'kysely/migration'
import { isMemory, type Database } from './connect.js'

export type Migrations = Record<string, Migration>

export const MIGRATION_TABLE = 'kysely_migration'

export class MigrationError extends Error {
  readonly results: readonly MigrationResult[]
  constructor(message: string, results: readonly MigrationResult[] = [], cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'MigrationError'
    this.results = results
  }
}

const sorted = (migrations: Migrations) => Object.keys(migrations).sort()

function migrator(db: Kysely<any>, migrations: Migrations): Migrator {
  for (const name of sorted(migrations)) {
    if (typeof migrations[name]?.down !== 'function') throw new MigrationError(`migration ${name} has no down() — every migration must be reversible`)
  }
  return new Migrator({ db, provider: { getMigrations: async () => migrations } })
}

async function settle(run: Promise<{ error?: unknown; results?: MigrationResult[] }>, what: string): Promise<MigrationResult[]> {
  const { error, results = [] } = await run
  if (error) {
    const failed = results.find((r) => r.status === 'Error')
    throw new MigrationError(`${what} failed${failed ? ` at ${failed.migrationName}` : ''}: ${error instanceof Error ? error.message : String(error)}`, results, error)
  }
  return results
}

/** Apply every pending migration. Returns what ran (empty = already up to date). */
export const migrateUp = async (db: Kysely<any>, migrations: Migrations) => settle(migrator(db, migrations).migrateToLatest(), 'migrate up')
/** Revert the newest applied migration. */
export const migrateDown = async (db: Kysely<any>, migrations: Migrations) => settle(migrator(db, migrations).migrateDown(), 'migrate down')
/** Revert everything. */
export const migrateReset = async (db: Kysely<any>, migrations: Migrations) => settle(migrator(db, migrations).migrateTo(NO_MIGRATIONS), 'migrate reset')

/** Names of the migrations recorded in the database, oldest first; null when it has never been migrated. */
export async function appliedMigrations(db: Kysely<any>): Promise<string[] | null> {
  try {
    const rows = await sql<{ name: string }>`select name from ${sql.table(MIGRATION_TABLE)} order by name`.execute(db)
    return rows.rows.map((row) => row.name)
  } catch (error) {
    if (/no such table|doesn't exist/i.test(error instanceof Error ? error.message : '')) return null
    throw error
  }
}

export interface SchemaState {
  /** ok = database == code · behind = code has migrations the database lacks · ahead = the database has migrations this build does not know */
  state: 'ok' | 'behind' | 'ahead'
  /** Newest migration in the database / in the code. */
  current: string | null
  expected: string | null
  pending: string[]
  unknown: string[]
}

/** Compare the database with the migrations this build ships. Read-only: creates nothing. */
export async function schemaState(db: Kysely<any>, migrations: Migrations): Promise<SchemaState> {
  const shipped = sorted(migrations)
  const applied = (await appliedMigrations(db)) ?? []
  const pending = shipped.filter((name) => !applied.includes(name))
  const unknown = applied.filter((name) => !shipped.includes(name))
  return {
    state: unknown.length ? 'ahead' : pending.length ? 'behind' : 'ok',
    current: applied.at(-1) ?? null,
    expected: shipped.at(-1) ?? null,
    pending,
    unknown,
  }
}

export const describeSchema = (s: SchemaState): string =>
  s.state === 'ok'
    ? `schema ok (${s.current ?? 'no migrations'})`
    : s.state === 'behind'
      ? `schema behind: ${s.pending.length} pending migration(s): ${s.pending.join(', ')}`
      : `schema ahead: the database has migration(s) this build does not know: ${s.unknown.join(', ')}`

export class BackupError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'BackupError'
  }
}

/** Open a SQLite file read-only and run `PRAGMA integrity_check`. Throws BackupError unless it answers `ok`. */
export function verifySqliteFile(file: string): void {
  let verdict: string
  try {
    const copy = new DatabaseSync(file, { readOnly: true })
    try {
      verdict = (copy.prepare('PRAGMA integrity_check').all() as { integrity_check?: string }[]).map((row) => row.integrity_check).join('; ')
    } finally {
      copy.close()
    }
  } catch (error) {
    throw new BackupError(`backup verification failed: ${error instanceof Error ? error.message : String(error)}`, error)
  }
  if (verdict !== 'ok') throw new BackupError(`backup verification failed: ${verdict.slice(0, 200)}`)
}

/**
 * SQLite backup before a migration: `VACUUM INTO` a new file next to the database (<dir>/backups/<file>.<stamp>.bak),
 * then verify the copy with `PRAGMA integrity_check`. VACUUM INTO reads one consistent snapshot — main file plus WAL —
 * so it is correct while other connections read or write (a file copy is not: a reader holds the WAL checkpoint back
 * and the copy misses pages). Returns the copy's path, or null when there is nothing to copy. Throws BackupError when
 * the copy cannot be written or does not verify — the caller must not migrate then. An existing file is never replaced.
 * The copy is written as <name>.partial and gets its .bak name only once verified: a leftover of a full disk or a
 * killed process must not count as a backup, or retention would delete good ones in its favour.
 */
export async function backupSqlite(database: Database<any>, stamp: string): Promise<string | null> {
  if (database.target.dialect !== 'sqlite' || isMemory(database.target) || !existsSync(database.target.file)) return null
  const dir = join(dirname(database.target.file), 'backups')
  const base = join(dir, `${basename(database.target.file)}.${stamp.replace(/[^0-9A-Za-z]/g, '')}`)
  let copy = `${base}.bak`
  try {
    mkdirSync(dir, { recursive: true })
    for (let n = 1; existsSync(copy) || existsSync(`${copy}.partial`); n++) copy = `${base}-${n}.bak`
    await sql`VACUUM INTO ${sql.lit(`${copy}.partial`)}`.execute(database.db)
    verifySqliteFile(`${copy}.partial`)
    renameSync(`${copy}.partial`, copy)
  } catch (error) {
    try {
      rmSync(`${copy}.partial`, { force: true })
    } catch {
      // The reason the backup failed is what the caller needs; the leftover does not count as a backup.
    }
    if (error instanceof BackupError) throw error
    throw new BackupError(`backup failed: ${error instanceof Error ? error.message : String(error)}`, error)
  }
  return copy
}

/**
 * Names of the backups of `file` (a database file name) beyond the newest `keep`, oldest first; `keep` 0 = keep all.
 * Only names backupSqlite gives this very file count: two databases may share a folder, and a copy somebody named by
 * hand is theirs. Age is the stamp in the name — a restore or a copy changes the file time.
 */
export function backupsToPrune(names: readonly string[], file: string, keep: number): string[] {
  if (keep <= 0) return []
  return names
    .flatMap((name) => {
      const [, stamp, n] = (name.startsWith(`${file}.`) && /^(\d{8}T\d{9}Z)(?:-(\d+))?\.bak$/.exec(name.slice(file.length + 1))) || []
      return stamp ? [{ name, stamp, n: Number(n ?? 0) }] : []
    })
    .sort((a, b) => a.stamp.localeCompare(b.stamp) || a.n - b.n)
    .slice(0, -keep)
    .map((backup) => backup.name)
}

/**
 * Deletes the SQLite backups beyond the newest `keep` (0 = keep all) and says what it did. Never throws: it runs in the
 * step a deploy waits for, and a file that cannot be deleted must stop neither the deploy nor the other deletions.
 */
export function pruneBackups(database: Database<any>, keep: number, out: (line: string) => void): void {
  if (keep <= 0 || database.target.dialect !== 'sqlite' || isMemory(database.target)) return
  const dir = join(dirname(database.target.file), 'backups')
  const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))
  try {
    if (!existsSync(dir)) return // no backup was ever taken
    // Older kits left an empty .bak behind when a backup failed: it holds nothing, so it takes no place in the count.
    const backups = readdirSync(dir).filter((name) => statSync(join(dir, name), { throwIfNoEntry: false })?.size)
    const old = backupsToPrune(backups, basename(database.target.file), keep)
    if (old.length) out(`backups: keeping the newest ${keep}`)
    for (const name of old) {
      try {
        unlinkSync(join(dir, name))
        out(`backup removed: ${name}`)
      } catch (error) {
        out(`backup not removed: ${name}: ${reason(error)}`)
      }
    }
  } catch (error) {
    out(`backups not pruned: ${reason(error)}`)
  }
}
