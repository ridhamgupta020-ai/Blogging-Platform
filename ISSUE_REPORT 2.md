# Draftly Blogging Platform — Deep Technical Audit (`ISSUE_REPORT.md`)

**Audit Date:** 2026-12-11  
**Repository:** `ridhamgupta020-ai/Blogging-Platform` (branch inspected: `fix/production-readiness`, commit `c042676`)  
**Scope:** Full static code audit, security review, configuration/deployment analysis, ESLint, automated test suite with coverage, `npm audit`, `npm outdated`, and HTML/asset integrity checks. No source files were modified, no secrets were exposed, and no destructive tests were executed against production.

---

## Executive Summary

The codebase has strong foundational security patterns in several areas (bcrypt password hashing for shadow profiles, `sanitize-html` on article bodies, magic-byte validation for local uploads, `crypto.timingSafeEqual` for Razorpay signature verification, and parameterized SQLite queries). However, **critical production runtime defects** exist in the **Supabase content mode** (`NODE_ENV=production`) and **cross-origin Vercel/Render deployment**, alongside **high-severity routing, autosave race-condition, security-header (CSP), and data-integrity bugs**. Most of the critical runtime bugs were masked because the automated test suite runs exclusively with `NODE_ENV=test`, which hardcodes `useSupabaseContent = false` and tests only the SQLite fallback.

---

## Section 1: Confirmed Bugs & Security Vulnerabilities

---

### ISSUE-001: Supabase Mode Strips `content`, `status`, `createdAt`, `updatedAt`, `description`, and `coverImage` on Dashboard, Profile, and Editor Endpoints
1. **Issue ID:** `ISSUE-001`
2. **Issue title:** Production Supabase mode omits private/editor fields in `GET /api/dashboard` and `GET /api/profile/blogs`, breaking Dashboard actions and wiping article content on Edit
3. **Severity:** Critical
4. **Affected file path:** `Backend/routes/api.js` and `Backend/services/supabase-content.js`
5. **Exact line number:** `Backend/routes/api.js:483`, `Backend/routes/api.js:1049`, and `Backend/services/supabase-content.js:116-158`
6. **Evidence and problematic code:**
   - `Backend/routes/api.js:483`:
     ```js
     const result = await contentStore.listBlogs({ authorId: req.user.supabase_user_id, status, page: 1, limit: 100, sort: "newest", viewerId: req.user.supabase_user_id });
     ```
   - `Backend/routes/api.js:1049`:
     ```js
     contentStore.listBlogs({ authorId: req.user.supabase_user_id, page: 1, limit: 10, sort: "newest", viewerId: req.user.supabase_user_id }),
     ```
   - `Backend/services/supabase-content.js:134, 157`:
     ```js
     async function listBlogs({ page = 1, limit = 9, query, category, tag, sort = "newest", authorId, status, viewerId, includePrivateContent = false } = {}) {
       ...
       blogs: rows.map((row) => includePrivateContent ? mapBlog(row, counts.get(row.id)) : publicBlog(row, counts.get(row.id))),
     ```
   - `Backend/services/supabase-content.js:116-132` (`publicBlog` returns only `id, slug, title, excerpt, cover_url, tags, category, read_time, published_at, author, like_count, comment_count, liked`).
7. **Root cause:** `GET /api/dashboard` and `GET /api/profile/blogs` call `contentStore.listBlogs(...)` without setting `includePrivateContent: true`, causing `listBlogs` to serialize private/author articles using `publicBlog()` instead of `mapBlog()`. In addition, `listBlogs` sorts by `published_at` instead of `updated_at`, so drafts (`published_at = null`) are not sorted by most recently updated.
8. **Steps to reproduce:**
   1. Run the backend with Supabase configured and `NODE_ENV=production` (`useSupabaseContent === true`).
   2. Create or publish an article.
   3. Open `dashboard.html` or click **Edit** (`editor.html?id=<uuid>`).
9. **Expected behavior:** Dashboard displays valid `Created`/`Updated` dates, accurate `Published`/`Draft` badges, a `View` button for published posts, working `Publish`/`Unpublish` toggles, and `editor.html?id=<uuid>` loads the article's `title`, `description`, `content`, and `coverImage`.
10. **Actual behavior:**
    - `dashboard-page.js:33` renders `Created Invalid Date · Updated Invalid Date` (`createdAt`/`updatedAt` are `undefined`).
    - `dashboard-page.js:39-40, 65` marks every article as `"Draft"` and hides the `View` link (`status` is `undefined`).
    - Clicking **Publish** in the dashboard (`dashboard-page.js:75-86`) sends `content: undefined`, triggering `400 "Add content before publishing."`.
    - Opening `editor.html?id=<uuid>` (`editor-page.js:304-308`) sets `description` and `content.innerHTML` to `"undefined"` and wipes `coverImage` to `null`.
11. **Recommended solution:** Pass `includePrivateContent: true` in `GET /api/dashboard` and `GET /api/profile/blogs`, allow `listBlogs` to sort by `updated_at` when `sort === "updated"`, and add a dedicated `GET /api/blogs/:id/edit` (or owner-aware `GET /api/blogs/:id` for authenticated owners) endpoint returning the full `mapBlog` object.
12. **Corrected code example:**
    ```js
    // Backend/routes/api.js
    const result = await contentStore.listBlogs({
      authorId: req.user.supabase_user_id,
      page: 1,
      limit: 10,
      sort: "updated",
      viewerId: req.user.supabase_user_id,
      includePrivateContent: true
    });
    ```
    ```js
    // Backend/services/supabase-content.js
    const order = sort === "title-asc"
      ? "title"
      : sort === "title-desc"
        ? "title"
        : sort === "updated"
          ? "updated_at"
          : "published_at";
    ```
13. **Detailed individual AI fix prompt:**
    > Update `Backend/routes/api.js` lines 483 and 1049 so `contentStore.listBlogs` receives `includePrivateContent: true` and `sort: "updated"`. Update `Backend/services/supabase-content.js` line 149 to support `sort === "updated"` ordering by `updated_at` descending. Add an automated test covering `createSupabaseContent` with `includePrivateContent: true` to verify `content`, `description`, `coverImage`, `status`, `createdAt`, and `updatedAt` are present.
14. **Verification and testing steps:**
    - Inspect JSON output of `GET /api/dashboard` and `GET /api/profile/blogs` under Supabase mode and confirm `content`, `status`, `description`, `coverImage`, `createdAt`, and `updatedAt` are present.
    - Open `dashboard.html`, verify dates and status pills, click Publish/Unpublish, and open `editor.html?id=<uuid>` to verify existing body and cover image load intact.

---

### ISSUE-002: Public `/blogs` SSR Page Loads `platform.js` Without `api.js`, Crashing All Auth/Stats/Newsletter JS
1. **Issue ID:** `ISSUE-002`
2. **Issue title:** `renderExplore` omits `<script src="${origin}/js/api.js">`, causing `window.PlatformAPI` to be `undefined` on `/blogs`
3. **Severity:** Critical
4. **Affected file path:** `Backend/services/public-pages.js`
5. **Exact line number:** `Backend/services/public-pages.js:182`
6. **Evidence and problematic code:**
   ```html
   <script src="${origin}/js/platform.js" defer></script></body></html>`;
   ```
   Whereas `Frontend/js/platform.js:4, 40` immediately accesses:
   ```js
   const api = window.PlatformAPI;
   ...
   const { user } = await api.request("auth/me");
   ```
7. **Root cause:** `renderExplore()` injects `platform.js` with `defer` but forgets to include `/js/api.js` before it (unlike `renderArticle` on line 225 and `blogs.html` on lines 116-117).
8. **Steps to reproduce:**
   1. Navigate to `/blogs` (both locally on Express and via Vercel rewrite to Render).
   2. Open browser DevTools Console.
9. **Expected behavior:** Header displays logged-in user/logout chip when authenticated, and logout/newsletter/stats work cleanly.
10. **Actual behavior:** `platform.js` throws `TypeError: Cannot read properties of undefined (reading 'request')`, breaking auth header rendering and newsletter submission on `/blogs`.
11. **Recommended solution:** Include `<script src="${origin}/js/api.js" defer></script>` before `platform.js` in `renderExplore()`.
12. **Corrected code example:**
    ```html
    <script src="${origin}/js/api.js" defer></script>
    <script src="${origin}/js/platform.js" defer></script></body></html>
    ```
13. **Detailed individual AI fix prompt:**
    > In `Backend/services/public-pages.js` at line 182 inside `renderExplore`, add `<script src="${origin}/js/api.js" defer></script>` immediately before `<script src="${origin}/js/platform.js" defer></script>`. Add a test assertion in `Backend/tests/api.test.js` verifying `/blogs` includes `/js/api.js` before `/js/platform.js`.
14. **Verification and testing steps:**
    - Fetch `GET /blogs`, verify both `/js/api.js` and `/js/platform.js` appear in order.
    - Open `/blogs` in a browser with DevTools open and verify zero console errors and correct `#authArea` rendering.

---

### ISSUE-003: Relative `login.html` and `profile.html` Links Resolve to 404 on `/blog/:slug` Pages
1. **Issue ID:** `ISSUE-003`
2. **Issue title:** Relative URLs in `api.js` (`redirectToLogin`) and `blog-page.js` resolve against `/blog/` and produce 404 errors
3. **Severity:** High
4. **Affected file path:** `Frontend/js/api.js` and `Frontend/js/blog-page.js`
5. **Exact line number:** `Frontend/js/api.js:105-108` and `Frontend/js/blog-page.js:68, 252`
6. **Evidence and problematic code:**
   - `Frontend/js/api.js:105-108`:
     ```js
     function redirectToLogin() {
       const next = `${location.pathname.split("/").pop() || "index.html"}${location.search}`;
       location.href = `login.html?next=${encodeURIComponent(next)}`;
     }
     ```
   - `Frontend/js/blog-page.js:68`:
     ```js
     author.href = `profile.html?user=${encodeURIComponent(blog.author.id)}`;
     ```
   - `Frontend/js/blog-page.js:252`:
     ```js
     link.href = item.slug ? `/blog/${encodeURIComponent(item.slug)}` : `blog.html?id=${encodeURIComponent(item.id)}`;
     ```
7. **Root cause:** Links omit a leading `/` (`login.html`, `profile.html`, `blog.html`). Because public articles are served at `/blog/:slug`, any relative URL resolves to `/blog/login.html` or `/blog/profile.html`, which do not exist. Additionally, `redirectToLogin()` strips the directory segment with `.split("/").pop()`, turning `/blog/my-slug` into `my-slug`.
8. **Steps to reproduce:**
   1. Open any published article at `/blog/<slug>`.
   2. Click the author name link, or (while signed out) click **Like** or submit a **Comment**.
9. **Expected behavior:** Author link navigates to `/profile.html?user=<id>`; unauthenticated Like/Comment navigates to `/login.html?next=/blog/<slug>`.
10. **Actual behavior:** Browser navigates to `/blog/profile.html?user=<id>` or `/blog/login.html?next=<slug>` and receives HTTP 404 (`404.html`).
11. **Recommended solution:** Prefix all app-level navigation paths with `/` (`/login.html`, `/profile.html`, `/blog.html`), preserve `location.pathname + location.search` in `redirectToLogin()`, and update `auth-page.js` to allow safe relative `/blog/...` paths (see `ISSUE-008`).
12. **Corrected code example:**
    ```js
    // Frontend/js/api.js
    function redirectToLogin() {
      const next = `${location.pathname}${location.search}`;
      location.href = `/login.html?next=${encodeURIComponent(next)}`;
    }
    ```
    ```js
    // Frontend/js/blog-page.js
    author.href = `/profile.html?user=${encodeURIComponent(blog.author.id)}`;
    ```
13. **Detailed individual AI fix prompt:**
    > Update `redirectToLogin` in `Frontend/js/api.js` (lines 105-108) to use `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`. Update `Frontend/js/blog-page.js` line 68 to `/profile.html?user=...` and line 252 fallback to `/blog.html?id=...`.
14. **Verification and testing steps:**
    - Load `/blog/<slug>` while logged out, click **Like**, confirm redirect goes to `/login.html?next=%2Fblog%2F...` (HTTP 200).
    - Click the author link on `/blog/<slug>` and confirm it navigates to `/profile.html?user=...` (HTTP 200).

---

### ISSUE-004: Draft Autosave Race Condition Can Revert a Newly Published Article Back to Draft
1. **Issue ID:** `ISSUE-004`
2. **Issue title:** `save("published", true)` and `clearDraftBtn` do not cancel pending `saveTimer`, allowing delayed draft autosave to overwrite a publish or recreate a cleared draft
3. **Severity:** High
4. **Affected file path:** `Frontend/js/editor-page.js`
5. **Exact line number:** `Frontend/js/editor-page.js:92-140, 244-259`
6. **Evidence and problematic code:**
   ```js
   async function save(status = "draft", redirect = false) {
     ...
     if (savePromise) await savePromise;
     ...
     savePromise = api.request(blogId ? `blogs/${blogId}` : "blogs", {
       method: blogId ? "PATCH" : "POST",
       body: payload(status)
     });
   ```
   ```js
   function scheduleSave() {
     setSaveState("Unsaved changes");
     updateStats();
     window.clearTimeout(saveTimer);
     saveTimer = window.setTimeout(() => save("draft"), 1000);
   }
   ```
   ```js
   document.getElementById("publishBtn").addEventListener("click", () => save("published", true));
   document.getElementById("clearDraftBtn").addEventListener("click", () => {
     ...
     blogId = null;
   });
   ```
7. **Root cause:**
   - Neither `save()` nor `clearDraftBtn` calls `window.clearTimeout(saveTimer)`. If a user edits and clicks **Publish Blog** within 1000ms, the pending timer can fire `save("draft")` after `save("published")` begins or resolves, reverting `status` back to `"draft"` in the database before redirect completes.
   - `if (savePromise) await savePromise;` sits outside the `try { ... } catch` block (line 108 vs line 116). If an in-flight autosave rejects, the awaiting `save("published", true)` throws an unhandled rejection before even entering `try/catch`, silently dropping the user's publish action.
