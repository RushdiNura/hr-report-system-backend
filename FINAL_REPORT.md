# HR Reports Application — Final Engagement Report

A civic-service reporting system: branch coordinators (`head`) submit
monthly service reports per department; HR staff (`hr`) review reports and
manage accounts across every branch.

---

## What was fixed (security & correctness)

| Issue | Fix |
|---|---|
| Live MongoDB, Cloudinary, and JWT credentials exposed in plaintext across `.env` and a `test-connection.js` file (three separate DB credential sets found) | Rotated all credentials, removed the file, stopped logging the connection string on boot |
| `POST /auth/register` had no authentication — anyone could create an `hr` (admin) account via a raw API call | Locked to authenticated HR users only; added `npm run seed:admin` to bootstrap the first HR account |
| `GET/DELETE /auth/heads` only checked login, not role — any `head` could list/delete other accounts | Added HR-only role check |
| File uploads had no type or size validation | Added an allowlist (PDF/DOC/DOCX/JPG/PNG) and a 15MB cap |
| `.gitignore` was actually named `.gitIgnore` — never respected by git on Linux, meaning `.env` was never truly protected | Renamed; confirmed `git check-ignore` now works |
| `Spinner` component silently ignored its `size` prop — every "inline" button spinner rendered a full-page block instead | Fixed to render correctly inline |
| `toast.warning(...)` was called but doesn't exist in `react-hot-toast` — would throw at runtime | Replaced with a working toast call |
| `Modal` had no Escape-key handling or ARIA dialog semantics | Added both |
| Delete buttons (heads, employees) had no loading state — a double-click could fire two delete requests | Added disabled/loading state |
| Frontend used `BrowserRouter` with no SPA rewrite config — refreshing any page but `/` would 404 on Vercel | Added `vercel.json` |
| `extractedTotal`/`extractedPeopleCounts` were sent by the client on file-upload reports but never saved — those reports always counted as 0 people served in stats | Now validated and persisted |
| Cloudinary account rejected raw (`.docx`) file uploads (403) regardless of credentials — confirmed via a standalone diagnostic script, not a code bug | Report storage moved to the app's own disk with an authenticated download route |

## What was added

- **Input validation** (Zod) on register, login, employee creation, and report submission — including coercing multipart form-data strings into real types
- **Rate limiting** on `/login` and `/register`
- **`helmet`**, a real CORS allowlist (was previously wide open), centralized error handling that no longer leaks raw error messages
- **Pagination** on the reports list (was loading the entire collection on every dashboard visit)
- **`GET /reports/head-stats`** — a proper aggregation for the Head Management screen's per-head numbers, replacing a client-side loop over every report
- **A committed test suite** (Node's built-in test runner + Supertest): 32 passing tests covering access control, validation, ownership scoping, and file handling; DB-dependent tests skip cleanly with a clear message when no test database is configured, rather than faking a pass
- **Dark mode**, persisted, respecting system preference on first load
- **`GET /api/health`** for deployment health checks
- **Seed scripts**: `seed:admin` (bootstrap the first HR login) and `seed:demo` (realistic demo data for showing this to someone)
- **`render.yaml`** deployment blueprint for the backend

## What was redesigned

Full visual identity, grounded in the app's existing seal logo (navy + gold,
fingerprint/ring) rather than a generic template — every page rebuilt:
Login, the authenticated sidebar/header shell, HR Dashboard, Head
Management, Employee Management, and the Report Form. Design tokens and
reusable component classes live in `report/src/styles/tokens.css` and
`primitives.css`, documented in `report/README.md`.

## Performance

- Removed a full-collection `Report.find({})` reload on every single report
  submission (was recalculating stats in JS instead of reusing the existing
  aggregation)
- Reports list now paginated instead of loading everything at once
- Head Management stats now computed via one aggregation query instead of
  loading every report into the browser and grouping it in JS

## Tests performed

- Automated: `npm test` in `server/` — 32 passing, 3 skip without a test DB
  configured (documented, not silently green)
- Manual, by me: syntax/build verification after every change (`vite build`,
  `node --check`, ESLint), targeted Supertest scripts for each new behavior
  (access control, validation, rate limiting, ownership scoping, the local
  file storage + download permission flow)
- Manual, by you: the actual end-to-end walkthrough (register → login both
  roles → submit a report → review as HR → download → delete) — this needs
  a live browser and real credentials, neither of which I had access to

## Known limitations / things to decide before a real launch

- **DOCX vs PDF** for generated reports — never decided; DOCX is what's
  shipped. Worth revisiting if these are meant to be non-editable official
  records (see the earlier comparison).
- **File storage on your hosting platform**: the local-storage version
  works, but only survives redeploys with a persistent disk (paid) or by
  switching to object storage (S3/R2). Free-tier Render will lose files on
  every redeploy.
- **No frontend test suite** — the backend has one, the frontend doesn't.
- I was never able to actually view the redesigned UI in a browser (no
  headless browser available in my environment) — please look at it
  yourself, especially dark mode contrast and mobile layout, before
  trusting it fully.
- Legal/business considerations (IP ownership, support commitments, any
  data-protection obligations given this handles personal service records)
  are outside what I can advise on with confidence — worth a real check if
  this is going to an actual organization.

## How to run it

See `server/README.md` and `report/README.md` for full setup instructions,
environment variables, and troubleshooting. Short version:

```bash
# Backend
cd server
npm install
cp .env.example .env   # fill in real values
npm run seed:admin -- "Your Name" "you@example.com" "a-strong-password"
npm run seed:demo      # optional — realistic demo data
npm start

# Frontend
cd report
npm install
cp .env.example .env   # point at your backend
npm run dev
```

## How to deploy it

- **Backend**: `server/render.yaml` is a ready-to-use Render Blueprint.
  Fill in `MONGO_URI`, `CLOUDINARY_*`, and `CORS_ORIGINS` in Render's
  dashboard after import.
- **Frontend**: deploy `report/` to Vercel (or similar) with `VITE_API_URL`
  / `VITE_SERVER_URL` pointed at your deployed backend. `vercel.json` is
  already set up for SPA routing.
- Full details, including the file-storage persistence trade-off, are in
  both READMEs' Deployment sections.