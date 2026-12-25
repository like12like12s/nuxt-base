// DO NOT EDIT — locked file from the nuxt-base kit (runtime/db/migrate.ts). Its hash is recorded in .scaffold.json;
// `scaffold check` reports local edits and `scaffold update` overwrites them. Change it in the kit instead.
//
// Migrations: one ordered set (name -> { up, down }) that runs on SQLite and MySQL, plus the question every deploy and
// every readiness probe asks — "does the database have exactly the schema this build was written for?".
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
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

/**
 * Open a SQLite file nobody writes to (a backup) read-only and run `PRAGMA integrity_check`. Throws BackupError unless
 * it answers `ok`, or when `table` is given and missing. `immutable`: a copy of a WAL database would otherwise get -wal and -shm files next to it, which stay.
 */
export function verifySqliteFile(file: string, table?: string): void {
  let verdict: string
  try {
    const url = pathToFileURL(file)
    url.searchParams.set('immutable', '1')
    const copy = new DatabaseSync(url, { readOnly: true })
    try {
      verdict = (copy.prepare('PRAGMA integrity_check').all() as { integrity_check?: string }[]).map((row) => row.integrity_check).join('; ')
      if (verdict === 'ok' && table && !copy.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table)) verdict = `no table ${table}`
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

/** What follows `<database file name>.` in the names backupSqlite gives: stamp, serial, and the ending of an unfinished copy. */
const BACKUP_NAME = /^(\d{8}T\d{9}Z)(?:-(\d+))?\.bak(\.partial)?$/

/** `name` as a backup of `file`, or null: two databases may share a folder, and a copy somebody named by hand is theirs. */
function parseBackupName(name: string, file: string) {
  const [, stamp, n, partial] = (name.startsWith(`${file}.`) && BACKUP_NAME.exec(name.slice(file.length + 1))) || []
  return stamp ? { name, stamp, n: Number(n ?? 0), partial: partial !== undefined } : null
}

/**
 * Names of the backups of `file` (a database file name) older than the newest `keep` good ones, oldest first; `keep`
 * 0 = keep all. A backup `isGood` rejects takes no place in the count, so it never pushes out a good one; it goes once
 * enough good ones are newer. `isGood` is asked newest first and only as often as needed — it may read the whole file.
 * Age is the stamp in the name — a restore or a copy changes the file time.
 */
export function backupsToPrune(names: readonly string[], file: string, keep: number, isGood: (name: string) => boolean = () => true): string[] {
  if (keep <= 0) return []
  const backups = names
    .flatMap((name) => parseBackupName(name, file) ?? [])
    .filter((backup) => !backup.partial)
    .sort((a, b) => a.stamp.localeCompare(b.stamp) || a.n - b.n)
    .map((backup) => backup.name)
  if (backups.length <= keep) return []
  let oldestKept = backups.length
  for (let good = 0; good < keep; ) {
    if (--oldestKept < 0) return [] // fewer good ones than wanted
    if (isGood(backups[oldestKept]!)) good++
  }
  return backups.slice(0, oldestKept)
}

/** An unfinished copy untouched for this long belongs to a killed process: a running backup keeps writing to its file. */
const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000
/** What SQLite may have left next to a copy: a killed VACUUM INTO its -journal, a reader of a WAL copy the other two. */
const SIDECARS = ['-journal', '-wal', '-shm']

/**
 * Housekeeping of the SQLite backups; says what it did. Deletes the unfinished copies a killed backup left behind (they
 * are no backups, so `keep` does not matter) and the backups older than the newest `keep` that verify (0 = keep all).
 * Never throws: it runs in the step a deploy waits for, and a file that cannot be deleted must stop neither the deploy
 * nor the other deletions.
 */
export function pruneBackups(database: Database<any>, keep: number, out: (line: string) => void): void {
  if (database.target.dialect !== 'sqlite' || isMemory(database.target)) return
  const file = basename(database.target.file)
  const dir = join(dirname(database.target.file), 'backups')
  const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))
  const remove = (name: string, what: string) => {
    try {
      unlinkSync(join(dir, name))
      for (const suffix of SIDECARS) rmSync(join(dir, name + suffix), { force: true })
      out(`${what} removed: ${name}`)
    } catch (error) {
      out(`${what} not removed: ${name}: ${reason(error)}`)
    }
  }
  const isAbandoned = (name: string) => {
    const written = statSync(join(dir, name), { throwIfNoEntry: false })?.mtimeMs
    return written !== undefined && Date.now() - written > ABANDONED_AFTER_MS
  }
  const isGood = (name: string) => {
    try {
      // To SQLite a file without any table is a healthy database, and older kits left such copies (a failed backup, a
      // file copy that missed the WAL). A backup is only taken of a migrated database, so a real one has this table.
      verifySqliteFile(join(dir, name), MIGRATION_TABLE)
      return true
    } catch (error) {
      out(`backup not counted: ${name}: ${reason(error)}`)
      return false
    }
  }
  try {
    if (!existsSync(dir)) return // no backup was ever taken
    const names = readdirSync(dir)
    for (const name of names) if (parseBackupName(name, file)?.partial && isAbandoned(name)) remove(name, 'unfinished backup')
    const old = backupsToPrune(names, file, keep, isGood)
    if (old.length) out(`backups: keeping the newest ${keep}`)
    for (const name of old) remove(name, 'backup')
  } catch (error) {
    out(`backups not pruned: ${reason(error)}`)
  }
}