8. **Steps to reproduce:**
   1. Type in the editor (`scheduleSave()` arms the 1000ms timer).
   2. Immediately click **Publish Blog** (or **Clear Draft**) within 1000ms.
9. **Expected behavior:** Clicking **Publish Blog** or **Clear Draft** cancels any pending autosave timer, waits safely (`try/catch` or `.catch(() => {})`) for any in-flight save, and never overwrites a `"published"` status with `"draft"`.
10. **Actual behavior:** Pending `save("draft")` timer fires `PATCH /api/blogs/:id` with `status: "draft"` or recreates a cleared draft.
11. **Recommended solution:** Clear `saveTimer` at the start of `save()` and inside `clearDraftBtn`, safely settle any prior `savePromise` with `.catch(() => {})`, and avoid firing autosave if the editor is currently publishing or navigating away.
12. **Corrected code example:**
    ```js
    async function save(status = "draft", redirect = false) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
      ...
      if (savePromise) {
        try { await savePromise; } catch {}
      }
      ...
    }
    ```
13. **Detailed individual AI fix prompt:**
    > Fix the autosave race conditions in `Frontend/js/editor-page.js`: clear `saveTimer` at the beginning of `save()` and in the `clearDraftBtn` handler, wrap `await savePromise` in `try { await savePromise; } catch {}` so a failed autosave does not abort a subsequent manual save/publish, and track a `isPublishing` flag so no autosave can fire after publish succeeds.
14. **Verification and testing steps:**
    - Type into `editor.html` and click **Publish Blog** within 200ms; inspect Network tab to verify only one `status: "published"` save occurs and no trailing `status: "draft"` `PATCH` request fires.
    - Repeat with **Clear Draft** and confirm no draft is created after clearing.

---

### ISSUE-005: Editor Cannot Load Existing Articles Beyond the 10 Most Recent (`limit: 10`)
1. **Issue ID:** `ISSUE-005`
2. **Issue title:** `editor-page.js` fetches `GET /api/dashboard` (capped at 10 items) to load an article by ID, failing for older posts
3. **Severity:** High
4. **Affected file path:** `Frontend/js/editor-page.js` and `Backend/routes/api.js`
5. **Exact line number:** `Frontend/js/editor-page.js:298-302` and `Backend/routes/api.js:1049, 1060`
6. **Evidence and problematic code:**
   - `Frontend/js/editor-page.js:298-302`:
     ```js
     if (blogId) {
       try {
         const { blogs } = await api.request("dashboard");
         const blog = blogs.find((entry) => entry.id === blogId);
         if (!blog) throw new Error("Article not found in your account.");
     ```
   - `Backend/routes/api.js:1049`: `limit: 10`; `Backend/routes/api.js:1060`: `LIMIT 10`.
7. **Root cause:** There is no single-article owner read endpoint (`GET /api/profile/blogs/:id` or owner-aware `GET /api/blogs/:id`). The editor piggybacks on `GET /api/dashboard`, which hardcodes `limit: 10`.
8. **Steps to reproduce:**
   1. Create 11 or more articles in one account.
   2. Open `editor.html?id=<id-of-11th-article>`.
9. **Expected behavior:** The editor loads the requested article owned by the authenticated user regardless of how many articles they have.
10. **Actual behavior:** `blogs.find(...)` returns `undefined` and throws `"Article not found in your account."`. Additionally, `dashboard-page.js` itself has no pagination or "View all" UI, so articles past the latest 10 are unreachable in the Dashboard too.
11. **Recommended solution:** Add `GET /api/profile/blogs/:id` (protected by `requireAuth`, verifying ownership for both drafts and published posts) and fetch it directly in `editor-page.js`; add pagination to `GET /api/dashboard` / `dashboard-page.js`.
12. **Corrected code example:**
    ```js
    // Backend/routes/api.js
    app.get("/api/profile/blogs/:id", requireAuth, asyncRoute(async (req, res, next) => {
      if (useSupabaseContent) {
        if (!validSupabaseId(req.params.id)) return next(new ApiError(400, "Invalid article."));
        const blog = await contentStore.getBlog(req.params.id, { ownerId: req.user.supabase_user_id, publicOnly: false, viewerId: req.user.supabase_user_id });
        return res.json({ blog });
      }
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) return next(new ApiError(400, "Invalid article."));
      const row = db.prepare(`${blogSelect} WHERE b.id = ?`).get(req.user.id, id);
      if (!row) return next(new ApiError(404, "Article not found."));
      if (row.user_id !== req.user.id) return next(new ApiError(403, "You cannot access this article."));
      res.json({ blog: blogRow(row, req.user.id) });
    }));
    ```
13. **Detailed individual AI fix prompt:**
    > Add `GET /api/profile/blogs/:id` in `Backend/routes/api.js` returning a single draft or published blog owned by `req.user` (403 if owned by another user, 404 if missing) for both Supabase and SQLite modes. Update `Frontend/js/editor-page.js` lines 300-302 to call `api.request(\`profile/blogs/\${encodeURIComponent(blogId)}\`)`. Add tests in `Backend/tests/api.test.js` for owner read and non-owner 403 rejection.
14. **Verification and testing steps:**
    - Create 12 drafts, open `editor.html?id=<1st-draft-id>`, confirm it loads properly.
    - Request `GET /api/profile/blogs/<other-user-blog-id>` and verify HTTP 403.

---

### ISSUE-006: `POST /api/migrate/local` Writes Only to SQLite, Losing Imported Articles in Supabase Production
1. **Issue ID:** `ISSUE-006`
2. **Issue title:** Local-storage migration endpoint ignores `useSupabaseContent` and persists imported articles only to SQLite
3. **Severity:** High
4. **Affected file path:** `Backend/routes/api.js`
5. **Exact line number:** `Backend/routes/api.js:495-545`
6. **Evidence and problematic code:**
   ```js
   app.post("/api/migrate/local", requireAuth, (req, res, next) => {
     try {
       ...
       const result = db.prepare(`
         INSERT INTO blogs (user_id, title, description, content, cover_image, category, tags, status, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'published' THEN datetime('now') ELSE NULL END)
       `).run(...);
   ```
   (Also note: `INSERT INTO blogs` omits `slug`, unlike line 682, and writes `cover_image` as `/uploads/...` local files.)
7. **Root cause:** `/api/migrate/local` was never updated when `useSupabaseContent` (`contentStore`) was introduced. Meanwhile `auth-page.js:46-48` deletes `localStorage.blogs` and `localStorage.draftBlog` immediately after the endpoint returns `{ imported }`.
8. **Steps to reproduce:**
   1. Populate `localStorage.blogs` / `localStorage.draftBlog` and log in with email/password against a production backend (`useSupabaseContent = true`).
   2. Accept the import prompt (`auth-page.js:44`).
9. **Expected behavior:** Imported articles and drafts are saved to Supabase (`blogs` and `blog-images`) when `useSupabaseContent` is enabled, so they appear in `/api/dashboard` and `/blogs`.
10. **Actual behavior:** Articles are inserted into SQLite without slugs, `localStorage` is cleared, and the imported articles never appear in Supabase `/api/dashboard` or `/blogs` — effectively losing the user's migrated articles in production.
11. **Recommended solution:** When `useSupabaseContent` is true, upload base64 images via `contentStore.uploadImage(...)` and insert posts via `contentStore.saveBlog(...)`, and also trigger `importLegacyBrowserData()` on `dashboard-page.js` for Google OAuth logins (or guard `localStorage` cleanup on actual `imported` persistence).
12. **Corrected code example:**
    ```js
    // Inside POST /api/migrate/local when useSupabaseContent is true:
    // Upload base64 data URLs through contentStore.uploadImage after magic-byte validation,
    // then persist each blog with contentStore.saveBlog({ authorId: req.user.supabase_user_id, ... }).
    ```
13. **Detailed individual AI fix prompt:**
    > Update `POST /api/migrate/local` in `Backend/routes/api.js` (lines 495-545) to be `asyncRoute` and branch on `useSupabaseContent`: validate embedded base64/cover images via `imageExtension`, upload them via `contentStore.uploadImage(req.user.supabase_user_id, ...)`, and save articles via `contentStore.saveBlog(...)`, while keeping `legacy_imports` idempotency. In SQLite mode, also generate `uniqueBlogSlug(title)` on insert.
14. **Verification and testing steps:**
    - Run `POST /api/migrate/local` in both SQLite and mocked Supabase modes and verify imported posts appear in `GET /api/dashboard` and have non-empty slugs.

---

### ISSUE-007: Helmet CSP Blocks Razorpay Checkout Script/Iframe and Google Fonts
1. **Issue ID:** `ISSUE-007`
2. **Issue title:** Content Security Policy in `server.js` omits `https://checkout.razorpay.com`, `https://api.razorpay.com`, `https://fonts.googleapis.com`, and `https://fonts.gstatic.com`
3. **Severity:** High
4. **Affected file path:** `server.js` and `Frontend/pages/pricing.html`
5. **Exact line number:** `server.js:322-335` and `Frontend/pages/pricing.html:10, 15`
6. **Evidence and problematic code:**
   ```js
   contentSecurityPolicy: {
     directives: {
       defaultSrc: ["'self'"],
       ...
       scriptSrc: ["'self'", "'unsafe-inline'"],
       styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
       fontSrc: ["'self'", "https://cdn.jsdelivr.net", "data:"],
       imgSrc: ["'self'", "data:", "blob:", "https:"],
       connectSrc: ["'self'", "https:"]
     }
   }
   ```
   While `pricing.html:15` loads `<script src="https://checkout.razorpay.com/v1/checkout.js" defer></script>` and multiple pages (`index.html`, `pricing.html`, `editor.html`, `blogs.html`, `about.html`, `profile.html`, `newsletter.html`, `newsletter2.html`) load `https://fonts.googleapis.com`.
7. **Root cause:** Helmet CSP was configured without adding Razorpay's checkout script/frame origins or Google Fonts stylesheet/font origins (and `frameSrc` falls back to `defaultSrc: ["'self'"]`, blocking Razorpay's checkout iframe). Additionally, `'unsafe-inline'` in `scriptSrc` weakens XSS defense.
8. **Steps to reproduce:**
   1. Open `/pricing.html` (or `/`) served directly from the Express/Render backend (`https://blogging-platform-zkur.onrender.com/pricing.html`).
   2. Observe browser DevTools Console CSP violation errors for `checkout.razorpay.com` and `fonts.googleapis.com`.
9. **Expected behavior:** Razorpay Checkout loads and opens cleanly, Google Fonts render cleanly, and CSP stays tight without unnecessary `'unsafe-inline'` scripts.
10. **Actual behavior:** Browser refuses to execute `https://checkout.razorpay.com/v1/checkout.js` (`membership-page.js:188` hits `"Secure checkout could not be loaded"`) and refuses to load Google Fonts stylesheets when served through Express.
11. **Recommended solution:** Add `https://checkout.razorpay.com` to `scriptSrc`, add `frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"]`, add `https://fonts.googleapis.com` to `styleSrc`, and add `https://fonts.gstatic.com` to `fontSrc`. (Separately, remove inline `<script>` / `on*` handlers to allow dropping `'unsafe-inline'` from `scriptSrc`).
12. **Corrected code example:**
    ```js
    scriptSrc: ["'self'", "'unsafe-inline'", "https://checkout.razorpay.com"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com"],
    fontSrc: ["'self'", "https://cdn.jsdelivr.net", "https://fonts.gstatic.com", "data:"],
    frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
    ```
13. **Detailed individual AI fix prompt:**
    > Update Helmet `contentSecurityPolicy.directives` in `server.js` (lines 322-335) to permit `https://checkout.razorpay.com` in `scriptSrc`, `https://api.razorpay.com` and `https://checkout.razorpay.com` in `frameSrc`, `https://fonts.googleapis.com` in `styleSrc`, and `https://fonts.gstatic.com` in `fontSrc`. Verify `pricing.html` and `index.html` load without CSP errors when served by Express.
14. **Verification and testing steps:**
    - Start Express locally, open `http://localhost:3000/pricing.html` and `http://localhost:3000/`, and verify zero CSP errors in DevTools Console and `typeof window.Razorpay === "function"`.

---

### ISSUE-008: `auth-page.js` Post-Login `next` Whitelist Breaks Redirects for `editor.html`, UUID Articles, `/pricing.html`, and `/blog/:slug`
1. **Issue ID:** `ISSUE-008`
2. **Issue title:** Post-login redirect check rejects `editor.html`, UUID `editor.html?id=<uuid>`, `/pricing.html`, and `/blog/:slug`
3. **Severity:** High
4. **Affected file path:** `Frontend/js/auth-page.js`
5. **Exact line number:** `Frontend/js/auth-page.js:125-129`
6. **Evidence and problematic code:**
   ```js
   const requested = new URLSearchParams(location.search).get("next");
   const allowedPages = new Set(["dashboard.html", "profile.html", "blogs.html"]);
   location.href = allowedPages.has(requested) || /^editor\.html\?id=\d+$/.test(requested || "")
     ? requested
     : "dashboard.html";
   ```
7. **Root cause:** The whitelist only matches exact strings `"dashboard.html"`, `"profile.html"`, `"blogs.html"`, and numeric `editor.html?id=\d+`. It fails to handle:
   - `editor.html` (from `editor-page.js:24` when starting a new story while logged out)
   - `editor.html?id=<uuid>` (used in Supabase production mode where blog IDs are UUIDs)
   - `/pricing.html` (from `membership-page.js:238`)
   - `/blog/<slug>` (from `api.js:106` when clicking Like/Comment while logged out)
8. **Steps to reproduce:**
   1. While logged out, click **Write** (`editor.html`) or **Upgrade** on `pricing.html`.
   2. Complete email/password login on `login.html?next=editor.html` (or `next=%2Fpricing.html`).
