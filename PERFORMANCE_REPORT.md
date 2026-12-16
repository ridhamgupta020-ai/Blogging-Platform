# Draftly Performance and Frontend Report

> Verification update (2026-12-16): `npm run build` passed after the UI fixes. Generated Explore covers use fixed intrinsic dimensions, 16:9 presentation, lazy loading, and async decoding. Live Lighthouse, LCP, CLS, and INP measurements remain BLOCKED; no numeric target is claimed as passed.

## Verified observations

- Production frontend home page loaded in a browser at a 390px viewport. `document.documentElement.scrollWidth` equaled `innerWidth` (390px), and a main landmark was present.
- The deployed `/blogs` page loaded and rendered its public article list and search/category/tag/sort controls.
- The production frontend build completed locally.
- Existing list APIs use bounded pagination/aggregation in the reviewed paths; no full production load test was run.

## Findings

| ID | Severity | Affected files | Root cause | Solution/status |
|---|---|---|---|---|
| PERF-01 | Low | Frontend assets and public routes | No Lighthouse/Web Vitals baseline was captured in this work; real-device performance and Core Web Vitals are unknown. | Keep as a measurement gap. Capture preview-based Lighthouse and LCP/CLS/INP before making performance claims. |
| PERF-02 | Medium | `server.js`, `Backend/config/database.js`, `render.yaml` | SQLite-backed sessions and account/payment data are configured for one backend instance. | Documented the single-instance constraint; shared session/database migration is required before horizontal scaling. No scaling change made. |

## Not measured

No Lighthouse score, production network trace, CPU/memory profile, API latency benchmark, backend load test, image-transfer comparison, or before/after Core Web Vitals measurement was performed. No 90+ Lighthouse target is claimed. The 390px check verifies only the observed page width, not all routes/devices or assistive technology behavior.
