# NextRep database operations

Run commands from backend. Keep database URLs, dumps and credentials outside Git.
Install requirements.txt for deployment or requirements.local.txt for development.
Set DATABASE_URL to the direct PostgreSQL URL with TLS, configure the production
secrets and CORS origins, then run `alembic upgrade head` once before starting
the API. Use one API worker for the in-memory IP throttle. Trust forwarded IPs
only from your hosting proxy. Multiple workers need shared limiter storage.

## Backup

Stop writes during schema changes. Back up before migration and daily in use.
Use a restricted directory on an encrypted volume and retain independent off-host
copies for 30 days. Configure PostgreSQL service names and credentials using
the client service file and a mode-0600 password file. Use a pg_dump client
at least as new as the server. Check job exit status and alert on failure.

```sh
set -eu
umask 077
dump="$BACKUP_DIR/nextrep-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --dbname=service=nextrep --format=custom --no-owner --no-acl --file="$dump"
pg_restore --list "$dump" >/dev/null
```

For local SQLite, use `sqlite3 nextrep.db ".backup 'backups/snapshot.db'"`
with a new filename for each backup. Keep the directory private.

## Recovery

Test monthly and before cutover. Create a separate empty database with a
dedicated service called nextrep_restore. Never restore over the active database.

```sh
pg_restore --exit-on-error --single-transaction --no-owner --no-acl --dbname=service=nextrep_restore "$dump"
psql service=nextrep_restore -c 'SELECT version_num FROM alembic_version'
psql service=nextrep_restore -c 'SELECT count(*) FROM "user" WHERE is_superadmin AND is_admin'
```

For SQLite, copy a verified snapshot to a new path and run
`sqlite3 -readonly restored.db 'PRAGMA integrity_check; PRAGMA foreign_key_check;'`.
Expect ok and no orphan rows. Point an isolated backend at the restored copy.
Compare record counts with the source snapshot, check the Alembic version,
apply outstanding migrations and test login, session ownership and admin protections.
If upgrading reports conflicts, review and resolve affected records before retrying.
Only switch production DATABASE_URL after verification. Keep the original database
available for rollback and account for any writes after the backup.

## Neon connection

Neon CLI manages the ignored repository-root `.env.local` and `.neon`.
The root npm dependencies support `neon.ts`. Run `npm ci` at the root
for Neon tooling, separately from the frontend installation.

The default local API still uses `backend/.env`. On the hosted API, set
`DATABASE_URL` from Neon's pooled connection and use the direct
`DATABASE_URL_UNPOOLED` value as `DATABASE_URL` for the migration job.
Use the hosting provider's secret settings. Never include either URL in
Vite variables. Set production signing and superadmin credentials separately.
Startup synchronizes the protected account, including its password.

From backend, with the virtual environment activated, inspect the linked
database revision without starting the API or syncing accounts.

```sh
python -c 'from dotenv import dotenv_values; from app.config import settings; from alembic import command; from alembic.config import Config; settings.database_url = dotenv_values("../.env.local")["DATABASE_URL_UNPOOLED"]; command.current(Config("alembic.ini"))'
```
