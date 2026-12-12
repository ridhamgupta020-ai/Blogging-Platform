"use strict";

(function () {
  const apiConfigPromise = fetch("/runtime-config.json", { cache: "no-store" })
    .then((response) => response.ok ? response.json() : {})
    .then((config) => ({
      apiBaseUrl: typeof config.apiBaseUrl === "string" ? config.apiBaseUrl.replace(/\/$/, "") : "",
      apiProxy: config.apiProxy === true
    }))
    .catch(() => ({ apiBaseUrl: "", apiProxy: false }));
  const apiBasePromise = apiConfigPromise.then(({ apiBaseUrl, apiProxy }) => apiProxy ? "" : apiBaseUrl);
  let csrfPromise;

  function csrfToken() {
    if (!csrfPromise) {
      csrfPromise = apiBasePromise
        .then((apiBase) => fetch(`${apiBase}/api/csrf`, { credentials: "include", cache: "no-store" }))
        .then((response) => response.ok ? response.json() : {})
        .then((payload) => typeof payload.csrfToken === "string" ? payload.csrfToken : "")
        .catch(() => "");
    }
    return csrfPromise;
  }

  function absolutizeUploads(value, base) {
    if (Array.isArray(value)) return value.map((item) => absolutizeUploads(item, base));
    if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) value[key] = absolutizeUploads(item, base);
      return value;
    }
    if (typeof value !== "string" || !base) return value;
    if (value.startsWith("/uploads/")) return `${base}${value}`;
    return value.replace(/(src=["'])\/uploads\//gi, `$1${base}/uploads/`);
  }

  try {
    localStorage.removeItem("loggedIn");
    const legacyUser = JSON.parse(localStorage.getItem("user") || "null");
    if (legacyUser?.password) localStorage.removeItem("user");
  } catch {
  }

  async function request(url, options = {}) {
    const rawPath = String(url || "").trim();
    const isUpload = /^\/?uploads\//.test(rawPath);
    const endpoint = rawPath
      .replace(/^\/+/, "")
      .replace(/^(?:api\/)+/i, "")
      .replace(/^api$/i, "");
    const path = isUpload ? `/${rawPath.replace(/^\/+/, "")}` : `/api/${endpoint}`;
    async function send(retryCsrf = false) {
      const apiBase = await apiBasePromise;
      const headers = new Headers(options.headers || {});
      let body = options.body;
      if (body && !(body instanceof FormData) && typeof body !== "string") {
        headers.set("Content-Type", "application/json");
        body = JSON.stringify(body);
      }
      if (["POST", "PUT", "PATCH", "DELETE"].includes(String(options.method || "GET").toUpperCase())) {
        if (retryCsrf) csrfPromise = undefined;
        const token = await csrfToken();
        if (token) headers.set("X-CSRF-Token", token);
      }
      const response = await fetch(apiBase ? `${apiBase}${path}` : path, {
        ...options,
        body,
        headers,
        credentials: "include",
        cache: "no-store"
      });
      if (response.status === 204) return null;
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 403 && payload.error === "Invalid or missing CSRF token." && !retryCsrf) {
          return send(true);
        }
        const error = new Error(payload.error || `Request failed (${response.status}).`);
        error.status = response.status;
        throw error;
      }
      return absolutizeUploads(payload, apiBase);
    }
    return send();
  }

  function publicUrl(path) {
    return apiBasePromise.then((apiBase) => `${apiBase}${path.startsWith("/") ? path : `/${path}`}`);
  }

  function notice(message, type = "info", target) {
    let output = target;
    if (!output) {
      output = document.querySelector("[data-app-notice]");
      if (!output) {
        output = document.createElement("p");
        output.dataset.appNotice = "true";
        output.className = "app-notice";
        output.setAttribute("role", "status");
        output.setAttribute("aria-live", "polite");
        const main = document.querySelector("main") || document.body;
        main.prepend(output);
      }
    }
    output.textContent = message;
    output.className = `app-notice ${type}`;
    output.hidden = false;
  }

  async function importLegacyBrowserData() {
    let blogs;
    let draft;
    try {
      blogs = JSON.parse(localStorage.getItem("blogs") || "[]");
      draft = JSON.parse(localStorage.getItem("draftBlog") || "null");
    } catch {
      throw new Error("Your saved browser articles could not be read. They remain stored in this browser.");
    }
    if (!Array.isArray(blogs)) blogs = [];
    if (!blogs.length && !draft) return null;
    if (!confirm("Existing browser-only articles or drafts were found. Import them into this account now?")) return null;

    const result = await request("migrate/local", { method: "POST", body: { blogs, draft } });
    const skipped = new Set(Array.isArray(result.skippedSourceIds) ? result.skippedSourceIds : []);
    const remainingBlogs = blogs.filter((blog, index) => skipped.has(String(blog?.id || `post-${index}`)));
    if (remainingBlogs.length) localStorage.setItem("blogs", JSON.stringify(remainingBlogs));
    else localStorage.removeItem("blogs");
    if (!skipped.has("draftBlog")) {
      localStorage.removeItem("draftBlog");
      localStorage.removeItem("editId");
    }
    if (result.imported) {
      notice(`${result.imported} article${result.imported === 1 ? "" : "s"} imported into your account.`, "success");
    }
    if (skipped.size) {
      notice("Some browser articles could not be imported and remain saved here. Add content to published drafts and retry.", "error");
    }
    return result;
  }

  function redirectToLogin() {
    const next = `${location.pathname}${location.search}`;
    location.href = `/login.html?next=${encodeURIComponent(next)}`;
  }

  window.PlatformAPI = {
    request,
    publicUrl,
    notice,
    importLegacyBrowserData,
    redirectToLogin
  };
})();
