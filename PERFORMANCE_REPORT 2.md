# Draftly Performance and Frontend Report

## Measurements

- Static browser spot checks at a 390px viewport found `document.documentElement.scrollWidth === innerWidth` on the home, about, editor, and pricing pages.
- Images checked into `Frontend/images/` are approximately 8–240 KB each; aggregate listed image payload is about 656 KB before browser caching/compression. Existing pages use responsive CSS and selected images use lazy loading.
- The production frontend build completed successfully.

These are static/local measurements, not production user metrics. No Lighthouse, Web Vitals, network-throttling, backend load, or Supabase query benchmark was run; therefore no performance score or production bottleneck is claimed.

## Code and Asset Review

- Public article pages are server-rendered for metadata and initial content; images include explicit dimensions in generated article cards/content.
- The existing frontend remains static HTML, CSS, and vanilla JavaScript; no framework or image-processing dependency was introduced.
- Production article/profile media already uploads to the Supabase `blog-images` bucket through the backend. Local mode writes to the filesystem.
- API results for listing pages use bounded pagination and aggregate Supabase engagement queries; no unbounded list endpoint was observed in the reviewed paths.

## Follow-up Opportunities

- Record Lighthouse/Web Vitals baselines against a preview deployment and optimize based on measured LCP/CLS/INP.
- Consider responsive AVIF/WebP variants for large editorial images if field measurements identify image transfer as the bottleneck.
- Replace the SQLite session/payment store before horizontal scaling; the current Render deployment configuration is single-instance.
- Add query/load tests before increasing article volume or changing list limits.

## Verification Boundary

The local static browser did not have a backend, so its expected API 404s are not representative of a deployed site. No paid service or production traffic was used.
