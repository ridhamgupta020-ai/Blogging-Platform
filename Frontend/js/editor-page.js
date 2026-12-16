"use strict";

(async function () {
  const api = window.PlatformAPI;
  const fields = {
    title: document.getElementById("title"),
    description: document.getElementById("description"),
    category: document.getElementById("category"),
    tags: document.getElementById("tags"),
    content: document.getElementById("content"),
    coverInput: document.getElementById("coverInput"),
    coverPreview: document.getElementById("coverPreview")
  };
  if (!fields.title || !fields.content) return;

  let user;
  try {
    ({ user } = await api.request("auth/me"));
  } catch (error) {
    api.notice(error.message, "error");
    return;
  }
  if (!user) {
    location.href = `/login.html?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`;
    return;
  }

  const currentId = new URLSearchParams(location.search).get("id");
  const numericId = currentId && /^\d+$/.test(currentId);
  const uuidId = currentId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(currentId);
  let blogId = numericId ? Number(currentId) : uuidId ? currentId : null;
  let coverImage = null;
  let saveTimer;
  let savePromise = null;
  let isPublishing = false;
  let isClearing = false;
  let hasUnsavedChanges = false;
  const state = document.getElementById("saveState");
  const previewModal = document.getElementById("previewModal");
  const previewBody = document.getElementById("previewBody");

  function setSaveState(value, isError = false) {
    state.textContent = value;
    state.classList.toggle("error", isError);
  }

  function payload(status) {
    return {
      title: fields.title.value.trim(),
      description: fields.description.value.trim(),
      content: fields.content.innerHTML.trim(),
      coverImage,
      category: fields.category.value,
      tags: fields.tags.value.split(",").map((tag) => tag.trim()).filter(Boolean),
      status
    };
  }

  function wordCount() {
    return fields.content.innerText.trim().split(/\s+/).filter(Boolean).length;
  }

  function updateStats() {
    const words = wordCount();
    const headings = fields.content.querySelectorAll("h1, h2, h3").length;
    const tags = payload("draft").tags;
    document.getElementById("wordCount").textContent = `${words} words`;
    document.getElementById("readTime").textContent = `${words ? Math.max(1, Math.ceil(words / 200)) : 0} min read`;
    document.getElementById("headingCount").textContent = `${headings} headings`;
    document.getElementById("tagCount").textContent = String(tags.length);
    const score = Math.min(100,
      (fields.title.value.trim().length >= 40 ? 30 : fields.title.value.trim().length >= 24 ? 15 : 0) +
      (words >= 300 ? 30 : words >= 160 ? 15 : 0) +
      (tags.length >= 3 ? 20 : tags.length ? 10 : 0) +
      (coverImage ? 10 : 0) +
      (headings >= 2 ? 10 : 0)
    );
    document.getElementById("seoScore").textContent = `SEO ${score}%`;
    const checks = {
      checkTitle: fields.title.value.trim().length >= 40,
      checkWords: words >= 300,
      checkTags: tags.length >= 3,
      checkCover: Boolean(coverImage),
      checkHeadings: headings >= 2
    };
    Object.entries(checks).forEach(([id, pass]) => {
      const item = document.getElementById(id);
      item?.classList.toggle("pass", pass);
      const icon = item?.querySelector("i");
      if (icon) icon.className = pass ? "bi bi-check-circle-fill" : "bi bi-circle";
    });
  }

  async function save(status = "draft", redirect = false) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
    if (!fields.title.value.trim()) {
      if (status === "published") {
        api.notice("Add a title before publishing.", "error");
        fields.title.focus();
        return;
      }
      setSaveState("Add a title to save", true);
      return;
    }
    if (status === "published" && !fields.content.innerText.trim()) {
      api.notice("Add article content before publishing.", "error");
      fields.content.focus();
      return;
    }

    if (isPublishing || isClearing) return;
    if (status === "published") isPublishing = true;
    try {
      if (savePromise) await savePromise.catch(() => {});
      const submit = document.getElementById(status === "published" ? "publishBtn" : "saveDraftBtn");
      if (submit) submit.disabled = true;
      setSaveState(status === "published" ? "Publishing…" : "Saving…");
      savePromise = api.request(blogId ? `blogs/${blogId}` : "blogs", {
        method: blogId ? "PATCH" : "POST",
        body: payload(status)
      });
      const result = await savePromise;
      blogId = result.blog.id;
      document.getElementById("lastSaved").textContent = new Date(result.blog.updatedAt).toLocaleString();
      setSaveState(status === "published" ? "Published" : "Draft saved");
      hasUnsavedChanges = false;
      if (redirect) {
        location.href = status === "published"
          ? result.blog.slug ? `/blog/${encodeURIComponent(result.blog.slug)}` : `/blog.html?id=${encodeURIComponent(blogId)}`
          : "/dashboard.html";
      }
    } catch (error) {
      setSaveState(error.message, true);
      api.notice(error.message, "error");
      if (status === "published") isPublishing = false;
    } finally {
      savePromise = null;
      const submit = document.getElementById(status === "published" ? "publishBtn" : "saveDraftBtn");
      if (submit) submit.disabled = false;
    }
  }

  function scheduleSave() {
    if (isPublishing || isClearing) return;
    setSaveState("Unsaved changes");
    hasUnsavedChanges = true;
    updateStats();
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => save("draft"), 1000);
  }

  function setCover(src) {
    coverImage = src;
    const fileName = document.getElementById("coverFileName");
    const removeButton = document.getElementById("removeCoverBtn");
    if (fileName) fileName.textContent = src ? fields.coverInput.files?.[0]?.name || "Current cover image attached" : "No image selected";
    if (removeButton) removeButton.disabled = !src;
    if (!src) {
      fields.coverPreview.removeAttribute("src");
      fields.coverPreview.hidden = true;
      return;
    }
    fields.coverPreview.src = src;
    fields.coverPreview.hidden = false;
    updateStats();
  }

  async function uploadFile(file) {
    const data = new FormData();
    data.append("image", file);
    const result = await api.request("uploads/images", { method: "POST", body: data });
    return result.image;
  }

  fields.coverInput.addEventListener("change", async () => {
    const file = fields.coverInput.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      fields.coverInput.value = "";
      setSaveState("Cover images must be 5 MB or smaller", true);
      api.notice("Choose a JPG, PNG, or WebP image up to 5 MB.", "error");
      return;
    }
    const fileName = document.getElementById("coverFileName");
    if (fileName) fileName.textContent = file.name;
    try {
      setSaveState("Uploading image…");
      setCover(await uploadFile(file));
      scheduleSave();
    } catch (error) {
      fields.coverInput.value = "";
      setSaveState(error.message, true);
      api.notice(error.message, "error");
    }
  });

  document.getElementById("removeCoverBtn")?.addEventListener("click", () => {
    setCover(null);
    fields.coverInput.value = "";
    scheduleSave();
  });

  fields.coverInput.accept = "image/jpeg,image/png,image/webp";
  [fields.title, fields.description, fields.category, fields.tags, fields.content].forEach((field) => {
    field.addEventListener("input", scheduleSave);
    field.addEventListener("change", scheduleSave);
  });

  window.cmd = (command, value = null) => {
    fields.content.focus();
    document.execCommand(command, false, value);
    updateStats();
    scheduleSave();
    updateToolbarState();
  };
  window.applyTemplate = () => {
    const select = document.getElementById("templateSelect");
    const templates = {
      seo: "<h1>Article title</h1><p>Meta description</p><h2>Introduction</h2><p>Start with the reader's problem.</p><h2>Key insights</h2><p>Explain the ideas with examples.</p><h2>Conclusion</h2><p>Summarize the next step.</p>",
      blog: "<h2>Introduction</h2><p>Introduce your idea.</p><h2>Main points</h2><p>Share the details and examples.</p><h2>Conclusion</h2><p>Close with a useful takeaway.</p>",
      tutorial: "<h2>What you will learn</h2><ul><li>First step</li><li>Second step</li></ul><h2>Final result</h2><p>Describe the outcome.</p>",
      news: "<h2>What happened</h2><p>Summarize the announcement.</p><h2>Why it matters</h2><p>Explain its impact.</p>",
      case: "<h2>The challenge</h2><p>Describe the problem.</p><h2>The approach</h2><p>Explain the solution.</p><h2>The results</h2><p>Share what changed.</p>",
      review: "<h2>Overview</h2><p>Introduce the product.</p><h2>Pros and cons</h2><ul><li>Strength</li><li>Trade-off</li></ul><h2>Verdict</h2><p>Who should use it?</p>",
      markdown: "<h2>Introduction</h2><p>Start your draft here.</p>"
    };
    if (select.value && templates[select.value]) {
      fields.content.innerHTML = templates[select.value];
      select.value = "";
      scheduleSave();
    }
  };
  document.getElementById("templateSelect")?.addEventListener("change", window.applyTemplate);

  function updateToolbarState() {
    document.querySelectorAll(".toolbar [data-command][aria-pressed]").forEach((button) => {
      let active = false;
      try {
        active = button.dataset.command === "formatBlock"
          ? document.queryCommandValue("formatBlock").toLowerCase() === button.dataset.commandValue
          : document.queryCommandState(button.dataset.command);
      } catch {
        active = false;
      }
      button.setAttribute("aria-pressed", String(active));
    });
  }
  fields.content.addEventListener("keyup", updateToolbarState);
  fields.content.addEventListener("mouseup", updateToolbarState);
  window.insertLink = () => {
    const url = prompt("Enter a link URL");
    if (!url) return;
    try {
      const parsed = new URL(url);
      if (!["https:", "http:", "mailto:"].includes(parsed.protocol)) throw new Error();
      window.cmd("createLink", parsed.href);
    } catch {
      api.notice("Enter a valid http, https, or email link.", "error");
    }
  };
  window.uploadImage = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const src = await uploadFile(file);
        window.cmd("insertImage", src);
      } catch (error) {
        api.notice(error.message, "error");
      }
    });
    input.click();
  };

  document.querySelector(".toolbar")?.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.command) {
      window.cmd(button.dataset.command, button.dataset.commandValue || null);
    } else if (button.dataset.editorAction === "insert-link") {
      window.insertLink();
    } else if (button.dataset.editorAction === "upload-image") {
      window.uploadImage();
    }
  });

  document.getElementById("publishBtn").addEventListener("click", () => save("published", true));
  document.getElementById("saveDraftBtn").addEventListener("click", () => save("draft"));
  document.getElementById("clearDraftBtn").addEventListener("click", async () => {
    if (!confirm("Clear this article from the editor? Saved drafts remain in your dashboard.")) return;
    isClearing = true;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    if (savePromise) await savePromise.catch(() => {});
    fields.title.value = "";
    fields.description.value = "";
    fields.category.value = "";
    fields.tags.value = "";
    fields.content.innerHTML = "";
    setCover(null);
    fields.coverInput.value = "";
    blogId = null;
    if (currentId) history.replaceState(null, "", "/editor.html");
    setSaveState("Cleared");
    updateStats();
    isClearing = false;
    hasUnsavedChanges = false;
  });
  document.getElementById("previewBtn").addEventListener("click", () => {
    previewBody.replaceChildren();
    const title = document.createElement("h1");
    title.textContent = fields.title.value.trim() || "Untitled article";
    previewBody.append(title);
    if (coverImage) {
      const image = document.createElement("img");
      image.src = coverImage;
      image.alt = "Article cover";
      previewBody.append(image);
    }
    const content = document.createElement("div");
    content.append(sanitizePreview(fields.content.innerHTML));
    previewBody.append(content);
    previewModal.hidden = false;
  });
  document.getElementById("closePreviewBtn").addEventListener("click", () => {
    previewModal.hidden = true;
  });
  previewModal.addEventListener("click", (event) => {
    if (event.target === previewModal) previewModal.hidden = true;
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      save("draft");
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      save("published", true);
    }
    if (event.altKey && event.key.toLowerCase() === "p") {
      event.preventDefault();
      document.getElementById("previewBtn").click();
    }
    if (event.key === "Escape" && !previewModal.hidden) previewModal.hidden = true;
  });
  window.addEventListener("beforeunload", (event) => {
    if (!hasUnsavedChanges || isPublishing || isClearing) return;
    event.preventDefault();
    event.returnValue = "";
  });

  if (blogId) {
    try {
      const { blog } = await api.request(`profile/blogs/${encodeURIComponent(blogId)}`);
      fields.title.value = blog.title;
      fields.description.value = blog.description;
      fields.category.value = blog.category;
      fields.tags.value = blog.tags.join(", ");
      fields.content.innerHTML = blog.content;
      setCover(blog.coverImage);
      document.querySelector(".editor-panel h1").textContent = "Edit Blog";
      updateStats();
      setSaveState("Loaded");
    } catch (error) {
      api.notice(error.message, "error");
    }
  } else {
    updateStats();
  }

  function sanitizePreview(html) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const allowed = new Set([
      "A", "B", "BLOCKQUOTE", "BR", "CODE", "DIV", "EM", "FIGCAPTION",
      "FIGURE", "H1", "H2", "H3", "H4", "HR", "I", "IMG", "LI", "OL",
      "P", "PRE", "S", "SPAN", "STRONG", "U", "UL"
    ]);
    const blocked = new Set(["IFRAME", "OBJECT", "EMBED", "SCRIPT", "STYLE", "SVG", "MATH"]);
    for (const element of [...template.content.querySelectorAll("*")]) {
      if (blocked.has(element.tagName)) {
        element.remove();
        continue;
      }
      if (!allowed.has(element.tagName)) {
        element.replaceWith(...element.childNodes);
        continue;
      }
      for (const attribute of [...element.attributes]) {
        if (attribute.name.toLowerCase().startsWith("on")) {
          element.removeAttribute(attribute.name);
          continue;
        }
        if (["href", "src"].includes(attribute.name.toLowerCase())) {
          try {
            const target = new URL(attribute.value, location.origin);
            if (!["http:", "https:", "mailto:"].includes(target.protocol) ||
                (element.tagName === "IMG" && target.protocol === "mailto:")) {
              element.removeAttribute(attribute.name);
            }
          } catch {
            element.removeAttribute(attribute.name);
          }
        } else if (!["alt", "class", "height", "rel", "target", "title", "width"].includes(attribute.name.toLowerCase())) {
          element.removeAttribute(attribute.name);
        }
      }
    }
    return template.content;
  }
})();
