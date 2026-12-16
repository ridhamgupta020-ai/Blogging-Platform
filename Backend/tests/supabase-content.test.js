"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createSupabaseContent } = require("../services/supabase-content");

const blogId = "01234567-89ab-4cde-8f01-23456789abcd";

function createClient() {
  const calls = [];
  const blog = {
    id: blogId,
    slug: "sample-story",
    title: "Sample story",
    content: "<p>Example text.</p>",
    excerpt: "An example",
    featured_image: null,
    category_id: null,
    tags: ["writing"],
    status: "published",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    published_at: "2026-01-01T00:00:00Z",
    category: null,
    author: { id: "writer-id", full_name: "Writer", avatar_url: null }
  };

  function from(table) {
    const filters = [];
    const builder = {
      select(...args) { calls.push({ table, method: "select", args }); return this; },
      insert(...args) { calls.push({ table, method: "insert", args }); return this; },
      delete(...args) { calls.push({ table, method: "delete", args }); return this; },
      eq(...args) { filters.push(["eq", ...args]); return this; },
      neq(...args) { filters.push(["neq", ...args]); return this; },
      ilike(...args) { filters.push(["ilike", ...args]); return this; },
      or(...args) { filters.push(["or", ...args]); return this; },
      contains(...args) { filters.push(["contains", ...args]); return this; },
      in(...args) { filters.push(["in", ...args]); return this; },
      order(...args) { calls.push({ table, method: "order", args }); return this; },
      range(...args) { calls.push({ table, method: "range", args }); return this; },
      maybeSingle() {
        return Promise.resolve({
          data: table === "blogs" ? { id: blogId, status: "published" } :
            table === "categories" ? { id: "category-id" } :
              table === "likes" || table === "bookmarks" ? { blog_id: blogId } : null,
          error: null
        });
      },
      then(resolve, reject) {
        calls.push({ table, method: "filters", args: filters });
        const data = table === "blogs" ? [blog] :
          table === "categories" ? [{ name: "Writing" }] :
            table === "likes" ? [{ blog_id: blogId }] : [];
        return Promise.resolve({ data, count: data.length, error: null }).then(resolve, reject);
      }
    };
    return builder;
  }

  return {
    calls,
    from,
    rpc(name, args) {
      calls.push({ method: "rpc", name, args });
      if (name === "get_blog_engagement_counts") {
        return Promise.resolve({
          data: args.blog_ids.map((id) => ({ blog_id: id, likes: 42, comments: 17 })),
          error: null
        });
      }
      if (name === "list_published_tags") {
        return Promise.resolve({ data: [{ tag: "writing" }, { tag: "web development" }], error: null });
      }
      if (name === "get_platform_stats") {
        return Promise.resolve({ data: { published: 1200, creators: 80, subscribers: 500 }, error: null });
      }
      throw new Error(`Unexpected RPC: ${name}`);
    }
  };
}

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

test("Supabase list queries aggregate engagement and include tags in search", async () => {
  const client = createClient();
  const store = createSupabaseContent(client, ApiError, () => ".png");

  const result = await store.listBlogs({ query: "web development", viewerId: "viewer-id" });

  assert.equal(result.blogs.length, 1);
  assert.equal(result.blogs[0].like_count, 42);
  assert.equal(result.blogs[0].comment_count, 17);
  assert.deepEqual(result.tags, ["writing", "web development"]);
  assert.ok(client.calls.some((call) =>
    call.method === "rpc" && call.name === "get_blog_engagement_counts" &&
    call.args.blog_ids.length === 1
  ));
  assert.ok(client.calls.some((call) =>
    call.table === "blogs" && call.method === "filters" &&
    call.args.some((filter) => filter[0] === "or" && filter[1].includes("tags.cs."))
  ));
});

test("Supabase public aggregate RPCs return bounded platform data", async () => {
  const store = createSupabaseContent(createClient(), ApiError, () => ".png");
  assert.deepEqual(await store.listTags(), ["writing", "web development"]);
  assert.deepEqual(await store.getStats(), { published: 1200, creators: 80, subscribers: 500 });
  assert.deepEqual(await store.getEngagement(blogId, "viewer-id"), {
    likeCount: 42,
    commentCount: 17,
    liked: true,
    bookmarked: true
  });
});

test("Supabase bookmarks are private, idempotent toggles", async () => {
  const client = createClient();
  const store = createSupabaseContent(client, ApiError, () => ".png");

  assert.deepEqual(await store.bookmark(blogId, "viewer-id"), { bookmarked: false });
  assert.ok(client.calls.some((call) => call.table === "bookmarks" && call.method === "filters"));
});

test("Supabase article mapping sanitizes content returned from direct database writes", () => {
  const store = createSupabaseContent(createClient(), ApiError, () => ".png");
  const mapped = store.mapBlog({
    id: blogId,
    title: "Unsafe legacy content",
    content: '<p>Keep this.</p><script>alert(1)</script><img src="x" onerror="alert(1)">',
    excerpt: "",
    tags: [],
    status: "published",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z"
  });

  assert.match(mapped.content, /<p>Keep this\.<\/p>/);
  assert.doesNotMatch(mapped.content, /<script|alert\(1\)|onerror=/i);
});

test("Supabase image uploads use the user's storage folder and reject invalid files", async () => {
  const calls = [];
  const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const client = {
    storage: {
      from(bucket) {
        return {
          async upload(objectPath, body, options) {
            calls.push({ bucket, objectPath, body, options });
            return { error: null };
          },
          getPublicUrl(objectPath) {
            calls.push({ bucket, objectPath, method: "getPublicUrl" });
            return { data: { publicUrl: `https://storage.example/${bucket}/${objectPath}` } };
          }
        };
      }
    }
  };
  const store = createSupabaseContent(client, ApiError, (buffer) =>
    buffer.subarray(0, 8).equals(image) ? ".png" : null
  );

  const url = await store.uploadImage("writer-id", { buffer: image });
  assert.match(url, /^https:\/\/storage\.example\/blog-images\/writer-id\/[0-9a-f-]+\.png$/);
  assert.equal(calls[0].bucket, "blog-images");
  assert.equal(calls[0].body, image);
  assert.equal(calls[0].options.contentType, "image/png");
  assert.equal(calls[0].options.upsert, false);
  await assert.rejects(
    store.uploadImage("writer-id", { buffer: Buffer.from("not an image") }),
    { status: 415 }
  );
});
