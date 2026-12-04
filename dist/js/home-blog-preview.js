"use strict";

(async function loadPublishedStoryPreviews() {
  const track = document.querySelector(".gallery-track");
  if (!track || !window.PlatformAPI) return;

  function stateMessage(message, type = "info", { retry = false, coldStart = false } = {}) {
    const state = document.createElement("p");
    state.className = `home-preview-state ${type}`;
    state.setAttribute("role", type === "error" ? "alert" : "status");
    const copy = document.createElement("span");
    copy.textContent = message;
    state.append(copy);
    if (coldStart) {
      const hint = document.createElement("span");
      hint.className = "home-preview-hint";
      hint.textContent = "The publishing service may be waking up. This can take a moment.";
      state.append(hint);
    }
    if (retry) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "home-preview-retry";
      button.textContent = "Retry";
      button.addEventListener("click", loadStories);
      state.append(button);
    }
    track.replaceChildren(state);
  }

  async function loadStories() {
    stateMessage("Loading published stories…");
    track.setAttribute("aria-busy", "true");
    try {
      const result = await window.PlatformAPI.request("blogs?limit=4&sort=newest");
      track.replaceChildren();
      if (!result.blogs.length) {
        stateMessage("No published stories yet. Be the first to share one.");
        return;
      }
      result.blogs.forEach((blog) => {
      const card = document.createElement("a");
      card.className = "gallery-card";
      card.href = blog.slug ? `/blog/${encodeURIComponent(blog.slug)}` : `blog.html?id=${encodeURIComponent(blog.id)}`;
      if (blog.cover_url || blog.coverImage) {
        const image = document.createElement("img");
        image.src = blog.cover_url || blog.coverImage;
        image.alt = `Cover image for ${blog.title}`;
        image.width = 1200;
        image.height = 675;
        image.loading = "lazy";
        image.decoding = "async";
        card.append(image);
      }
      const category = document.createElement("span");
      category.textContent = blog.category || "Story";
      const title = document.createElement("h3");
      title.textContent = blog.title;
      const excerpt = document.createElement("p");
      excerpt.textContent = blog.excerpt || blog.description || "A newly published story from the Draftly community.";
      card.append(category, title, excerpt);
      track.append(card);
      });
    } catch {
      stateMessage("Published stories couldn’t load.", "error", { retry: true, coldStart: true });
    } finally {
      track.removeAttribute("aria-busy");
    }
  }

  loadStories();
})();