9. **Expected behavior:** After signing in, the user is returned to the page they came from (`editor.html`, `editor.html?id=<uuid>`, `/pricing.html`, or `/blog/<slug>`).
10. **Actual behavior:** User is always redirected to `dashboard.html` instead of their intended destination.
11. **Recommended solution:** Parse `requested` safely with `new URL(requested, location.origin)` and allow any same-origin pathname matching a safe allowlist (`/dashboard.html`, `/profile.html`, `/blogs`, `/blogs.html`, `/editor.html`, `/pricing.html`, `/blog/...`) while preserving safe search params and rejecting protocol-relative/external URLs (`//evil.com`).
12. **Corrected code example:**
    ```js
    const requested = new URLSearchParams(location.search).get("next");
    let target = "dashboard.html";
    if (requested && !requested.startsWith("//")) {
      try {
        const parsed = new URL(requested, location.origin);
        if (parsed.origin === location.origin && (
          ["/dashboard.html", "/profile.html", "/blogs", "/blogs.html", "/editor.html", "/pricing.html"].includes(parsed.pathname) ||
          /^\/blog\/[a-z0-9-]+$/i.test(parsed.pathname)
        )) {
          target = `${parsed.pathname}${parsed.search}`;
        }
      } catch {}
    }
    location.href = target;
    ```
13. **Detailed individual AI fix prompt:**
    > Update `Frontend/js/auth-page.js` lines 125-129 to safely validate same-origin `next` URLs for `/dashboard.html`, `/profile.html`, `/blogs`, `/blogs.html`, `/editor.html` (with optional numeric or UUID `?id=`), `/pricing.html`, and `/blog/:slug`, blocking open redirects (`//` or external origins).
14. **Verification and testing steps:**
    - Test `login.html?next=editor.html`, `login.html?next=editor.html%3Fid%3D550e8400-e29b-41d4-a716-446655440000`, `login.html?next=%2Fpricing.html`, and `login.html?next=https%3A%2F%2Fevil.example` (verifying evil URLs fall back to `dashboard.html`).

---

### ISSUE-009: Supabase Image Upload Skips Magic-Byte Validation (`imageExtension`), Trusting Client `mimetype`
1. **Issue ID:** `ISSUE-009`
2. **Issue title:** `contentStore.uploadImage` trusts client-supplied `file.mimetype` without inspecting binary magic bytes
3. **Severity:** High
4. **Affected file path:** `Backend/services/supabase-content.js` and `Backend/routes/api.js`
5. **Exact line number:** `Backend/services/supabase-content.js:252-260` and `Backend/routes/api.js:466, 575`
6. **Evidence and problematic code:**
   - `Backend/services/supabase-content.js:252-260`:
     ```js
     async function uploadImage(authUserId, file) {
       if (!file || !authUserId) throw new ApiError(400, "Choose an image to upload.");
       const extension = file.mimetype === "image/png" ? "png" : file.mimetype === "image/webp" ? "webp" : "jpg";
       const objectPath = `${authUserId}/${crypto.randomUUID()}.${extension}`;
       const { error } = await client.storage.from("blog-images").upload(objectPath, file.buffer, {
         contentType: file.mimetype,
     ```
   - Compare with local `saveImage` in `server.js:177-184`, which calls `imageExtension(file.buffer)` to verify PNG/JPEG/WEBP magic bytes before saving.
