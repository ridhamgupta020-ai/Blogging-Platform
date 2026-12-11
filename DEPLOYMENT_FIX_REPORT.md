# Vercel Deployment Fix Report

## Root Cause

The Vercel build failed because `npm run build` intentionally required `process.env.FRONTEND_API_URL` when the `VERCEL` environment variable was present, but the Vercel project did not have that build-time variable configured. The previous error was:

```text
Set FRONTEND_API_URL in Vercel to the deployed Render backend origin.
```

The build code also needed clearer distinction between local HTTP origins and Vercel production HTTPS origins.

## Implemented Fixes

| File | Change |
|---|---|
| `scripts/build-frontend.js` | Added testable `validateFrontendApi` validation, trailing-slash normalization, Vercel missing-variable errors, production HTTPS enforcement and localhost restrictions. |
| `scripts/build-frontend.test.js` | Added missing, invalid, valid HTTPS and local HTTP URL tests. |
| `package.json` | Included build-configuration tests in `npm test` and coverage runs. |
| `Frontend/js/api.js` | Already centralizes API paths and runtime configuration; it continues to use `/api` once per request. |
| `Frontend/js/membership-page.js` | Changed direct backend fetches to `PlatformAPI.request` so the configured backend origin is used consistently. |
| `server.js` | Production session and CSRF cookies use `Secure` and `SameSite=None`; CORS additionally accepts `PUBLIC_APP_URL` plus `FRONTEND_ORIGIN`. |
| `Backend/routes/api.js` | Logout clears session and CSRF cookies with the production cookie policy. |
| `.env.example` | Documented one production/local `FRONTEND_API_URL` variable and removed the conflicting duplicate entry. |
| `README.md` | Added exact Vercel and Render environment-variable configuration steps. |
| `vercel.json` | Confirmed install/build/output settings. Existing public-route rewrites must remain synchronized with `BACKEND_PUBLIC_URL`. |

## Build Behavior

Local build without `FRONTEND_API_URL` uses same-origin API paths.

Local build with:

```text
http://localhost:3000
```

is valid and writes that origin to `dist/runtime-config.json`.

Vercel build requires:

```text
https://your-actual-render-service.onrender.com
```

An origin containing `/api`, a path, query, fragment or credentials is rejected. `localhost` is rejected in Vercel mode.

## Test Results

- `npm ci`: passed
- `npm test`: 6 tests passed
- Frontend build: passed
- Vercel-mode valid HTTPS build: passed
- Vercel-mode validation unit tests: passed
- Dependency audit: 0 vulnerabilities

The test suite is not a live Vercel deployment verification.

## Required Vercel Dashboard Configuration

1. Open the Draftly Vercel project.
2. Select **Settings -> Environment Variables**.
3. Add `FRONTEND_API_URL`.
4. Set it to the actual public HTTPS Render service origin, not `localhost` and not a URL ending in `/api`.
5. Select Production and any Preview environments that should call the backend.
6. Confirm the project settings:
   - Root Directory: `.`
   - Install Command: `npm ci`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Node.js: 22.x
7. Redeploy from the Vercel dashboard.

Do not place Supabase secret keys or `SESSION_SECRET` in Vercel variables.

## Required Render Configuration

Set:

- `NODE_ENV=production`
- `PUBLIC_APP_URL` to the deployed Vercel origin
- `BACKEND_PUBLIC_URL` to the deployed Render HTTPS origin
- `FRONTEND_ORIGIN` to the deployed Vercel origin
- `SESSION_SECRET` to a stable random value of at least 32 characters
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`

The actual Render and Vercel origins must match the CORS allowlist and redirect configuration.
