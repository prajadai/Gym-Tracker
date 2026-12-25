## Backup and recovery

The proposed production targets are at most 24 hours of lost changes and a 30-minute restore. Check daily job completion and the age of the newest successful artifact. GitHub schedules can be delayed. The workflow keeps encrypted backups for 14 days and restores each snapshot into a clean PostgreSQL service before publishing it.

Set the repository secret BACKUP_DATABASE_URL to a read-only PostgreSQL connection that can dump the entire application database. Set the variable BACKUP_AGE_RECIPIENT to an age public key and NEXTREP_BACKUPS_ENABLED to true. Keep the private identity with the person responsible for recovery. Run the workflow manually once and confirm that this person can decrypt the uploaded artifact.

For recovery, download the encrypted artifact, create an empty destination, and run:

```sh
set -o pipefail
age --decrypt --identity /secure/path/to/identity nextrep.dump.age |
  pg_restore --exit-on-error --single-transaction --no-owner --no-acl --dbname="$EMPTY_RECOVERY_DATABASE_URL"
```

Verify workout, set, and meal counts in the destination before directing the app to it. The drill timeout covers restoration and verification. Human response time and switching the application are additional parts of the production recovery target.

## Monitoring

Set NEXTREP_MONITOR_ENABLED to true to schedule production checks every 15 minutes. Enable GitHub Actions failure notifications for the responsible maintainer. Checks wake the backend. The endpoint reports per-worker counts over the last 15 minutes, and counters reset on process restart. The workflow fails for an unreachable API, five failed logins or saves at a failure rate of at least 25%, or five sync requests carrying entries aged five minutes or more. Fully offline devices cannot report until they reconnect.

On a phone, browser performance entries named nextrep.log.set and nextrep.log.meal measure from enqueue through the next rendering opportunity. Browser performance entries named nextrep.login.first and nextrep.login.warm measure request-to-response time. First means the first observed login on this worker, which can include cold start. The API also reports application and database time separately.

Run the sequential browser regression from frontend/ with npm run test:offline. Set CHROME_BIN to a Chromium executable or install the Playwright Chromium build. It uses an isolated mobile viewport, test API and temporary persistent profile. The 200 ms target applies to p95 time from keyboard activation to visible entry. Use a representative Android phone for release acceptance.