7. **Root cause:** `upload` multer `fileFilter` (`server.js:163`) only checks `file.mimetype` (derived from the multipart part's client-controlled `Content-Type` header). In `useSupabaseContent` mode, `api.js:466, 575` calls `contentStore.uploadImage(...)` directly without calling `imageExtension(req.file.buffer)`.
8. **Steps to reproduce:**
   1. Send an authenticated `POST /api/uploads/images` or `POST /api/profile/avatar` request in Supabase mode with non-image file bytes (e.g., plain text or script content) and multipart part `Content-Type: image/png`.
9. **Expected behavior:** Server validates magic bytes (`PNG`, `JPEG`, `WebP`) before uploading to Supabase Storage and rejects spoofed files with HTTP 415.
10. **Actual behavior:** Server accepts the arbitrary bytes and uploads them to the public `blog-images` bucket.
11. **Recommended solution:** Pass `imageExtension` into `createSupabaseContent` (or run magic-byte validation in `upload.single` / a shared middleware before both SQLite and Supabase upload handlers) and derive both the file extension and `contentType` from the validated magic bytes.
12. **Corrected code example:**
    ```js
    // In server.js / shared image helper:
    const extension = imageExtension(file.buffer);
    if (!extension) throw new ApiError(415, "The uploaded file is not a valid JPG, PNG, or WebP image.");
    const contentType = extension === ".png" ? "image/png" : extension === ".webp" ? "image/webp" : "image/jpeg";
    ```
13. **Detailed individual AI fix prompt:**
    > Extract `imageExtension(buffer)` into a shared utility or pass it into `createSupabaseContent`. In `Backend/services/supabase-content.js` lines 252-260, validate `file.buffer` magic bytes before uploading to `blog-images`, throwing `ApiError(415, ...)` on mismatch and using the detected extension and canonical MIME type.
14. **Verification and testing steps:**
    - Upload a text file labeled `image/png` to `/api/uploads/images` and assert HTTP 415 in both SQLite and Supabase modes.
    - Upload a valid JPEG/PNG/WebP and assert HTTP 201.

---

### ISSUE-010: Cross-Site Vercel-to-Render Cookies (`SameSite=None`) Break Auth, CSRF, and Password Reset in Third-Party Cookie-Blocking Browsers
1. **Issue ID:** `ISSUE-010`
2. **Issue title:** Split-origin architecture (`*.vercel.app` -> `*.onrender.com`) relies on third-party cookies for `blog.sid` and `draftly.csrf`, failing in Safari ITP, Brave, Firefox ETP, and Chrome Incognito
3. **Severity:** High
4. **Affected file path:** `vercel.json`, `server.js`, and `Frontend/js/api.js`
5. **Exact line number:** `vercel.json:7-15`, `server.js:350-380`, and `Frontend/js/api.js:4-66`
6. **Evidence and problematic code:**
   - `vercel.json:7-15` rewrites `/`, `/blogs`, `/blog.html`, `/blog/:slug`, `/sitemap.xml`, `/robots.txt` to Render, **but does NOT rewrite `/api/*` or `/auth/*`**.
   - `scripts/build-frontend.js:13` sets `apiBaseUrl` to `https://blogging-platform-zkur.onrender.com`, so `Frontend/js/api.js` sends direct cross-site XHR/fetch requests from `*.vercel.app` to `*.onrender.com` with `credentials: "include"`.
   - `server.js:358-360, 374-376` sets `blog.sid` and `draftly.csrf` with `sameSite: "none", secure: true`.
7. **Root cause:** `.vercel.app` and `.onrender.com` are distinct registrable domains (cross-site). Browsers with third-party cookie blocking (Safari ITP by default, Chrome Incognito, Firefox Strict, Brave) drop `Set-Cookie` from `*.onrender.com` when the top-level page is `*.vercel.app`. Without cookies, `req.session.csrfToken` and `draftly.csrf` are missing on subsequent `POST` requests, causing `403 "Invalid or missing CSRF token."` on login, signup, newsletter, and password reset (`reset-password.html`).
8. **Steps to reproduce:**
   1. Open the Vercel-hosted `login.html` or `index.html` in Safari (with default "Prevent cross-site tracking" enabled) or Chrome Incognito (with third-party cookies blocked).
   2. Attempt to log in or submit the newsletter form.
9. **Expected behavior:** Auth sessions and CSRF cookies are first-party on the Vercel origin and work across all browsers.
10. **Actual behavior:** `POST /api/auth/login` and `POST /api/newsletter` fail with `403 Invalid or missing CSRF token.` or fail to persist the `blog.sid` session cookie across page reloads.
11. **Recommended solution:** Proxy `/api/:path*`, `/auth/:path*`, and `/uploads/:path*` through `vercel.json` rewrites (or host frontend + backend under subdomains of a shared custom domain) and use same-origin `apiBaseUrl: ""` on Vercel so cookies become first-party `SameSite=Lax`. *(Note: verify Vercel rewrite forwarding of `Set-Cookie` and `Cookie` headers during testing, or use a custom domain `api.<yourdomain>` + `<yourdomain>`.)*
12. **Corrected code example:**
    ```json
    // vercel.json (alternative: same-site custom domain for API)
    { "source": "/api/:path*", "destination": "https://blogging-platform-zkur.onrender.com/api/:path*" },
    { "source": "/auth/:path*", "destination": "https://blogging-platform-zkur.onrender.com/auth/:path*" },
    { "source": "/uploads/:path*", "destination": "https://blogging-platform-zkur.onrender.com/uploads/:path*" }
    ```
13. **Detailed individual AI fix prompt:**
    > Eliminate third-party cookie dependency between Vercel and Render: add `/api/:path*`, `/auth/:path*`, and `/uploads/:path*` rewrites in `vercel.json` (or configure same-site custom domains), update `scripts/build-frontend.js` to use same-origin `""` when proxied through Vercel, and ensure `allowBrowserRequests` and `PUBLIC_APP_URL` / `BACKEND_PUBLIC_URL` align with the proxied origin so `blog.sid` and `draftly.csrf` are first-party cookies.
14. **Verification and testing steps:**
    - Test login, dashboard, editor save, and newsletter subscription on Vercel using Safari (ITP enabled) and Chrome Incognito with third-party cookies blocked.

---

### ISSUE-011: Supabase Mode Falls Through to SQLite When `:id` Is Non-UUID (`validSupabaseId` Guard Bypass)
1. **Issue ID:** `ISSUE-011`
2. **Issue title:** Routes guarded by `if (useSupabaseContent && validSupabaseId(req.params.id))` fall back to SQLite when `:id` is not a UUID
3. **Severity:** High
4. **Affected file path:** `Backend/routes/api.js` and `server.js`
5. **Exact line number:** `Backend/routes/api.js:548, 561, 643, 695, 736, 942, 956, 982, 1007, 1019` and `server.js:550`
6. **Evidence and problematic code:**
   ```js
   app.patch("/api/blogs/:id", requireAuth, asyncRoute(async (req, res, next) => {
     try {
       if (useSupabaseContent && validSupabaseId(req.params.id)) {
         ...
         return res.json({ blog });
       }
       const id = Number(req.params.id);
       if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(400, "Invalid article.");
       const existing = db.prepare("SELECT * FROM blogs WHERE id = ?").get(id);
   ```
7. **Root cause:** Combining `useSupabaseContent` and `validSupabaseId(req.params.id)` in a single `if` causes any non-UUID ID (such as a legacy numeric ID `/api/blogs/1`) to bypass the `if` block and execute SQLite queries even when Supabase is the active content store.
8. **Steps to reproduce:**
   1. Enable `useSupabaseContent` (`NODE_ENV=production` with Supabase configured) on a server whose SQLite DB still contains legacy rows.
   2. Request `GET /api/blogs/1`, `PATCH /api/blogs/1`, or `DELETE /api/blogs/1`.
9. **Expected behavior:** When `useSupabaseContent` is active, non-UUID IDs immediately return `400 "Invalid article."` (or `400 "Invalid author."` / `"Invalid comment."`) without touching SQLite.
10. **Actual behavior:** The request falls through to SQLite, potentially reading or mutating stale pre-migration SQLite rows instead of rejecting the non-UUID ID.
11. **Recommended solution:** Check `if (useSupabaseContent)` first; inside that block, validate `validSupabaseId(req.params.id)` and throw `new ApiError(400, ...)` if invalid.
12. **Corrected code example:**
    ```js
    if (useSupabaseContent) {
      if (!validSupabaseId(req.params.id)) return next(new ApiError(400, "Invalid article."));
      await contentStore.deleteBlog(req.params.id, req.user.supabase_user_id);
      return res.status(204).end();
    }
    ```
13. **Detailed individual AI fix prompt:**
    > Refactor every `if (useSupabaseContent && validSupabaseId(req.params.id))` block in `Backend/routes/api.js` (lines 548, 561, 643, 695, 736, 942, 956, 982, 1007, 1019) and `server.js` (line 550) to check `if (useSupabaseContent)` alone, and inside it return `400` (`Invalid article.` / `Invalid author.` / `Invalid comment.`) if `validSupabaseId(req.params.id)` is false so Supabase mode never falls back to SQLite.
14. **Verification and testing steps:**
    - Send `GET /api/blogs/1` and `DELETE /api/blogs/1` in Supabase mode and assert HTTP 400 (`Invalid article.`), confirming SQLite is never queried.

---

### ISSUE-012: Missing Input Validation & Inconsistent 403/404 Handling in Like/Comment SQLite Endpoints
1. **Issue ID:** `ISSUE-012`
2. **Issue title:** `POST /api/blogs/:id/like`, `GET/POST /api/blogs/:id/comments`, and `PATCH/DELETE /api/comments/:id` lack `Number.isSafeInteger` validation and return 404 instead of 403 for non-owner comment edits/deletes
3. **Severity:** Medium
4. **Affected file path:** `Backend/routes/api.js`
5. **Exact line number:** `Backend/routes/api.js:945, 960, 987, 1011-1025`
6. **Evidence and problematic code:**
   ```js
   const id = Number(req.params.id);
   const blog = db.prepare("SELECT id FROM blogs WHERE id = ? AND status = 'published'").get(id);
   if (!blog) return next(new ApiError(404, "Article not found."));
   ```
   ```js
   const result = db.prepare("UPDATE comments SET body = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(body, id, req.user.id);
   if (!result.changes) return next(new ApiError(404, "Comment not found."));
   ```
7. **Root cause:** Unlike `/api/blogs/:id` (line 654), like and comment endpoints skip `if (!Number.isSafeInteger(id) || id < 1) return next(new ApiError(400, ...))`, and `PATCH/DELETE /api/comments/:id` filter by `user_id = ?` in the `UPDATE`/`DELETE` statement without checking whether the comment exists for another user (returning 404 instead of 403, inconsistent with `supabase-content.js:339, 347`).
8. **Steps to reproduce:**
   1. Send `POST /api/blogs/not-an-id/like` or `GET /api/blogs/not-an-id/comments`.
   2. Send `PATCH /api/comments/<other-users-comment-id>` in SQLite mode.
9. **Expected behavior:** Invalid IDs return `400`; editing/deleting another user's comment returns `403`.
10. **Actual behavior:** Invalid IDs return `404`; unauthorized comment mutations return `404`.
11. **Recommended solution:** Validate `Number.isSafeInteger(id) && id >= 1` on all ID params and look up comment ownership before `UPDATE`/`DELETE` to return `403` when owned by another user.
12. **Corrected code example:**
    ```js
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return next(new ApiError(400, "Invalid comment."));
    const existing = db.prepare("SELECT id, user_id FROM comments WHERE id = ?").get(id);
    if (!existing) return next(new ApiError(404, "Comment not found."));
    if (existing.user_id !== req.user.id) return next(new ApiError(403, "You cannot edit this comment."));
    ```
13. **Detailed individual AI fix prompt:**
    > Add `Number.isSafeInteger(id) && id >= 1` validation returning `400` in `Backend/routes/api.js` lines 945, 960, 987, 1011, and 1023, and update `PATCH /api/comments/:id` and `DELETE /api/comments/:id` to return `403` when the comment exists but belongs to another user. Add unit tests in `Backend/tests/api.test.js`.
14. **Verification and testing steps:**
    - Run `npm test` after adding assertions for invalid ID (`400`) and cross-user comment `PATCH`/`DELETE` (`403`).

---

### ISSUE-013: Missing `/images/2.jpg` Asset Causes 404 Error on Login Page
1. **Issue ID:** `ISSUE-013`
2. **Issue title:** `styles.css` references `/images/2.jpg` for `.layout:has(#loginForm) .side`, which does not exist in `Frontend/images/`
3. **Severity:** Medium
4. **Affected file path:** `Frontend/css/styles.css`
5. **Exact line number:** `Frontend/css/styles.css:2511`
6. **Evidence and problematic code:**
   ```css
   .layout:has(#loginForm) .side { background-image:url("/images/2.jpg")!important; background-position:center; background-size:cover; }
   ```
   Existing files in `Frontend/images/` are `1.jpg`, `3.jpg`, `6.jpg`, `7.png`, `8.jpg`, `8.webp`, `draftly-icon.svg`, `draftly-logo-dark.svg` (`2.jpg` is absent).
7. **Root cause:** Unused image `2.jpg` was removed or never committed while `styles.css` still points to `/images/2.jpg`.
8. **Steps to reproduce:**
   1. Open `/login.html` and inspect the Network tab in DevTools.
9. **Expected behavior:** Login side panel loads an existing background asset with HTTP 200.
10. **Actual behavior:** `GET /images/2.jpg` returns HTTP 404 (`404.html`), leaving only the flat fallback background.
11. **Recommended solution:** Update `url("/images/2.jpg")` to an existing image (such as `url("/images/1.jpg")` or `url("/images/6.jpg")`) or remove the missing image reference and rely on the CSS background color.
12. **Corrected code example:**
    ```css
    .layout:has(#loginForm) .side { background-image:url("/images/6.jpg")!important; background-position:center; background-size:cover; }
    ```
13. **Detailed individual AI fix prompt:**
    > Replace `url("/images/2.jpg")` at `Frontend/css/styles.css` line 2511 with an existing image in `Frontend/images/` (e.g., `/images/6.jpg`) and rebuild `dist/` if applicable.
14. **Verification and testing steps:**
    - Open `/login.html` and confirm zero 404 responses in the Network panel.

---

### ISSUE-014: `platform.js` Breaks `pricing.html` Header Layout and Ignores Logged-In State on `pricing.html`, `blog.html`, `newsletter.html`, `newsletter2.html`, and `short.html`
1. **Issue ID:** `ISSUE-014`
2. **Issue title:** `ensurePrimaryNavigation` injects links outside `.pricing-nav-links` on `pricing.html`, and 5 pages lack `#authArea`
3. **Severity:** Medium
4. **Affected file path:** `Frontend/js/platform.js`, `Frontend/pages/pricing.html`, `Frontend/pages/blog.html`, `Frontend/pages/newsletter.html`, `Frontend/pages/newsletter2.html`, `Frontend/pages/short.html`
5. **Exact line number:** `Frontend/js/platform.js:36-41, 70-88`, `Frontend/pages/pricing.html:20-45`, `Frontend/pages/blog.html:31-35`, `Frontend/pages/newsletter.html:19-23`, `Frontend/pages/newsletter2.html:18-22`, `Frontend/pages/short.html:15-21`
6. **Evidence and problematic code:**
   - `Frontend/js/platform.js:71`:
     ```js
     document.querySelectorAll(".nav-links,.nav-group,.profile-nav,header nav").forEach((nav) => {
     ```
   - `Frontend/pages/pricing.html:20-29`:
     ```html
     <header class="pricing-header">
       <nav class="pricing-nav" aria-label="Main navigation">
         <div class="pricing-nav-inner">
     ```
   - `pricing.html`, `blog.html`, `newsletter.html`, `newsletter2.html`, and `short.html` have no `id="authArea"` element.
7. **Root cause:** `platform.js` matches `header nav`, which selects `<nav class="pricing-nav">` (the outer container, not `.pricing-nav-center`), appending `<a>` tags directly as top-level children of `<nav class="pricing-nav">` outside `.pricing-nav-inner`. Meanwhile, pages without `#authArea` skip `renderAuth()`.
8. **Steps to reproduce:**
   1. Log in and visit `/pricing.html`, `/newsletter.html`, `/newsletter2.html`, or `/short.html`.
   2. Inspect the header DOM and UI.
9. **Expected behavior:** `pricing.html` keeps its flex/grid navbar intact and displays authenticated account/logout controls across all pages.
10. **Actual behavior:** `Explore Blogs`, `Dashboard`, and `Write` links are injected as raw flex siblings next to `.pricing-nav-inner` on `pricing.html`, and logged-in users still see `"Log in"` / no account chip on those 5 pages.
11. **Recommended solution:** Scope `ensurePrimaryNavigation()` to `.pricing-nav-center` (or add `data-skip-nav-inject` on `.pricing-nav`) and add `<ul class="auth-links" id="authArea"></ul>` to the navbars of `blog.html`, `newsletter.html`, `newsletter2.html`, `short.html`, and `pricing.html`.
12. **Corrected code example:**
    ```js
    // Frontend/js/platform.js
    document.querySelectorAll(".nav-links, .nav-group, .profile-nav, .pricing-nav-center, header nav:not(.pricing-nav)").forEach((nav) => {
    ```
13. **Detailed individual AI fix prompt:**
    > Update `ensurePrimaryNavigation` in `Frontend/js/platform.js` line 71 to target `.pricing-nav-center` instead of `header nav` on the pricing page, update `pricing.html` `/blogs.html` links to `/blogs`, and add `#authArea` account controls to `pricing.html`, `blog.html`, `newsletter.html`, `newsletter2.html`, and `short.html`.
14. **Verification and testing steps:**
    - Visit `pricing.html` at desktop (1280px) and mobile (375px) viewports while logged in and logged out; verify navbar alignment and `#authArea` rendering.

---

### ISSUE-015: Search Queries Ignore Tags in Supabase & SSR `/blogs` Despite UI Claiming Tag Search, and SQLite API Search Does Not Escape Wildcards
1. **Issue ID:** `ISSUE-015`
2. **Issue title:** Tag search mismatch across `/blogs` SSR, Supabase `listBlogs`, and SQLite `/api/blogs`
3. **Severity:** Medium
4. **Affected file path:** `server.js`, `Backend/services/supabase-content.js`, and `Backend/routes/api.js`
5. **Exact line number:** `server.js:481-485`, `Backend/services/supabase-content.js:139-142`, and `Backend/routes/api.js:609-613`
6. **Evidence and problematic code:**
   - UI placeholder (`public-pages.js:173`, `blogs.html:58`): `"Search title, content, or tags"`.
   - `server.js:483` (SSR `/blogs` SQLite):
     ```js
     where.push("(lower(b.title) LIKE ? OR lower(b.description) LIKE ? OR lower(b.content) LIKE ?)");
     ```
   - `Backend/services/supabase-content.js:141`:
     ```js
     if (escaped) request = request.or(`title.ilike.%${escaped}%,excerpt.ilike.%${escaped}%,content.ilike.%${escaped}%`);
     ```
   - `Backend/routes/api.js:611` (SQLite `/api/blogs`):
     ```js
     const match = `%${query}%`;
     ```
7. **Root cause:** SSR `getPublicListing` and Supabase `listBlogs` omit `tags` from the search predicate (`tags` is `text[]` in Postgres, which cannot use `ilike` directly in `.or(...)` without a generated text column or RPC/filter), while `api.js:611` forgets to escape `%` and `_` SQLite LIKE wildcards (allowing `?q=%` or `?q=___` wildcard matching).
8. **Steps to reproduce:**
   1. Publish an article titled `"Minimalism"` with tag `"productivity"`.
   2. Search `q=productivity` on `/blogs` (SSR) or in Supabase mode via `/api/blogs?q=productivity`.
   3. In SQLite mode, request `/api/blogs?q=%`.
9. **Expected behavior:** Searching `"productivity"` matches articles tagged `"productivity"` across all modes, and literal `%` / `_` characters in `q` are not treated as SQL wildcards.
10. **Actual behavior:** Searching a tag name returns 0 results in `/blogs` SSR and Supabase mode; `?q=%` matches all published articles in SQLite `/api/blogs`.
11. **Recommended solution:** Escape `%` and `_` with `ESCAPE '\'` in SQLite `LIKE`, add `lower(b.tags) LIKE ?` to `server.js:483`, and in Postgres add a `search_tags` text column or Postgres RPC/FTS index so `q` matches `tags` in Supabase too.
12. **Corrected code example:**
    ```js
    // Backend/routes/api.js & server.js (SQLite LIKE escaping)
    const escaped = query.replace(/[\\%_]/g, "\\$&");
    const match = `%${escaped}%`;
    where.push("(lower(b.title) LIKE ? ESCAPE '\\' OR lower(b.description) LIKE ? ESCAPE '\\' OR lower(b.content) LIKE ? ESCAPE '\\' OR lower(b.tags) LIKE ? ESCAPE '\\')");
    ```
13. **Detailed individual AI fix prompt:**
    > Fix search consistency across `server.js` (`getPublicListing`), `Backend/routes/api.js` (`GET /api/blogs`), and `Backend/services/supabase-content.js` (`listBlogs`): escape `%`, `_`, and `\` in SQLite `LIKE` queries with `ESCAPE '\\'`, include `lower(b.tags)` in `server.js` line 483, and add tag search support in `supabase-content.js` (e.g., via a Postgres `tags_text` generated column or RPC function).
14. **Verification and testing steps:**
    - Search for a tag-only term on both `/blogs` and `/api/blogs` and verify the matching article is returned.
    - Search `?q=%` and verify it only matches articles containing a literal `%`.

---

### ISSUE-016: Client Preview Renders Unsanitized `contenteditable` HTML (`innerHTML`)
1. **Issue ID:** `ISSUE-016`
2. **Issue title:** `editor-page.js` copies raw `fields.content.innerHTML` into the Preview modal without client-side sanitization
3. **Severity:** Medium
4. **Affected file path:** `Frontend/js/editor-page.js`
5. **Exact line number:** `Frontend/js/editor-page.js:271-273`
6. **Evidence and problematic code:**
   ```js
   const content = document.createElement("div");
   content.innerHTML = fields.content.innerHTML;
   previewBody.append(content);
   ```
7. **Root cause:** Server-side `sanitize-html` only runs when saving via `POST/PATCH /api/blogs`. If a user pastes tainted HTML into the `contenteditable` `#content` area and clicks **Preview**, inline event handlers or unsafe attributes execute immediately in the authenticated origin before saving.
8. **Steps to reproduce:**
   1. Paste rich HTML containing an inline event handler or `javascript:` link into `#content` in `editor.html`.
   2. Click **Preview**.
9. **Expected behavior:** Preview strips unsafe tags/attributes and `javascript:` URLs using the same allowlist as `server.js:248-268` (or previews from sanitized HTML).
10. **Actual behavior:** Raw `innerHTML` is inserted directly into `#previewBody`.
11. **Recommended solution:** Implement a client-side DOM sanitizer helper (walking parsed DOM nodes from `DOMParser` and keeping only the server allowlist of tags, attributes, and `http:`/`https:`/`mailto:` schemes) before assigning to `#previewBody` and on `paste` events in `#content`.
12. **Corrected code example:**
    ```js
    // Sanitize using DOMParser allowlist before rendering previewBody
    content.replaceChildren(sanitizeFragment(fields.content.innerHTML));
    ```
13. **Detailed individual AI fix prompt:**
    > Add a strict client-side `DOMParser` allowlist sanitizer in `Frontend/js/editor-page.js` matching the server's `sanitize-html` tag/attribute/scheme policy and apply it to `fields.content` on paste and inside the `previewBtn` handler (line 272) instead of assigning raw `innerHTML`.
14. **Verification and testing steps:**
    - Paste `<p>Hello</p><img src="x" onerror="window.__test=1">` into `#content`, click **Preview**, and verify `window.__test` remains `undefined` and `onerror` is stripped.

---

### ISSUE-017: SSR Article View Wiped and Re-Fetched on Every Load by `blog-page.js`, Breaking Progressive Rendering and Increasing Latency
1. **Issue ID:** `ISSUE-017`
2. **Issue title:** `blog-page.js` executes `article.replaceChildren()` on server-rendered `/blog/:slug` pages, discarding SSR HTML and `<nav class="article-internal-links">`
3. **Severity:** Medium
4. **Affected file path:** `Frontend/js/blog-page.js` and `Backend/services/public-pages.js`
5. **Exact line number:** `Frontend/js/blog-page.js:38-40, 244-257` and `Backend/services/public-pages.js:216-225`
6. **Evidence and problematic code:**
   - `Backend/services/public-pages.js:216-225` renders the full `<div class="article-print-content">...</div>` and `<nav class="article-internal-links">...</nav>`.
   - `Frontend/js/blog-page.js:38`:
     ```js
     article.replaceChildren();
     if (exportButton) article.append(exportButton);
     ```
7. **Root cause:** `blog-page.js` was originally built for the client-only `blog.html?id=...` page and still rebuilds the entire `<article id="blog">` DOM from scratch even when `serverRendered === true` (`article.dataset.blogId` is set), re-downloading the full article body and replacing the SSR-rendered content and internal links nav.
8. **Steps to reproduce:**
   1. Load `/blog/<slug>` with network throttling enabled.
   2. Observe the SSR article render, followed by `GET /api/blogs/:id` replacing the entire `<article>` DOM (and removing `<nav class="article-internal-links">`).
9. **Expected behavior:** On SSR `/blog/:slug` pages, `blog-page.js` hydrates only interactive sections (Like count/state and Comments) without destroying the SSR article body or causing layout shift.
10. **Actual behavior:** Full article HTML is downloaded twice (once in SSR HTML, once in `/api/blogs/:id` JSON) and the DOM is completely replaced.
11. **Recommended solution:** When `serverRendered` is true, keep `.article-print-content` and `.article-internal-links` intact, fetch only interactive like state + comments (or lightweight metadata), and mount `.article-actions` and `.comments-section` right before `.article-internal-links`.
12. **Corrected code example:**
    ```js
    // Inside Frontend/js/blog-page.js
    if (!serverRendered) {
      // Full DOM build only for legacy blog.html?id=...
    } else {
      // Hydrate only actions (like + share) and comments without replacing SSR article content
    }
    ```
13. **Detailed individual AI fix prompt:**
    > Refactor `Frontend/js/blog-page.js` so that when `serverRendered` (`article.dataset.blogId`) is true, it preserves the server-rendered `.article-print-content` and `.article-internal-links` DOM nodes and only attaches the interactive Like/Share actions and Comments section. Keep full client rendering only for `blog.html?id=...`.
14. **Verification and testing steps:**
    - Load `/blog/<slug>` and verify `.article-print-content` is not replaced/recreated, cover image does not re-fetch, and Like/Comment controls still work.

---

### ISSUE-018: `Contact.html` Form Only Writes to `localStorage` and Defines `submitForm` Twice
1. **Issue ID:** `ISSUE-018`
2. **Issue title:** Contact form never submits messages to a backend, defines duplicate `submitForm` functions, and leaves `#contactStatus` unused
3. **Severity:** Medium
4. **Affected file path:** `Frontend/pages/Contact.html`
5. **Exact line number:** `Frontend/pages/Contact.html:56, 75, 93-96, 101-135`
6. **Evidence and problematic code:**
   ```html
   <form class="contact-form" id="contact-form" onsubmit="submitForm(event)">
   ...
   <p class="contact-status" id="contactStatus" aria-live="polite"></p>
   ```
   ```js
   function submitForm(e) {
     e.preventDefault();
     alert("Message sent successfully!");
   }
   ...
   function submitForm(e) {
     ...
     localStorage.setItem("contactMessages", JSON.stringify(messages));
     alert("Message saved in this browser. No email was sent.");
   ```
7. **Root cause:** `Contact.html` contains leftover prototype inline JS with two `submitForm` declarations (the second shadows the first), uses blocking `alert()` dialogs, writes to `localStorage`, and has no `POST /api/contact` backend endpoint.
8. **Steps to reproduce:**
   1. Open `/Contact.html`, fill out the form, and click **Send Message**.
9. **Expected behavior:** Message is submitted to a backend API (`POST /api/contact`), stored in the database (or forwarded via mail service), and status is rendered in `#contactStatus`.
10. **Actual behavior:** Browser shows `alert("Message saved in this browser. No email was sent.")` and saves only to the visitor's own `localStorage`.
11. **Recommended solution:** Add a rate-limited `POST /api/contact` endpoint (persisting inquiries in SQLite/Supabase) and replace the duplicate inline script with external JS using `PlatformAPI.request("contact", ...)` and `#contactStatus`.
12. **Corrected code example:**
    ```js
    // Replace inline <script> in Contact.html with external handler:
    await window.PlatformAPI.request("contact", {
      method: "POST",
      body: { name, email, message }
    });
    ```
13. **Detailed individual AI fix prompt:**
    > Remove the duplicate inline `<script>` and `onsubmit` handler in `Frontend/pages/Contact.html` (lines 56, 92-144), create a rate-limited `POST /api/contact` endpoint in `Backend/routes/api.js` (and `contact_messages` table/migration), and add `Frontend/js/contact-page.js` using `PlatformAPI.request` and `#contactStatus`.
14. **Verification and testing steps:**
    - Submit the Contact form and verify a `201` response from `POST /api/contact`, inline confirmation in `#contactStatus`, and persistence in DB.

---

### ISSUE-019: `PATCH /api/membership/admin/plans/:slug` Lacks Numeric Price Validation
1. **Issue ID:** `ISSUE-019`
2. **Issue title:** Admin plan update endpoint accepts `NaN` or negative `priceInr` values
3. **Severity:** Medium
4. **Affected file path:** `Backend/routes/api.js`
5. **Exact line number:** `Backend/routes/api.js:936-938`
6. **Evidence and problematic code:**
   ```js
   const nextPrice = Number(req.body?.priceInr ?? plan.price_inr);
   const description = typeof req.body?.description === "string" ? req.body.description.trim() : plan.description;
   db.prepare("UPDATE membership_plans SET price_inr = ?, description = ?, recommended = ? WHERE slug = ?").run(nextPrice, description, Number(Boolean(req.body?.recommended)) || 0, slug);
   ```
7. **Root cause:** `nextPrice` is coerced via `Number(...)` without validating `Number.isInteger(nextPrice) && nextPrice >= 0` (and `recommended` forces `0` if omitted even when the plan was previously recommended).
8. **Steps to reproduce:**
   1. Call `PATCH /api/membership/admin/plans/premium` as an admin with `{ "priceInr": -50 }` or `{ "priceInr": "invalid" }`.
9. **Expected behavior:** Server rejects negative or non-integer prices with `400` and preserves `plan.recommended` when `req.body.recommended` is omitted.
10. **Actual behavior:** Stores negative price or `NaN` (coerced to `null`/`0` in SQLite) and clears `recommended` if omitted.
11. **Recommended solution:** Validate `Number.isInteger(nextPrice) && nextPrice >= 0 && nextPrice <= 1000000`, validate `description` via `text(...)`, and preserve `plan.recommended` when `req.body?.recommended === undefined`.
12. **Corrected code example:**
    ```js
    const nextPrice = req.body?.priceInr === undefined ? plan.price_inr : Number(req.body.priceInr);
    if (!Number.isInteger(nextPrice) || nextPrice < 0 || nextPrice > 1000000) {
      throw new ApiError(400, "Price must be a non-negative whole number.");
    }
    const description = req.body?.description === undefined ? plan.description : text(req.body.description, "Description", 300);
    const recommended = req.body?.recommended === undefined ? plan.recommended : Number(Boolean(req.body.recommended));
    ```
13. **Detailed individual AI fix prompt:**
    > Validate `priceInr` (non-negative integer), `description` (via `text()`), and optional `recommended` boolean in `PATCH /api/membership/admin/plans/:slug` at `Backend/routes/api.js` lines 931-940.
14. **Verification and testing steps:**
    - Send `{ "priceInr": -1 }` and `{ "priceInr": "abc" }` to `PATCH /api/membership/admin/plans/premium` and verify HTTP 400.

---

### ISSUE-020: Accessibility & Semantic HTML Defects in `Features.html`, `newsletter.html`, `newsletter2.html`, `short.html`, and `feature.js`
1. **Issue ID:** `ISSUE-020`
2. **Issue title:** Non-interactive `<div class="hamburger">` menus, unlabeled newsletter inputs, missing `<main>` landmarks, duplicate `.scroll-top` button, and duplicate `revealOnScroll` function
3. **Severity:** Medium
4. **Affected file path:** `Frontend/pages/Features.html`, `Frontend/pages/newsletter.html`, `Frontend/pages/newsletter2.html`, `Frontend/pages/short.html`, and `Frontend/js/feature.js`
5. **Exact line number:** `Features.html:21, 25`, `newsletter.html:22, 33-37, 41, 88`, `newsletter2.html:21, 29-33, 37, 79-82`, `short.html:20, 31-35, 113-120`, and `Frontend/js/feature.js:4-16, 43-55`
6. **Evidence and problematic code:**
   - `Features.html:21`, `newsletter.html:22`, `newsletter2.html:21`, `short.html:20`: `<div class="hamburger">☰</div>` (not a `<button>`, lacks `aria-expanded`, `aria-controls`, `aria-label`).
   - `Features.html`, `newsletter.html`, `newsletter2.html`: No `<main>` landmark.
   - `newsletter.html:33-37`, `newsletter2.html:29-33`, `short.html:31-35`: Inputs lack `<label>` or `aria-label`, email input lacks `required`, `<button>SUBSCRIBE</button>` omits `type="submit"`, and `newsletter.html:33` has `onsubmit="event.preventDefault(); alert('Subscribed!')"`.
   - `newsletter2.html:21, 79-82`: Inline `onclick="toggleMenu()"` conflicts with `platform.js` `.active` class toggling.
   - `newsletter.html:88`: Duplicate floating `<button class="scroll-top">` in addition to footer `.scroll-top` on line 83.
   - `Frontend/js/feature.js:4-16` and `43-55`: `revealOnScroll` is declared twice and binds two identical `scroll` listeners.
7. **Root cause:** Legacy static pages were not brought up to the same semantic HTML/ARIA standard as `index.html`, `blogs.html`, and `editor.html`, and `feature.js` has duplicated code.
8. **Steps to reproduce:**
   1. Open `Features.html`, `newsletter.html`, `newsletter2.html`, or `short.html` and navigate using `Tab` key or screen-reader landmark navigation.
9. **Expected behavior:** Every page has a `<main>` landmark, keyboard-accessible `<button class="hamburger" aria-expanded="false" aria-controls="...">`, properly labeled form inputs, and no duplicate scripts/buttons.
10. **Actual behavior:** Keyboard users cannot tab to `<div class="hamburger">`, screen readers find unlabeled newsletter fields and missing `<main>` landmarks on 3 pages, and `feature.js` runs `revealOnScroll` twice on every scroll event.
11. **Recommended solution:** Replace `<div class="hamburger">` with `<button class="hamburger" type="button" aria-controls="navLinks" aria-expanded="false" aria-label="Toggle navigation">`, wrap primary content in `<main>`, add accessible labels/`required`/`type="submit"` to newsletter forms, remove conflicting inline `<script>` / `onsubmit` / `onclick` handlers, remove the duplicate `.scroll-top` in `newsletter.html:88`, and deduplicate `feature.js`.
12. **Corrected code example:**
    ```html
    <button class="hamburger" type="button" aria-controls="navLinks" aria-expanded="false" aria-label="Toggle navigation">☰</button>
    ```
    ```html
    <form class="newsletter-form">
      <label class="sr-only" for="nlName">First name</label>
      <input id="nlName" name="name" type="text" placeholder="First Name">
      <label class="sr-only" for="nlEmail">Email address</label>
      <input id="nlEmail" name="email" type="email" placeholder="Email" required>
      <button type="submit">SUBSCRIBE</button>
    </form>
    ```
13. **Detailed individual AI fix prompt:**
    > Remediate HTML semantics, accessibility, and duplicate code in `Frontend/pages/Features.html`, `newsletter.html`, `newsletter2.html`, `short.html`, and `Frontend/js/feature.js`: convert `<div class="hamburger">` to `<button type="button">` with `aria-controls`/`aria-expanded`/`aria-label`, add `<main>` landmarks to `Features.html`, `newsletter.html`, and `newsletter2.html`, label all newsletter inputs, remove inline `onsubmit`/`onclick`/duplicate scripts and duplicate `.scroll-top`, and remove the duplicate `revealOnScroll` definition in `Frontend/js/feature.js`.
14. **Verification and testing steps:**
    - Run an automated HTML check verifying 0 `<div class="hamburger">`, `<main>` present on all pages, and all inputs labeled.
    - Keyboard-test hamburger menu and newsletter submission on mobile width (375px).

---

### ISSUE-021: `blogs.html` (`blogs-page.js`) Does Not Sync Filters/Page with URL Query Params, While Two Divergent Explore Implementations Coexist
1. **Issue ID:** `ISSUE-021`
2. **Issue title:** `/blogs.html` and `/blogs` implement separate UIs and `blogs-page.js` drops filters on refresh/share
3. **Severity:** Low
4. **Affected file path:** `Frontend/js/blogs-page.js`, `Frontend/pages/blogs.html`, `Frontend/pages/pricing.html`, `Frontend/pages/dashboard.html`, and `Frontend/js/auth-page.js`
5. **Exact line number:** `Frontend/js/blogs-page.js:25-42, 188-255`, `Frontend/pages/blogs.html:6`, `Frontend/pages/pricing.html:32, 104`, `Frontend/pages/dashboard.html:77`, and `Frontend/js/auth-page.js:126`
6. **Evidence and problematic code:**
   - `blogs-page.js:188-210` reads only DOM input values (`search?.value`, `category?.value`, `tag?.value`, `sort?.value`) and never reads `location.search` or calls `history.replaceState`.
   - `blogs.html:6` has `<meta name="robots" content="noindex,follow">` whereas `/blogs` (SSR `public-pages.js`) is indexed; footer links and `dashboard.html:77` link to `blogs.html` while `platform.js` rewrites top-nav links to `/blogs`.
7. **Root cause:** SSR `/blogs` was added alongside the legacy client-rendered `blogs.html`, leaving links split between `/blogs` and `/blogs.html`, and `blogs-page.js` never implemented URL query state sync.
8. **Steps to reproduce:**
   1. Visit `/blogs.html`, select a category/tag or page 2, and refresh the browser.
9. **Expected behavior:** Links across the app consistently point to `/blogs` (or `/blogs.html` redirects to `/blogs` / syncs filters with `location.search`).
10. **Actual behavior:** Refreshing `/blogs.html` resets all filters and page back to 1, and navigation is split between two different Explore pages.
11. **Recommended solution:** Standardize all internal links to `/blogs`, redirect `/blogs.html` -> `/blogs` (301) or sync `blogs-page.js` state with `URLSearchParams` + `history.replaceState`.
12. **Corrected code example:**
    ```js
    // In Frontend/js/blogs-page.js on init:
    const initial = new URLSearchParams(location.search);
    if (search && initial.get("q")) search.value = initial.get("q");
    ```
13. **Detailed individual AI fix prompt:**
    > Update internal links in `Frontend/pages/*.html` and `Frontend/js/auth-page.js` to use `/blogs` consistently (and optionally 301-redirect `/blogs.html` to `/blogs` in `server.js`/`vercel.json`), or hydrate and sync `q`, `category`, `tag`, `sort`, and `page` with `location.search` in `Frontend/js/blogs-page.js`.
14. **Verification and testing steps:**
    - Navigate to `/blogs` from header, footer, dashboard, and pricing page and verify consistent destination.

---

### ISSUE-022: `build-frontend.js` Injects Relative `canonical`, `og:url`, and `og:image` URLs
1. **Issue ID:** `ISSUE-022`
2. **Issue title:** Frontend build script generates relative paths for `canonical`, `og:url`, and `og:image`/`twitter:image`
3. **Severity:** Low
4. **Affected file path:** `scripts/build-frontend.js` and `Frontend/pages/index.html`
5. **Exact line number:** `scripts/build-frontend.js:113-130` and `Frontend/pages/index.html:18, 23`
6. **Evidence and problematic code:**
   ```js
   const canonicalPath = filename === "index.html" ? "/" : `/${filename}`;
   ...
   `<link rel="canonical" href="${canonicalPath}">`,
   `<meta property="og:url" content="${canonicalPath}">`,
   '<meta property="og:image" content="/images/draftly-icon.svg">',
   ```
7. **Root cause:** `build-frontend.js` sets `canonicalPath` without prepending `PUBLIC_APP_URL` (origin), and uses `/images/draftly-icon.svg` (both relative AND an SVG, whereas Open Graph / Twitter crawlers largely require absolute URLs and raster PNG/JPG/WebP images for social previews).
8. **Steps to reproduce:**
   1. Inspect `dist/pricing.html` or `dist/about.html` `<head>` tags generated by `npm run build`.
9. **Expected behavior:** `canonical`, `og:url`, and `og:image` use absolute `https://...` URLs (and a raster PNG/JPG fallback for social sharing cards).
10. **Actual behavior:** `dist/*.html` contains `<link rel="canonical" href="/pricing.html">` and `<meta property="og:image" content="/images/draftly-icon.svg">`.
11. **Recommended solution:** Read `PUBLIC_APP_URL` (with a validated production origin fallback) in `build-frontend.js` to build absolute `canonical`, `og:url`, and `og:image` URLs, and provide a 1200×630 PNG/JPG OG image.
12. **Corrected code example:**
    ```js
    const siteOrigin = normalizeSiteOrigin(env.PUBLIC_APP_URL); // e.g. https://...
    const canonicalUrl = siteOrigin ? `${siteOrigin}${canonicalPath}` : canonicalPath;
    ```
13. **Detailed individual AI fix prompt:**
    > Update `scripts/build-frontend.js` lines 113-130 to resolve `PUBLIC_APP_URL` when available so `canonical`, `og:url`, `og:image`, and `twitter:image` are absolute HTTPS URLs rather than root-relative paths.
14. **Verification and testing steps:**
    - Run `PUBLIC_APP_URL=https://example.vercel.app npm run build` and inspect `dist/about.html` `<head>` tags.

---

### ISSUE-023: ESLint Excludes `Frontend/js` and Fails If Run Against It; Unused Code & Assets Accumulate
1. **Issue ID:** `ISSUE-023`
2. **Issue title:** `Frontend/js` is excluded from `npm run lint` and `eslint.config.js` lacks browser globals, hiding unused variables and dead files
3. **Severity:** Low
4. **Affected file path:** `package.json`, `eslint.config.js`, `Frontend/js/editor-page.js`, `Frontend/js/court-enhancements.js`, `Frontend/css/`, `Frontend/images/`
5. **Exact line number:** `package.json:16`, `eslint.config.js:8-35`, `Frontend/js/editor-page.js:35`, `Frontend/js/court-enhancements.js:36, 46, 54, 62`
6. **Evidence and problematic code:**
   - `package.json:16`: `"lint": "eslint server.js Backend scripts"`
   - Running `npx eslint Frontend/js` produces **398 `no-undef` errors** (`window`, `document`, `localStorage`, `location`, `IntersectionObserver`, etc.) and **5 `no-unused-vars` warnings** (`previewWasShown` in `editor-page.js:35`, 4 unused `error` catch bindings in `court-enhancements.js`).
   - Unused files unreferenced by any HTML page: `Frontend/css/auth.css`, `Frontend/css/style.css`, `Frontend/css/court-enhancements.css`, `Frontend/js/court-enhancements.js`, and `Frontend/images/{1.jpg, 3.jpg, 7.png, 8.jpg, 8.webp}`.
   - `Frontend/pages/about.html:261-265, 271` declares unused variables (`authArea`, `newsletterForm`, `newsletterName`, `newsletterEmail`, `newsletterFeedback`, `yearEl`).
7. **Root cause:** ESLint was configured only with Node globals for backend files, and legacy/abandoned frontend CSS/JS/image files were left in the repository.
8. **Steps to reproduce:**
   1. Run `npx eslint Frontend/js`.
   2. Compare HTML/CSS/JS references against `Frontend/`.
9. **Expected behavior:** `npm run lint` validates both backend and `Frontend/js` cleanly with 0 errors and 0 warnings, and dead files are removed.
10. **Actual behavior:** `Frontend/js` is completely unlinted in CI (`ci.yml:18`), and dead files remain in `Frontend/` and `dist/`.
11. **Recommended solution:** Add a dedicated browser-environment override block for `Frontend/js/**/*.js` in `eslint.config.js`, include `Frontend/js` in `"lint"` in `package.json`, remove `previewWasShown` (`editor-page.js:35`), and delete confirmed dead files after verifying none are needed.
12. **Corrected code example:**
    ```js
    // eslint.config.js
    {
      files: ["Frontend/js/**/*.js"],
      languageOptions: {
        ecmaVersion: "latest",
        sourceType: "script",
        globals: {
          window: "readonly", document: "readonly", location: "readonly",
          history: "readonly", localStorage: "readonly", navigator: "readonly",
          fetch: "readonly", Headers: "readonly", FormData: "readonly",
          URL: "readonly", URLSearchParams: "readonly", Element: "readonly",
          IntersectionObserver: "readonly", MutationObserver: "readonly",
          alert: "readonly", confirm: "readonly", prompt: "readonly",
          console: "readonly", setTimeout: "readonly", clearTimeout: "readonly",
          setInterval: "readonly", clearInterval: "readonly"
        }
      }
    }
    ```
13. **Detailed individual AI fix prompt:**
    > Add a `Frontend/js/**/*.js` browser-globals config block to `eslint.config.js`, update `package.json` `"lint"` to `eslint server.js Backend scripts Frontend/js`, remove unused `previewWasShown` in `Frontend/js/editor-page.js` line 35, and remove unused files (`auth.css`, `style.css`, `court-enhancements.*`, unused images) after confirming nothing references them.
14. **Verification and testing steps:**
    - Run `npm run lint` and verify exit code 0 with 0 errors and 0 warnings.

---

### ISSUE-024: Built `dist/` Directory Is Tracked in Git While Rebuilt on Every Vercel Deploy
1. **Issue ID:** `ISSUE-024`
2. **Issue title:** `dist/` build artifacts (50 files) are committed to git instead of being ignored, causing repo drift against `Frontend/`
3. **Severity:** Low
4. **Affected file path:** `.gitignore` and `dist/`
5. **Exact line number:** `.gitignore:1-8` (missing `dist/`)
6. **Evidence and problematic code:**
   - `git ls-files dist` returns 50 tracked files including `dist/runtime-config.json` (`{"apiBaseUrl":"https://blogging-platform-zkur.onrender.com"}`).
   - `.gitignore` ignores `node_modules/`, `.env`, `Backend/data/`, `Backend/uploads/`, but not `dist/`.
   - `vercel.json:5` runs `"buildCommand": "npm run build"`, which regenerates `dist/` on deploy anyway; running `npm run build` locally with `.env` dirties all 20 tracked HTML/JSON files in `dist/`.
7. **Root cause:** `dist/` was committed earlier and never added to `.gitignore` + removed from git index.
8. **Steps to reproduce:**
   1. Run `git ls-files dist`.
   2. Run `npm run build` locally with `FRONTEND_API_URL=http://localhost:3000` in `.env` and observe `git status` shows modified tracked files in `dist/`.
9. **Expected behavior:** Build output `dist/` is git-ignored and generated cleanly during CI and Vercel deployments.
10. **Actual behavior:** Generated artifacts are tracked in git, causing noisy diffs and stale-artifact risks.
11. **Recommended solution:** Add `dist/` to `.gitignore` and untrack it (`git rm -r --cached dist` when ready to apply).
12. **Corrected code example:**
    ```gitignore
    node_modules/
    dist/
    .env
    ```
13. **Detailed individual AI fix prompt:**
    > Add `dist/` to `.gitignore` and remove tracked `dist/` files from git index (`git rm -r --cached dist`) while keeping `npm run build` in `vercel.json` and `.github/workflows/ci.yml`.
14. **Verification and testing steps:**
    - Run `npm run build` followed by `git status` and confirm working tree remains clean.

---

## Section 2: Potential Risks (Architecture, Security Hardening & Scalability)

---

### RISK-001: Split Persistence Between SQLite (Auth/Sessions/Memberships) and Supabase (Content), Plus Ephemeral Render Disk Risk
1. **Issue ID:** `RISK-001`
2. **Issue title:** Sessions, local user mappings, memberships, and Razorpay payments reside only in SQLite while blogs/comments/likes live in Supabase
3. **Severity:** High
4. **Affected file path:** `Backend/config/database.js`, `Backend/routes/api.js`, `render.yaml`, `supabase/migrations/`
5. **Exact line number:** `Backend/config/database.js:15-166`, `render.yaml:14-17, 32-35`, `server.js:44-86, 114-119`
6. **Evidence and problematic code:**
   - `supabase/migrations/*.sql` defines `profiles`, `categories`, `blogs`, `comments`, `likes`, `newsletter_subscribers` — **no** `sessions`, `user_memberships`, `payment_transactions`, `membership_plans`, or `membership_audit_logs` tables.
   - `render.yaml:32-35` defines a 1 GB persistent disk at `/var/data`, which requires a paid Render plan; if Render runs without the disk attached (or is redeployed/scaled horizontally to >1 instance), SQLite resets, wiping all active sessions, user-to-`supabase_user_id` mappings (`users`), uploads fallback, and paid membership records.
7. **Root cause:** Hybrid migration moved content tables to Supabase Postgres while leaving sessions and Razorpay membership tables in local single-node SQLite.
8. **Steps to reproduce:**
   1. Start the server with a fresh `DATABASE_PATH` while keeping the same Supabase project.
   2. Observe that `user_memberships` and `payment_transactions` are empty and `sessions` are wiped.
9. **Expected behavior:** Paid membership entitlements, payment ledger records, and sessions survive container restarts and horizontal scaling.
10. **Actual behavior:** Any SQLite loss or multi-instance scaling wipes sessions and paid membership records even though Supabase content survives.
11. **Recommended solution:** Migrate `membership_plans`, `membership_features`, `plan_features`, `user_memberships`, `payment_transactions`, `payment_webhook_events`, `membership_audit_logs`, and `sessions` to Supabase Postgres (or Redis/Postgres session store) and verify Render disk attachment/backups if SQLite remains in use.
12. **Corrected code example:**
    ```sql
    -- Example additive Supabase migration for user_memberships
    create table if not exists public.user_memberships (
      id uuid primary key default extensions.gen_random_uuid(),
      user_id uuid not null references public.profiles(id) on delete cascade unique,
      plan_slug text not null,
      payment_id text,
      order_id text unique,
      activation_date timestamptz not null default now(),
      expiry_date timestamptz,
      membership_status text not null default 'active'
    );
    ```
13. **Detailed individual AI fix prompt:**
    > Create additive Supabase migrations for `membership_plans`, `membership_features`, `plan_features`, `user_memberships`, `payment_transactions`, `payment_webhook_events`, and `membership_audit_logs` keyed by `profiles(id)` UUID, and update `Backend/routes/api.js` membership routes to use Supabase when `useSupabaseContent` is enabled.
14. **Verification and testing steps:**
    - Apply migrations to a staging Supabase project, complete a test checkout/verification, restart the Node process with an empty SQLite file, and verify `GET /api/membership/me` still returns the active paid plan.

---

### RISK-002: Missing Razorpay Webhook Handler (`payment_webhook_events` Table Unused)
1. **Issue ID:** `RISK-002`
2. **Issue title:** `RAZORPAY_WEBHOOK_SECRET` and `payment_webhook_events` exist, but no `/api/membership/webhook` endpoint is implemented
3. **Severity:** High
4. **Affected file path:** `Backend/config/database.js`, `.env.example`, `Backend/routes/api.js`
5. **Exact line number:** `Backend/config/database.js:126-133`, `.env.example:18`, `Backend/routes/api.js:838-912`
6. **Evidence and problematic code:**
   - `database.js:126-133` creates `payment_webhook_events` (`event_id`, `provider`, `event_type`, `payload`).
   - `.env.example:18` defines `RAZORPAY_WEBHOOK_SECRET`.
   - Searching `Backend/` and `server.js` for `RAZORPAY_WEBHOOK_SECRET` or `payment_webhook_events` yields zero references.
7. **Root cause:** Payment verification relies solely on the browser callback calling `POST /api/membership/verify` (`membership-page.js:203`).
8. **Steps to reproduce:**
   1. User pays in Razorpay Checkout and loses network connectivity or closes the tab before `handler` calls `POST /api/membership/verify`.
9. **Expected behavior:** Razorpay server-to-server webhook (`payment.captured` / `order.paid`) verifies `X-Razorpay-Signature` over the raw request body, deduplicates via `payment_webhook_events.event_id`, and activates membership reliably.
10. **Actual behavior:** Payment succeeds at Razorpay while `payment_transactions.payment_status` stays `'pending'` and the user receives no membership.
11. **Recommended solution:** Mount an `express.raw({ type: "application/json" })` route `POST /api/membership/webhook` (exempted from CSRF middleware, verified via `X-Razorpay-Signature` HMAC-SHA256 using `RAZORPAY_WEBHOOK_SECRET`) that atomically updates `payment_transactions` and activates membership idempotently.
12. **Corrected code example:**
    ```js
    // Register BEFORE express.json() and CSRF middleware in server.js / api.js:
    // Verify HMAC-SHA256 of rawBody against X-Razorpay-Signature using timingSafeEqual,
    // insert into payment_webhook_events (ignoring duplicate event_id), and call activateMembership.
    ```
13. **Detailed individual AI fix prompt:**
    > Implement a CSRF-exempt `POST /api/membership/webhook` endpoint using `express.raw` body parsing, HMAC-SHA256 verification against `RAZORPAY_WEBHOOK_SECRET` via `crypto.timingSafeEqual`, idempotent `payment_webhook_events` logging, and transactional activation of `payment_transactions` + `user_memberships`.
14. **Verification and testing steps:**
    - Send a signed mock `payment.captured` webhook payload in a unit test and verify membership activation and duplicate-event idempotency.

---

### RISK-003: Unbounded SQLite `sessions` Table Growth & Unnecessary Session Creation on `/api/csrf`
1. **Issue ID:** `RISK-003`
2. **Issue title:** Expired sessions are never pruned from SQLite, and `GET /api/csrf` persists a session row for every anonymous visitor
3. **Severity:** Medium
4. **Affected file path:** `server.js`
5. **Exact line number:** `server.js:44-86, 365-381`
6. **Evidence and problematic code:**
   - `SQLiteSessionStore` (`server.js:44-86`) only deletes an expired row if that exact `sid` is requested again (`get(sid)`).
   - `GET /api/csrf` (`server.js:372`) calls `csrfToken(req)` which sets `req.session.csrfToken`, forcing `express-session` to store a 14-day session row in SQLite for every unauthenticated visitor who triggers a `POST` (e.g., newsletter form) or fetches `/api/csrf`.
7. **Root cause:** No background cleanup interval exists for `sessions WHERE expires_at <= ?`.
8. **Steps to reproduce:**
   1. Issue repeated requests to `/api/csrf` with no session cookie.
   2. Query `SELECT COUNT(*) FROM sessions;` after 14+ days.
9. **Expected behavior:** Expired sessions are periodically purged, and anonymous CSRF uses stateless/signed or short-lived tokens without bloating `sessions`.
10. **Actual behavior:** `sessions` table accumulates abandoned anonymous session rows indefinitely.
11. **Recommended solution:** Run a periodic cleanup (`setInterval(...).unref()`) deleting `WHERE expires_at <= ?` and limit anonymous session TTL or use signed double-submit CSRF tokens for unauthenticated requests.
12. **Corrected code example:**
    ```js
    setInterval(() => {
      try { db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now()); } catch {}
    }, 60 * 60 * 1000).unref();
    ```
13. **Detailed individual AI fix prompt:**
    > Add a periodic `.unref()` cleanup timer in `server.js` for `SQLiteSessionStore` to purge rows where `expires_at <= Date.now()`, and ensure tests clean up the timer on shutdown.
14. **Verification and testing steps:**
    - Insert an expired session row, trigger cleanup, and assert row count drops to 0.

---

### RISK-004: Supabase `loadCounts`, `listTags`, and `getStats` Fetch Unbounded Row Sets into Node Memory
1. **Issue ID:** `RISK-004`
2. **Issue title:** `loadCounts`, `listTags`, and `getStats` download all matching `likes`, `comments`, and `blogs` rows instead of aggregating in Postgres
3. **Severity:** Medium
4. **Affected file path:** `Backend/services/supabase-content.js`
5. **Exact line number:** `Backend/services/supabase-content.js:70-85, 171-174, 290-297`
6. **Evidence and problematic code:**
   ```js
   const [likes, comments, viewerLikes] = await Promise.all([
     unwrap(client.from("likes").select("blog_id").in("blog_id", ids), "Article likes lookup"),
     unwrap(client.from("comments").select("blog_id").in("blog_id", ids), "Article comments lookup"),
     ...
   ```
   ```js
   async function listTags() {
     const result = await unwrap(client.from("blogs").select("tags").eq("status", "published"), "Tags lookup");
     return [...new Set((result.data || []).flatMap((row) => Array.isArray(row.tags) ? row.tags : []))].sort((a, b) => a.localeCompare(b));
   }
   ```
   ```js
   unwrap(client.from("blogs").select("author_id").eq("status", "published"), "Creator count")
   ```
   (Also note: `supabase/config.toml:8` sets `max_rows = 1000`, so once >1000 likes/comments/blogs exist, PostgREST truncates results to 1000 rows, producing wrong counts and missing tags!)
7. **Root cause:** Aggregation is performed in JavaScript over full table scans instead of Postgres SQL functions/views (`COUNT(*)`, `unnest(tags)`, `COUNT(DISTINCT author_id)`).
8. **Steps to reproduce:**
   1. Populate >1000 rows in `likes`, `comments`, or published `blogs` in Supabase.
   2. Call `GET /api/blogs` or `GET /api/stats`.
9. **Expected behavior:** Accurate counts and tag lists computed in Postgres in O(1) network payload size.
10. **Actual behavior:** High latency/memory consumption and silent truncation at PostgREST's 1,000-row cap.
11. **Recommended solution:** Add Postgres RPC functions or views for `get_blog_counts(blog_ids uuid[])`, `list_published_tags()`, and `get_platform_stats()` and call them via `client.rpc(...)`.
12. **Corrected code example:**
    ```sql
    create or replace function public.get_platform_stats()
    returns table(published bigint, creators bigint, subscribers bigint)
    language sql stable security definer set search_path = '' as $$
      select
        (select count(*) from public.blogs where status = 'published'),
        (select count(distinct author_id) from public.blogs where status = 'published'),
        (select count(*) from public.newsletter_subscribers where is_active = true);
    $$;
    ```
13. **Detailed individual AI fix prompt:**
    > Create a Supabase SQL migration defining RPC functions `get_platform_stats()`, `list_published_tags()`, and `get_blog_engagement_counts(blog_ids uuid[])` (or views), and update `Backend/services/supabase-content.js` lines 70-85, 171-174, and 290-297 to invoke them instead of downloading full tables.
14. **Verification and testing steps:**
    - Call the new RPCs against Supabase and compare counts against direct SQL queries.

---

### RISK-005: Unvalidated `req.body` HTML in Comments Relies Solely on Client `textContent` Escaping; Recovery Session Remains Active After Password Reset
1. **Issue ID:** `RISK-005`
2. **Issue title:** Raw HTML is stored in comments, and `POST /api/auth/update-password` leaves the recovery session active while instructing the user to log in
3. **Severity:** Medium
4. **Affected file path:** `Backend/routes/api.js` and `Frontend/js/auth-page.js`
5. **Exact line number:** `Backend/routes/api.js:370-386, 980-1016` and `Frontend/js/auth-page.js:78-79`
6. **Evidence and problematic code:**
   - `Backend/routes/api.js:983, 988` stores raw `text(req.body.body, ...)` without stripping HTML (verified by `Backend/tests/api.test.js:307-310`, which asserts `<img src=x onerror=alert(1)>A useful comment.` is stored verbatim). While `blog-page.js:193` currently renders it safely via `body.textContent`, any future consumer or email template using HTML interpolation would trigger stored XSS.
   - `Backend/routes/api.js:370-386` updates the user's password via `client.auth.updateUser({ password })` without rotating or destroying the recovery session, while `auth-page.js:79` displays `"Your password has been updated. You can now log in."`.
7. **Root cause:** Comments rely exclusively on frontend `textContent` discipline rather than defense-in-depth server validation; password recovery leaves the session cookie active instead of revoking it or redirecting to `dashboard.html`.
8. **Steps to reproduce:**
   1. Complete password recovery on `reset-password.html`.
   2. Observe `GET /api/auth/me` still returns the authenticated user even though the UI says `"You can now log in."`.
9. **Expected behavior:** Password reset either destroys the recovery session (requiring fresh login with the new password) or regenerates the session and redirects to `dashboard.html`.
10. **Actual behavior:** Session remains active on the old session ID after password reset.
11. **Recommended solution:** Destroy the recovery session on `POST /api/auth/update-password` (and clear `blog.sid` cookie) so the user cleanly logs in with their new password, and consider rejecting or plain-text sanitizing HTML tags in comments if plain text only is intended.
12. **Corrected code example:**
    ```js
    // In POST /api/auth/update-password after updateUser succeeds:
    await new Promise((resolve, reject) => req.session.destroy((err) => err ? reject(err) : resolve()));
    res.clearCookie("blog.sid", { httpOnly: true, sameSite: isProduction ? "none" : "lax", secure: isProduction, path: "/" });
    res.json({ success: true });
    ```
13. **Detailed individual AI fix prompt:**
    > Update `POST /api/auth/update-password` in `Backend/routes/api.js` (lines 370-386) to destroy the recovery session and clear `blog.sid` after `updateUser` succeeds so the user must authenticate cleanly with the new password.
14. **Verification and testing steps:**
    - Run password reset flow in tests and confirm `GET /api/auth/me` returns `{ user: null }` immediately after `POST /api/auth/update-password`.

---

### RISK-006: Test Suite Does Not Cover `supabase-content.js` Queries, Razorpay Flows, or Any Frontend/E2E Flows
1. **Issue ID:** `RISK-006`
2. **Issue title:** `NODE_ENV=test` disables `useSupabaseContent`, leaving 79.44% of `supabase-content.js` and 100% of `Frontend/js/` untested
3. **Severity:** Medium
4. **Affected file path:** `Backend/routes/api.js`, `Backend/tests/api.test.js`, `.github/workflows/ci.yml`
5. **Exact line number:** `Backend/routes/api.js:11` and `Backend/tests/api.test.js:10`
6. **Evidence and problematic code:**
   - `Backend/routes/api.js:11`: `const useSupabaseContent = Boolean(contentStore) && process.env.NODE_ENV !== "test";`
   - `npm run test:coverage` output: `Backend/services/supabase-content.js` has **20.56% line coverage, 3.33% function coverage**; `Backend/routes/api.js` has **58.47% line coverage**.
7. **Root cause:** `api.js` explicitly skips `contentStore` whenever `NODE_ENV === "test"`, which prevented the test suite from catching `ISSUE-001` (broken production dashboard/editor).
8. **Steps to reproduce:**
   1. Run `npm run test:coverage` and inspect `supabase-content.js` coverage.
9. **Expected behavior:** Both SQLite and `createSupabaseContent` paths (using a stubbed Supabase query builder) plus key frontend/E2E flows are tested in CI.
10. **Actual behavior:** Only SQLite paths and `validateFrontendApi` are tested.
11. **Recommended solution:** Inject `useSupabaseContent` cleanly via configuration/dependency injection instead of `process.env.NODE_ENV !== "test"`, add unit tests for `createSupabaseContent` and `api.js` in Supabase mode, and add Playwright smoke tests for auth, editor, dashboard, and `/blogs`.
12. **Corrected code example:**
    ```js
    // Backend/routes/api.js
    const useSupabaseContent = Boolean(contentStore) && dependencies.useSupabaseContent !== false;
    ```
13. **Detailed individual AI fix prompt:**
    > Refactor `useSupabaseContent` in `Backend/routes/api.js` line 11 to accept an explicit flag instead of disabling `contentStore` via `NODE_ENV !== "test"`, and add a dedicated test file `Backend/tests/supabase-content.test.js` exercising `listBlogs`, `getBlog`, `saveBlog`, `uploadImage`, `like`, and `comments` against a mock Supabase client.
14. **Verification and testing steps:**
    - Run `npm run test:coverage` and confirm `supabase-content.js` line coverage increases above 80%.

---

### RISK-007: Email Change UX & OAuth-Only Account Limitations in `profile.html`
1. **Issue ID:** `RISK-007`
2. **Issue title:** Changing email in `profile.html` always requires a password (impossible for Google OAuth users) and displays a misleading `"Profile updated."` message before email verification
3. **Severity:** Low
4. **Affected file path:** `Backend/routes/api.js` and `Frontend/js/profile-page.js`
5. **Exact line number:** `Backend/routes/api.js:429-436` and `Frontend/js/profile-page.js:66, 84, 106, 116`
6. **Evidence and problematic code:**
   - `Backend/routes/api.js:430-435`:
     ```js
     if (email !== req.user.email) {
       const password = passwordInput(req.body.currentPassword, "Current password");
       const client = supabase.createAuthClient();
       const verified = await client.auth.signInWithPassword({ email: req.user.email, password });
       if (verified.error) throw new ApiError(403, "Current password is incorrect.");
       const updated = await client.auth.updateUser({ email }, { emailRedirectTo: ... });
     ```
   - `Frontend/js/profile-page.js:66`: unconditionally displays `"Profile updated."` even when an email change only queued a confirmation email; lines 84 and 106 bypass `#avatarStatus` and `#passwordStatus` (`profile.html:61, 74`); line 116 renders the user's private email inside `#profileBio`.
7. **Root cause:** Email change assumes password-based auth and returns the unmodified email without telling the frontend that confirmation is pending.
8. **Steps to reproduce:**
   1. Sign in via Google OAuth (no password exists in Supabase Auth) and try to update email on `profile.html`.
   2. Or update email as a password user and observe UI claims `"Profile updated."` while email has not changed yet.
9. **Expected behavior:** Return a `pendingEmailChange: true` flag when `updateUser({ email })` is triggered so UI prompts the user to verify the new email, wire `#avatarStatus`/`#passwordStatus`, and avoid showing private email in `#profileBio`.
10. **Actual behavior:** OAuth users always receive `403 Current password is incorrect.`; password users see `"Profile updated."` without verification instructions.
11. **Recommended solution:** Return `{ user, emailVerificationSent: true }` from `PATCH /api/profile` when email changes, disable/hide password-gated fields for OAuth-only users (or surface an info note), and render status into `#avatarStatus`/`#passwordStatus`.
12. **Corrected code example:**
    ```js
    // Frontend/js/profile-page.js
    status.textContent = result.emailVerificationSent
      ? "Display name saved. Check your new email address to confirm the email change."
      : "Profile updated.";
    ```
13. **Detailed individual AI fix prompt:**
    > Update `PATCH /api/profile` in `Backend/routes/api.js` to return `emailVerificationSent: true` when an email change confirmation is sent, and update `Frontend/js/profile-page.js` to display that message, populate `#avatarStatus` and `#passwordStatus`, and hide `#profileEmptyCta` (`editor.html`) when viewing another author's profile (`?user=`).
14. **Verification and testing steps:**
    - Update profile name and email in `profile.html` and verify clear status feedback in `#profileStatus`, `#avatarStatus`, and `#passwordStatus`.

---

## Section 3: Optional Improvements

---

### IMP-001: Update Outdated Dependencies (Patch/Minor Security & Bugfix Releases)
1. **Issue ID:** `IMP-001`
2. **Issue title:** Seven npm packages have newer versions available (`npm outdated`)
3. **Severity:** Low
4. **Affected file path:** `package.json`, `package-lock.json`
5. **Exact line number:** `package.json:21-36`
6. **Evidence and problematic code:** `npm outdated --json` reported:
   - `@supabase/supabase-js`: `2.118.0` -> `2.120.0`
   - `express-rate-limit`: `8.7.2` -> `8.7.6`
   - `helmet`: `8.3.0` -> `8.3.1`
   - `sanitize-html`: `2.18.1` -> `2.18.2`
   - `better-sqlite3`: `12.11.1` -> `13.2.0` (major)
   - `dotenv`: `16.6.1` -> `18.0.10` (major)
   - `eslint`: `9.39.5` -> `10.16.0` (major)
7. **Root cause:** Normal dependency drift since initial lockfile creation (`npm audit` currently reports 0 known CVEs).
8. **Steps to reproduce:** Run `npm outdated --json`.
9. **Expected behavior:** Patch/minor updates (`@supabase/supabase-js`, `express-rate-limit`, `helmet`, `sanitize-html`) stay current.
10. **Actual behavior:** Older patch/minor versions are pinned in `package-lock.json`.
11. **Recommended solution:** Run `npm update` for compatible semver ranges and re-run `npm test` + `npm run build` (deferring major upgrades like `better-sqlite3@13` until Node ABI/release notes are reviewed).
12. **Corrected code example:**
    ```bash
    npm update @supabase/supabase-js express-rate-limit helmet sanitize-html
    ```
13. **Detailed individual AI fix prompt:**
    > Update compatible patch/minor dependencies (`@supabase/supabase-js`, `express-rate-limit`, `helmet`, `sanitize-html`) in `package-lock.json`, then run `npm test`, `npm run lint`, and `npm audit`.
14. **Verification and testing steps:** Run `npm audit` (0 vulnerabilities) and `npm test` (all passing).

---

### IMP-002: Clean Up `about.html`, `legal.html`, `blog.html` Progress Bar, and `home-interactions.js` Observer Lifecycle
1. **Issue ID:** `IMP-002`
2. **Issue title:** Update outdated SQLite copy in `about.html`/`legal.html`, remove dead `#progress` element in `blog.html` (or wire scroll progress), and track `MutationObserver` in `home-interactions.js`
3. **Severity:** Low
4. **Affected file path:** `Frontend/pages/about.html`, `Frontend/pages/legal.html`, `Frontend/pages/blog.html`, `Frontend/js/home-interactions.js`
5. **Exact line number:** `about.html:71, 261-265`, `legal.html:25`, `blog.html:29`, `home-interactions.js:124`
6. **Evidence and problematic code:**
   - `about.html:71` states `<h2>SQLite</h2><p>Persistent publishing</p>` and `legal.html:25` says `"Account information and articles are stored in the platform's SQLite database. Passwords are stored as bcrypt hashes."` (inaccurate in Supabase mode).
   - `blog.html:29` has `<div class="progress" id="progress"></div>` with no JS updating its width.
   - `home-interactions.js:124` instantiates `new MutationObserver(...)` without storing a reference to disconnect if needed.
7. **Root cause:** Documentation/UI remnants from pre-Supabase SQLite architecture.
8. **Steps to reproduce:** Read `about.html:71`, `legal.html:25`, and `blog.html:29`.
9. **Expected behavior:** Copy accurately reflects Supabase Auth + Postgres/SQLite storage, and reading progress bar either updates on scroll or is removed.
10. **Actual behavior:** Outdated copy and inert `#progress` element.
11. **Recommended solution:** Update `about.html`/`legal.html` wording, wire `#progress` scroll listener (with `prefers-reduced-motion` respect) or remove it, and store the observer reference in `home-interactions.js`.
12. **Corrected code example:**
    ```html
    <!-- legal.html -->
    <p>Account authentication is handled via Supabase Auth, with HTTP-only session cookies and server-side CSRF protection.</p>
    ```
13. **Detailed individual AI fix prompt:**
    > Update `Frontend/pages/about.html` (line 71, and remove unused script variables lines 261-265, 271) and `Frontend/pages/legal.html` (line 25) to accurately describe Supabase/Postgres persistence, and either implement scroll progress for `#progress` in `Frontend/js/blog-page.js` or remove `<div class="progress" id="progress">` from `Frontend/pages/blog.html`.
14. **Verification and testing steps:** Inspect rendered `about.html`, `legal.html`, and `blog.html` in browser.

---

## Section 4: Summary, Actual Test Results & Fixing Order

### Verified Findings Breakdown

| Category | Critical | High | Medium | Low | Total |
|---|---:|---:|---:|---:|---:|
| **Confirmed Bugs & Vulnerabilities** (`ISSUE-001`–`024`) | 2 | 9 | 9 | 4 | **24** |
| **Potential Risks** (`RISK-001`–`007`) | 0 | 2 | 4 | 1 | **7** |
| **Optional Improvements** (`IMP-001`–`002`) | 0 | 0 | 0 | 2 | **2** |
| **Grand Total** | **2** | **11** | **13** | **7** | **33** |

### Actual Command & Test Results (Executed 2026-12-11)

1. **`npm run lint`** (`eslint server.js Backend scripts`):
   - **Result:** Passed (exit code `0`, 0 errors, 0 warnings).
   - **Note:** `Frontend/js` is excluded from `npm run lint`. Running `npx eslint Frontend/js` directly produced **403 problems** (398 `no-undef` errors due to missing browser globals in `eslint.config.js`, and **5 `no-unused-vars` warnings**: 1 in `Frontend/js/editor-page.js:35`, 4 in `Frontend/js/court-enhancements.js`).
2. **`npm test`** (`node --test Backend/tests/*.test.js scripts/*.test.js`):
   - **Sandbox run:** 7 passed, 2 failed with `EPERM` connecting to ephemeral `127.0.0.1` ports due to sandbox network restriction.
   - **Unsandboxed run:** **9 / 9 passed** (`duration_ms 854.16`):
     - `authenticated blog workflows persist and enforce ownership` (PASS, 691ms)
     - `Google OAuth uses PKCE and creates the existing app session without duplicate profiles` (PASS, 330ms)
     - 7 tests in `scripts/build-frontend.test.js` (PASS)
3. **`npm run test:coverage`**:
   - **Result:** **9 / 9 passed** (`duration_ms 1597.85`).
   - **Overall coverage:** **65.27% lines**, **53.44% branches**, **60.95% functions**.
   - **Per-file coverage:**
     - `Backend/config/database.js`: 95.42% lines
     - `Backend/config/supabase.js`: 83.80% lines
     - `Backend/routes/api.js`: 58.47% lines
     - `Backend/services/public-pages.js`: 93.75% lines
     - `Backend/services/supabase-content.js`: **20.56% lines** (3.33% functions)
     - `scripts/build-frontend.js`: 32.98% lines
     - `server.js`: 83.28% lines
4. **`npm audit --json`**:
   - **Result:** Exit code `0` — **0 vulnerabilities** across **231** total dependencies (146 prod, 84 dev, 4 peer).
5. **`npm outdated --json`**:
   - **Result:** 7 outdated packages (`@supabase/supabase-js`, `better-sqlite3`, `dotenv`, `eslint`, `express-rate-limit`, `helmet`, `sanitize-html`).
6. **Build / `dist` Drift Check**:
   - Did not overwrite tracked `dist/` via `npm run build` to keep the working tree unmodified.
   - `git ls-files dist` confirmed **50 build files** are tracked in git, `diff -rq Frontend/{js,css,images} dist/{js,css,images}` showed 0 asset differences, while all 19 HTML files + `runtime-config.json` in `dist/` differ from `Frontend/pages/` (reflecting build-time tag injection and `https://blogging-platform-zkur.onrender.com` in `dist/runtime-config.json`).

---

### Unresolved Limitations

- **Live Production Runtime (`https://blogging-platform-zkur.onrender.com` & Vercel):** In accordance with the instruction not to run destructive tests against production, no live write/auth/payment/probe requests were made against Render, Vercel, or the live Supabase project. Therefore, live environment variable values (`.env`, Render/Vercel dashboards, Razorpay live keys, Render persistent disk attachment, and whether both Supabase migrations `20261101` & `20261102` were applied in Supabase) could not be directly verified from the local repository alone.
- **Browser / Mobile Runtime:** No headless browser E2E suite (Playwright/Cypress) exists in the repository, so visual CSS overlap/hydration behavior was audited via code inspection rather than live browser execution.

---

### Recommended Fixing Order

1. **Immediate Production Hotfixes (P0 — Fix First):**
   - `ISSUE-001`: Pass `includePrivateContent: true` and `sort: "updated"` in `GET /api/dashboard` and `GET /api/profile/blogs` (unbreaks Dashboard Publish/View/dates and stops Editor from overwriting articles with `"undefined"`).
   - `ISSUE-002`: Add `<script src="${origin}/js/api.js" defer></script>` to `renderExplore` in `Backend/services/public-pages.js` (unbreaks `/blogs` auth, stats, and newsletter).
   - `ISSUE-003` & `ISSUE-008`: Fix relative `/login.html` & `/profile.html` links on `/blog/:slug` and fix `auth-page.js` `next` redirect allowlist (for `editor.html`, UUID IDs, `/pricing.html`, `/blog/:slug`).
   - `ISSUE-005`: Add `GET /api/profile/blogs/:id` so Editor can load any article regardless of count, and add Dashboard pagination.
2. **Security, Payment & Cross-Origin Reliability (P1):**
   - `ISSUE-010`: Proxy `/api/*`, `/auth/*`, `/uploads/*` via Vercel (or align under a shared parent domain) so `blog.sid` and `draftly.csrf` become first-party cookies and work in Safari/Incognito.
   - `ISSUE-009`: Enforce binary magic-byte validation (`imageExtension`) in `supabase-content.js:uploadImage`.
   - `ISSUE-007`: Update Helmet CSP in `server.js` for Razorpay Checkout (`scriptSrc`, `frameSrc`) and Google Fonts (`styleSrc`, `fontSrc`).
   - `ISSUE-011`: Prevent `useSupabaseContent` routes from falling back to SQLite on non-UUID IDs.
   - `ISSUE-004` & `ISSUE-016`: Fix Editor `saveTimer` race condition on Publish/Clear and sanitize Preview HTML.
   - `ISSUE-006` & `RISK-002`: Update `/api/migrate/local` for Supabase mode and implement `POST /api/membership/webhook`.
3. **Data Integrity, UX & Accessibility (P2):**
   - `ISSUE-012`, `ISSUE-019`, `RISK-003`, `RISK-004`, `RISK-005`: Validate IDs/prices, return proper 403s, prune SQLite sessions, move Supabase counts/tags/stats to Postgres RPCs, and destroy session on password reset.
   - `ISSUE-013`, `ISSUE-014`, `ISSUE-015`, `ISSUE-017`, `ISSUE-018`, `ISSUE-020`, `RISK-007`: Fix `/images/2.jpg` 404, fix `pricing.html` nav + `#authArea`, align tag search, preserve SSR article DOM on `/blog/:slug`, wire `POST /api/contact`, and fix accessibility across `Features.html`, `newsletter*.html`, `short.html`.
4. **Testing, Tooling & Cleanup (P3):**
   - `RISK-006`, `RISK-001`, `ISSUE-021`, `ISSUE-022`, `ISSUE-023`, `ISSUE-024`, `IMP-001`, `IMP-002`: Add `supabase-content.js` unit tests and E2E tests, plan membership/session migration to Postgres, lint `Frontend/js`, gitignore `dist/`, fix absolute SEO meta URLs in `build-frontend.js`, deduplicate `feature.js`, and update dependencies/copy.
