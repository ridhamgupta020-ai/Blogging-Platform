# Draftly Accessibility Report

Date: 2026-12-16

| Check | Status | Evidence |
| --- | --- | --- |
| Labels and names | PASSED (review) | Editor, profile, contact, auth, and filters use labels or accessible names. |
| Keyboard focus | PASSED (CSS) | Shared `:focus-visible` uses a 3 px outline and offset. |
| Editor toolbar | PASSED | Toggle controls expose and update `aria-pressed`. |
| Mobile menus | PASSED (code) | Buttons expose `aria-controls`/`aria-expanded`; shared JS updates state. |
| Status messages | PASSED | Editor and contact use live regions and semantic states. |
| Reduced motion | PASSED (CSS) | Reduced-motion rules disable animations, transitions, and smooth scrolling. |
| Feature icons | PASSED | Decorative SVGs are hidden from assistive technology. |
| WCAG automated scan | BLOCKED | axe-core and a browser runner are not installed. |
| Screen-reader audit | BLOCKED | Requires interactive assistive-technology testing. |

The palette uses dark ink on light brand surfaces. Live contrast computation remains required before claiming full WCAG 2.2 AA conformance.
