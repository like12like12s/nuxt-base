## Database (`{{kit.apiDir}}`, module `db` — default `{{kit.db}}`)

```bash
npm run db:migrate -- up        # backup -> apply pending migrations -> verify database == code
npm run db:migrate -- down      # revert the newest migration (after a backup)
npm run db:migrate -- status
npm run db:seed                 # deterministic, safe to repeat
npm run db:check                # exit 0 only when database == code (what /health/ready and the deploy ask)
```

- `DATABASE_URL` picks the engine at run time: `sqlite:./data/{{kit.name}}.db` or `mysql://<user>:<password>@<host>:3306/<database>`.
  The code, the migrations and the tests are the same for both.
- MySQL over TLS: add `?ssl=true`. The certificate must be issued for `<host>` (a name, not an IP address) by a CA node
  trusts; for a private CA set `NODE_EXTRA_CA_CERTS=<ca.pem>` in the process environment (node reads it at start).
- Migrations live in `src/db/migrations/` (Kysely schema builder, every one with `down()`), listed in `index.ts`.
  Never edit one that has shipped. Types of the tables: `src/db/schema.ts`. Column rules (ids, ISO timestamps, JSON as
  text): header of `src/kit/db/schema.ts`.
- Base tables: `users`, `audit`, `service_tokens`. Business tables get `id / createdAt / updatedAt / deletedAt`
  (`standardColumns`), are soft-deleted (`softDeleted()`), and every write goes through `audited()` so the audit row
  commits with it (`src/kit/db/repo.ts`).
- Resilience: connect and statement deadlines (`DB_CONNECT_TIMEOUT_MS`, `DB_QUERY_TIMEOUT_MS`), `DB_RETRIES` extra
  attempts on transient errors only (deadlock, lock wait, connection refused; a lost connection is replayed for reads,
  not for writes). `withTransaction()` replays a whole transaction on a deadlock. The pool closes on SIGTERM.
  - A MySQL statement past `DB_QUERY_TIMEOUT_MS` is killed on the server (`KILL`), so a timed-out write does not
    commit afterwards. SQLite has no statement deadline (it runs synchronously) — keep its queries small; waiting for
    a lock held by another process takes at most `DB_CONNECT_TIMEOUT_MS`, in 50 ms slices that do not freeze the API.
  - A `COMMIT` whose answer is lost (connection reset, timeout) fails with `COMMIT_OUTCOME_UNKNOWN` and is never
    replayed: the write may or may not be there — read it back before doing it again.
- Backup before migrate: SQLite — a verified snapshot in `data/backups/` (automatic; a backup that fails or does
  not verify stops the migration, exit 3). MySQL — set `DB_BACKUP_CMD` to your dump
  command (run through the shell exactly as written: it is trusted operator configuration, set it only where the
  deploy's other secrets are set, never from anything a user can influence); without it `db:migrate` refuses (exit 3) unless you pass `--no-backup` / `DB_MIGRATE_NO_BACKUP=1` because
  the backup was taken another way. Register the database with your backup job (`scaffold new --json` lists it under
  `backup`).
  - Retention (SQLite): every backup is kept until you set `DB_BACKUPS_KEEP=<n>` in the environment of the db commands
    (the container's `.env`). Then each successful `migrate up` and `predeploy` keeps the newest n backups of this
    database file and deletes the older ones for good, logging each name. Only backups that verify
    count: a broken one is logged and stays until n good ones are newer, so more than n files can remain. To find out, a
    prune that has more than n files reads the newest ones whole. The same step deletes a `.bak.partial` untouched for a day (a backup that was killed), without a limit too. Empty or `0` = keep all; a value that is not a
    whole number deletes nothing and says so. `migrate down` deletes nothing, but its own backup counts at the next `up` or
    deploy: do not set a very small number, and move the backup from before a bad release away before you go on. A copy that must stay: rename it or move it out of `data/backups/`. An app
    with its own settings store passes `backupsKeep: () => number` to `runDbCli` instead. MySQL: your dump command owns its files.
- In a built image: `node dist/db/cli.js check|migrate up|seed|predeploy`.
- Container deploy: the compose file has a one-shot `db-check` service (`node dist/db/cli.js predeploy`) that the API
  container depends on — the API starts only when the database matches the image. With `DB_MIGRATE_ON_DEPLOY=1` (the
  default in `docker/env.example`) it applies pending migrations first, after the backup. It fails closed: if it exits
  non-zero the deploy fails and no API container runs (compose has already removed the previous one) — migrate, or
  roll back to the previous tag. `docker compose run --rm db-check` checks without replacing anything.
