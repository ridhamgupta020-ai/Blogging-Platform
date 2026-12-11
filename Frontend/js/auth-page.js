"use strict";

(function () {
  const api = window.PlatformAPI;
  const status = document.getElementById("status");
  const signupForm = document.getElementById("signupForm");

  document.querySelectorAll("[data-google-auth]").forEach((link) => {
    link.addEventListener("click", async (event) => {
      event.preventDefault();
      window.location.assign(await api.publicUrl("/auth/google"));
    });
  });

  function showStatus(message, type, action) {
    if (status) {
      status.replaceChildren(document.createTextNode(message));
      if (action) {
        status.append(document.createTextNode(" "));
        const link = document.createElement("a");
        link.href = action.href;
        link.textContent = action.label;
        status.append(link);
      }
      status.className = `status ${type}`;
      status.setAttribute("role", "status");
      return;
    }
    api.notice(message, type);
  }

  function safeNextPath(value) {
    if (typeof value !== "string" || !value || value.startsWith("//")) return "/dashboard.html";
    try {
      const target = new URL(value, location.origin);
      if (target.origin !== location.origin) return "/dashboard.html";
      const allowed = new Set([
        "/dashboard.html", "/profile.html", "/blogs", "/blogs.html",
        "/editor.html", "/pricing.html", "/blog.html"
      ]);
      const validArticlePath = /^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(target.pathname);
      if (!allowed.has(target.pathname) && !validArticlePath) return "/dashboard.html";
      if (target.pathname === "/editor.html" && target.searchParams.has("id")) {
        const id = target.searchParams.get("id");
        if (!/^(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(id || "")) {
          return "/dashboard.html";
        }
      }
      return `${target.pathname}${target.search}`;
    } catch {
      return "/dashboard.html";
    }
  }

  document.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!form.matches("#loginForm, #signupForm, #forgotPasswordForm, #resetPasswordForm")) return;
    event.preventDefault();
    event.stopImmediatePropagation();

    if (form.id === "forgotPasswordForm") {
      const email = form.querySelector('input[type="email"]').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showStatus("Enter a valid email address.", "error");
      try {
        const result = await api.request("auth/forgot-password", { method: "POST", body: { email } });
        showStatus(result.message, "success");
      } catch (error) {
        showStatus(error.message, "error");
      }
      return;
    }

    if (form.id === "resetPasswordForm") {
      const password = form.querySelector("#newPassword").value;
      const confirmation = form.querySelector("#confirmPassword").value;
      if (password.length < 12 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
        return showStatus("Use at least 12 characters with lowercase, uppercase, and a number.", "error");
      }
      if (password !== confirmation) return showStatus("The passwords do not match.", "error");
      try {
        await api.request("auth/update-password", { method: "POST", body: { password } });
        showStatus("Your password has been updated. You can now log in.", "success", { href: "/login.html", label: "Go to login" });
      } catch (error) {
        showStatus(error.message, "error");
      }
      return;
    }

    const isSignup = form.id === "signupForm";
    const name = isSignup ? form.querySelector("#signupName").value.trim() : "";
    const email = form.querySelector('input[type="email"]').value.trim().toLowerCase();
    const password = form.querySelector('input[type="password"]').value;
    if (isSignup && !name) return showStatus("Enter your name.", "error");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showStatus("Enter a valid email address.", "error");
    if (isSignup && (password.length < 12 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password))) {
      return showStatus("Use at least 12 characters with lowercase, uppercase, and a number.", "error");
    }
    if (!isSignup && !password) return showStatus("Enter your password.", "error");

    const button = form.querySelector('button[type="submit"]');
    const originalText = button?.textContent || (isSignup ? "Create Account" : "Login");
    if (button) {
      button.disabled = true;
      button.textContent = isSignup ? "Creating account…" : "Signing in…";
    }
    showStatus(isSignup ? "Creating your account…" : "Checking your account…", "info");

    try {
      if (isSignup) {
        const result = await api.request("auth/register", { method: "POST", body: { name, email, password } });
        showStatus(result.message || "Check your email and follow the verification link to activate your account.", "success", {
          href: `/login.html?email=${encodeURIComponent(email)}`,
          label: "Continue to login after verification"
        });
        if (button) {
          button.disabled = false;
          button.textContent = originalText;
        }
        return;
      }

      await api.request("auth/login", { method: "POST", body: { email, password } });
      await api.importLegacyBrowserData();
      const remembered = document.getElementById("rememberEmail")?.checked;
      if (remembered) localStorage.setItem("rememberedEmail", email);
      else localStorage.removeItem("rememberedEmail");

      const requested = new URLSearchParams(location.search).get("next");
      location.href = safeNextPath(requested);
    } catch (error) {
      const duplicateSignup = isSignup && error.status === 409;
      showStatus(error.message, "error", duplicateSignup ? {
        href: `/login.html?email=${encodeURIComponent(email)}`,
        label: "Log in instead"
      } : undefined);
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
    }
  }, true);

  const emailInput = document.getElementById("loginEmail");
  const rememberInput = document.getElementById("rememberEmail");
  const requestedEmail = new URLSearchParams(location.search).get("email");
  const remembered = localStorage.getItem("rememberedEmail");
  if (emailInput) {
    if (requestedEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedEmail)) {
      emailInput.value = requestedEmail;
    } else if (remembered) {
      emailInput.value = remembered;
      if (rememberInput) rememberInput.checked = true;
    }
  }

  const togglePassword = document.getElementById("togglePassword");
  togglePassword?.addEventListener("click", () => {
    const input = document.getElementById("loginPassword");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    togglePassword.textContent = show ? "HIDE" : "SHOW";
    togglePassword.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });

  if (signupForm && new URLSearchParams(location.search).has("next")) {
    signupForm.querySelector("#signupName")?.focus();
  }

  const authError = new URLSearchParams(location.search).get("auth_error");
  if (authError === "expired_link") showStatus("This verification or reset link has expired. Request a fresh email and try again.", "error");
  else if (authError) showStatus("This authentication link is invalid. Request a fresh email and try again.", "error");
  else if (new URLSearchParams(location.search).get("error") === "google_failed") {
    showStatus("Google sign-in couldn't be completed. Try again or sign in with your email and password.", "error");
  }
})();
