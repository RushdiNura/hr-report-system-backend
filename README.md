# HR Reports — Backend

Node/Express API for an internal civic-service reporting tool. Branch
coordinators (`head` role) submit monthly service reports per department
(`qindeessaa` / `foddaa1`–`foddaa12`); HR staff (`hr` role) review reports
and manage head accounts across every branch.

## Tech stack

- **Runtime**: Node.js, Express 5
- **Database**: MongoDB (Mongoose)
- **Auth**: JWT (`jsonwebtoken`), password hashing via `bcryptjs`
- **Validation**: Zod
- **File handling**: Multer (uploads) → Cloudinary (storage), `docx` (report generation)
- **Real-time**: Socket.io (new-report/stats broadcast to the HR dashboard)
- **Security middleware**: Helmet, CORS allowlist, `express-rate-limit`
- **Testing**: Node's built-in test runner (`node --test`) + Supertest

## Project structure

```
server/
├── server.js                 # entry point: express app, socket.io, middleware
├── src/
│   ├── config/db.js           # MongoDB connection
│   ├── constants/             # shared enums (department/branch codes)
│   ├── controllers/           # request handlers
│   ├── middleware/            # auth, role, validation middleware
│   ├── models/                # Mongoose schemas
│   ├── routes/                # route definitions
│   ├── scripts/                # seedAdmin.js, testConnection.js — run via npm scripts, not HTTP routes
│   ├── services/              # Cloudinary, Word-doc generation, signature handling
│   └── validators/            # Zod schemas
└── tests/
    ├── unit/                  # pure validator tests, no DB needed
    ├── integration/           # route tests (some require a DB, see below)
    └── helpers/                # shared test app + DB connection helpers
```

## Setup

```bash
npm install
cp .env.example .env
# fill in .env — see "Environment variables" below
npm run seed:admin -- "Your Name" "you@example.com" "a-strong-password"
npm start          # production
npm run dev         # with nodemon, if you add it to your workflow
```

There is no `/register` route reachable without already being logged in as
HR — `seed:admin` is how the *first* HR account gets created. After that,
HR users create `head` accounts from the app itself.

## Environment variables

See `.env.example` for the full list with explanations. Required:

| Variable | Purpose |
|---|---|
| `PORT` | Port the server listens on (default 5000) |
| `MONGO_URI` | MongoDB Atlas connection string — use a dedicated app DB user, not a personal/admin one |
| `JWT_SECRET` | Long random string. Generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | From your Cloudinary dashboard |
| `CORS_ORIGINS` | Comma-separated list of allowed frontend origins (default covers local dev + the original Render frontend URL) |

**Never commit `.env`.** If you ever find real credentials in a file that
got shared/committed, rotate them immediately — don't assume a `.gitignore`
entry after the fact is enough.

## Testing

```bash
npm test          # run once
npm run test:watch
```

Tests are split into two kinds:

- **Unit tests** (`tests/unit/`) — pure Zod validation logic, no database or
  network needed. Always run.
- **Integration tests** (`tests/integration/`) — exercise real routes
  through Supertest. Access-control and input-validation checks run without
  a database (that middleware rejects requests before any query runs).
  Tests that need to actually persist data (login flow, ownership scoping,
  report creation) check for `TEST_MONGO_URI` and **skip themselves with a
  clear message** if it isn't set, rather than faking a pass.

To run the full suite including DB-dependent tests:

```bash
cp .env.test.example .env.test
# point TEST_MONGO_URI at a SEPARATE, disposable database —
# tests wipe all collections between runs
npm test
```

## API overview

All routes are prefixed with `/api`. Protected routes require
`Authorization: Bearer <token>`.

| Method | Path | Role required | Notes |
|---|---|---|---|
| POST | `/auth/register` | `hr` | Creates a `head` or `hr` account. Not public — see Setup above for bootstrapping the first HR user. |
| POST | `/auth/login` | — | Returns a JWT valid 7 days |
| POST | `/auth/logout` | — | Stateless JWT — this is a no-op server-side, client discards the token |
| GET | `/auth/heads` | `hr` | List all head accounts |
| DELETE | `/auth/heads/:id` | `hr` | Delete a head account (cannot delete yourself) |
| POST | `/employees` | `head` | Create an employee under your own department |
| GET | `/employees` | `head` | List your own employees only |
| DELETE | `/employees/:id` | `head` | Delete your own employee only (404 if it belongs to someone else) |
| POST | `/reports` | `head` | Submit a monthly report (multipart — supports an optional attached file) |
| GET | `/reports` | `hr` | Paginated (`?page=&limit=`, default 50, max 200) |
| GET | `/reports/stats` | `hr` | Today/month/total counts + people-served totals |
| GET | `/reports/head-stats` | `hr` | Per-head report counts, for the Head Management screen |
| GET | `/health` | — | Liveness check for deployment platforms — does not check DB connectivity |

Responses generally follow `{ message, ...data }` on success and
`{ message, errors? }` on failure. Validation errors (400) include a
per-field `errors` array.

## Deployment (Render, or similar)

1. Set all environment variables from `.env.example` in your platform's
   dashboard — never in code.
2. Build command: `npm install`. Start command: `npm start`.
3. Point `CORS_ORIGINS` at your actual deployed frontend URL(s).
4. After first deploy, run `seed:admin` once (Render: a one-off Job, or
   temporarily via the shell) to create your first HR login.
5. `GET /api/health` is available for uptime/health checks.

## Troubleshooting

- **Every request returns 503**: the app never crashes on a failed DB
  connection (deliberately — see `src/config/db.js`), but every route
  behind `dbGuard` in `server.js` will return 503 until MongoDB is reachable.
  Check `MONGO_URI` and Atlas network access rules.
- **"Too many login attempts"**: rate limiting is IP-based, 10 attempts per
  15 minutes on `/login`. Wait, or adjust `loginLimiter` in
  `src/routes/authRoutes.js` if this is too strict for your usage pattern.
- **File upload rejected**: only PDF, DOC/DOCX, JPG, and PNG are accepted,
  capped at 15MB. See `ALLOWED_MIME_TYPES`/`ALLOWED_EXTENSIONS` in
  `src/routes/reportRoutes.js`.
