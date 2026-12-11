"use strict";

(async function () {
  const api = window.PlatformAPI;
  const query = new URLSearchParams(location.search);
  const publicId = query.get("user");
  const profileEditor = document.getElementById("profileEditor");
  const list = document.getElementById("profileArticles");

  function renderArticles(blogs) {
    list.replaceChildren();
    if (!blogs.length) {
      const empty = document.createElement("p");
      empty.textContent = "No published articles yet.";
      list.append(empty);
      return;
    }
    blogs.forEach((blog) => {
      const link = document.createElement("a");
      link.className = "blog-card";
      link.href = blog.slug ? `/blog/${encodeURIComponent(blog.slug)}` : `blog.html?id=${encodeURIComponent(blog.id)}`;
      const title = document.createElement("h3");
      title.textContent = blog.title;
      const description = document.createElement("p");
      description.textContent = blog.excerpt || blog.description || "A published story from this writer.";
      link.append(title, description);
      list.append(link);
    });
  }

  try {
    let user;
    let articles;
    if (publicId) {
      const [profile, posts] = await Promise.all([
        api.request(`users/${encodeURIComponent(publicId)}`),
        api.request(`users/${encodeURIComponent(publicId)}/blogs`)
      ]);
      user = profile.user;
      articles = posts.blogs;
      document.getElementById("profileArticlesHeading").textContent = `${user.name}'s published articles`;
    } else {
      const profile = await api.request("profile");
      user = profile.user;
      const posts = await api.request("profile/blogs?status=published");
      articles = posts.blogs;
      profileEditor.hidden = false;
      document.getElementById("profileNameInput").value = user.name;
      document.getElementById("profileEmailInput").value = user.email;

      document.getElementById("profileForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const status = document.getElementById("profileStatus");
        try {
          const result = await api.request("profile", {
            method: "PATCH",
            body: {
              name: document.getElementById("profileNameInput").value.trim(),
              email: document.getElementById("profileEmailInput").value.trim(),
              currentPassword: document.getElementById("currentPasswordForEmail").value
            }
          });
          user = result.user;
          document.getElementById("profileName").textContent = user.name;
          document.getElementById("profileBio").textContent = "Published writer";
          status.textContent = result.emailVerificationSent
            ? "Display name saved. Check your new email address to confirm the email change."
            : "Profile updated.";
          status.className = "status success";
        } catch (error) {
          status.textContent = error.message;
          status.className = "status error";
        }
      });

      document.getElementById("avatarForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const button = event.currentTarget.querySelector("button");
        const status = document.getElementById("avatarStatus");
        button.disabled = true;
        try {
          const result = await api.request("profile/avatar", { method: "POST", body: formData });
          const avatar = document.getElementById("profileAvatar");
          avatar.src = result.avatar;
          avatar.hidden = false;
          status.textContent = "Profile photo updated.";
          status.className = "status success";
        } catch (error) {
          status.textContent = error.message;
          status.className = "status error";
        } finally {
          button.disabled = false;
        }
      });

      document.getElementById("passwordForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector("button");
        const status = document.getElementById("passwordStatus");
        button.disabled = true;
        try {
          await api.request("profile/password", {
            method: "PATCH",
            body: {
              currentPassword: form.querySelector('[name="currentPassword"]').value,
              newPassword: form.querySelector('[name="newPassword"]').value
            }
          });
          form.reset();
          status.textContent = "Password changed successfully.";
          status.className = "status success";
        } catch (error) {
          status.textContent = error.message;
          status.className = "status error";
        } finally {
          button.disabled = false;
        }
      });
    }

    document.getElementById("profileName").textContent = user.name;
    document.getElementById("profileBio").textContent = "Published writer";
    if (user.avatar) {
      const avatar = document.getElementById("profileAvatar");
      avatar.src = user.avatar;
      avatar.hidden = false;
    }
    renderArticles(articles);
  } catch (error) {
    if (!publicId && error.status === 401) {
      location.href = "login.html?next=profile.html";
      return;
    }
    api.notice(error.message, "error");
  }
})();
