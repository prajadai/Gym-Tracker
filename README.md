# NextRep · Gym Tracker

Log workout sessions, track sets and perceived effort (RPE), and view exercise history and training recommendations.

| Directory | Contents |
| --- | --- |
| [backend/app](backend/app) | FastAPI routes, authentication, SQLModel tables, queries and coaching logic |
| [backend/alembic](backend/alembic) | SQLite and PostgreSQL migrations |
| [backend/tests](backend/tests) | API and database tests |
| [frontend/src](frontend/src) | React views, charts, styles and API client |

## Run locally

Use Python 3.13+, Node.js 22+ and npm. Run the following from the repository root in two terminals.

### 1. Start the API

On macOS or Linux, set up the backend once.

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.local.txt
cp -n .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

On Windows, use `python` and activate with `.venv\Scripts\Activate.ps1` in PowerShell. Copy the example only if you have no existing `.env`.

Set `ACCESS_SECRET_KEY` in `backend/.env` to the generated value. For a new database, set both `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` to create the protected administrator at startup. Use a unique password of 8–72 UTF-8 bytes. Keep these values private. Changing the password in the environment updates the account on restart.

From the activated backend environment, run the migrations and start the API.

```sh
alembic upgrade head
uvicorn app.main:app --reload
```

[Open the API documentation](http://localhost:8000/docs). Local data defaults to `backend/nextrep.db`.

### 2. Start the frontend

```sh
cd frontend
npm ci
npm run dev
```

Open [NextRep](http://localhost:5173). Sign in as the superadmin to add exercises to an empty catalog. Regular users can register and log workouts against shared exercises.

## Checks

- From `backend/` with the virtual environment active, run `python -m pytest -q`.
- From `frontend/`, run `npm run build`. Vite writes the static site to `dist/`.

## Deployment

Install `backend/requirements.txt` on the API host. Configure `DATABASE_URL`, `ENV=production`, private credentials and `CORS_ORIGINS` for the deployed frontend. Set `VITE_API_URL` to the public API origin before building the frontend. Only public values belong in Vite variables.

See [database operations](backend/DATABASE.md) for migration, backup and recovery instructions.
