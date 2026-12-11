# Vercel Deployment Fix Report

## Root Cause

Vercel builds do not receive `.env.example`, and deployment settings are not automatically copied from local files. `scripts/build-frontend.js` read `process.env.FRONTEND_API_URL` directly, and the Vercel project environment did not provide that variable. The build script did not load `.env`; `dotenv.config()` ran only in `server.js`, which is not part of the static build command. Dotenv's default behavior preserves existing environment values unless explicitly configured to override them.

The prior build code treated the missing variable as fatal. The project already identifies the deployed Render backend as `https://blogging-platform-zkur.onrender.com`, so the build now uses that validated public origin as the Vercel default. An explicit Vercel `FRONTEND_API_URL` remains the override for Preview and Production.

## Files Updated

| File | Change |
|---|---|
| `scripts/build-frontend.js` | Loads local `.env` without overriding existing process variables; uses the real Render origin only when Vercel has no explicit override; retains HTTPS/origin validation and localhost rejection. Logs only whether the variable is present and whether the known default is used. |
| `scripts/build-frontend.test.js` | Tests config consistency, missing, invalid, valid, normalized, environment override and local values. |
| `Frontend/js/api.js` | Normalizes endpoint prefixes to exactly one `/api` segment and continues using `dist/runtime-config.json` as the API origin. |
| `Frontend/js/membership-page.js` | Routes membership API calls through the central API client so the configured origin is honored. |
| `server.js` | Allows `PUBLIC_APP_URL` and `FRONTEND_ORIGIN` for credentialed CORS; production session/CSRF cookies remain `Secure` and `SameSite=None`. |
| `Backend/routes/api.js` | Clears cookies with the same production cross-origin attributes. |
| `.env.example` | Keeps localhost for local development and clarifies that Vercel's public origin is not a secret. |
| `README.md` | Documents exact Vercel variables, build settings and Render CORS/auth configuration. |
| `package.json` | Includes build configuration tests in `npm test`. |

`vercel.json` already specifies `npm ci`, `npm run build` and `dist`. It routes the public Render-served pages through the actual backend host. The Vercel dashboard Root Directory is not represented in this file; it must remain `.`.

## Environment and API Behavior

- Explicit `FRONTEND_API_URL` always wins; values can differ between Preview and Production.
- If unset in a Vercel build, the configured public backend origin is `https://blogging-platform-zkur.onrender.com`.
- Without Vercel and without the variable, local builds use same-origin API requests.
- Local development may use `http://localhost:3000`.
- Vercel rejects localhost, HTTP non-local URLs, credentials, paths, query strings, fragments, and `/api` suffixes.
- A single trailing slash is normalized.
- The frontend API helper combines the origin and exactly one `/api` prefix.
- `dist/runtime-config.json` stores only the public `apiBaseUrl`. No Supabase secret or `SESSION_SECRET` is written to the frontend build.
- Diagnostic output logs variable presence/source, not credentials or secret values.

## Verification

- `npm ci`: passed
- `npm test`: 9 tests passed (2 backend integration tests and 7 build configuration tests)
- `npm run build`: passed
- Build with `FRONTEND_API_URL=https://blogging-platform-zkur.onrender.com`: passed
- Vercel build with the same actual Render URL: passed
- Missing Vercel override: uses the configured Render default
- Invalid Vercel localhost override: rejected
- Dependency audit: 0 known vulnerabilities

Live checks:

- Render `GET /api/health`: HTTP 200; Supabase reports configured and connected.
- CORS preflight from the previously documented Vercel hostname `https://blogging-platform-frontend-5w4j.vercel.app`: HTTP 403, not allowlisted by the live backend.
- That hostname currently returns Vercel `DEPLOYMENT_NOT_FOUND`, so it cannot be confirmed as the active frontend origin. The exact current Vercel domain must be obtained from the project owner/dashboard before fixing the live CORS allowlist.

No Vercel or Render dashboard changes were made, and no deployment was performed.

## Manual Vercel Configuration

1. In Vercel open the project **Settings -> Environment Variables**.
2. Add `FRONTEND_API_URL` with value `https://blogging-platform-zkur.onrender.com`.
3. Apply it to Production and Preview (or choose per-environment origins). The build uses this value as a fallback if omitted, but explicit configuration is recommended.
4. Confirm Root Directory `.`, Install Command `npm ci`, Build Command `npm run build`, Output Directory `dist`, and Node.js `22.x`.
5. Redeploy to apply environment changes.

Do not add Supabase secret keys, `SESSION_SECRET`, or database credentials to Vercel.

## Manual Render Configuration

Set the following in Render's private environment settings:

- `NODE_ENV=production`
- `BACKEND_PUBLIC_URL=https://blogging-platform-zkur.onrender.com`
- `PUBLIC_APP_URL=<actual deployed Vercel origin>`
- `FRONTEND_ORIGIN=<actual deployed Vercel origin>` (comma-separated if multiple)
- `SESSION_SECRET=<stable random value of at least 32 characters>`
- Supabase backend variables (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`)

The current Vercel project origin must be identified, then set identically in Render `PUBLIC_APP_URL` and `FRONTEND_ORIGIN` and in Supabase Auth's allowed redirect URLs. Production browser sessions require HTTPS credentialed CORS and `Secure; HttpOnly; SameSite=None` cookies. No live deployment is claimed.
