# Accessibility

Blogging-Platform is built so that anyone can read, write, and publish blog posts, including people who use a keyboard instead of a mouse, screen readers, screen magnifiers, voice control, or high-contrast settings. We also want people with disabilities to be able to contribute to the code and documentation.

This page explains what we're working toward, what we expect from contributors, how to report a barrier, and what you can expect from us when you do.

If you ran into something that stopped you from using the platform, we're sorry. Please [tell us about it](#reporting-accessibility-issues). You don't need any technical knowledge to report a problem.

## Priorities

Our goal is that every core task can be completed without barriers:

- Signing up, logging in, and logging out
- Reading posts and comments
- Writing, editing, and publishing a post
- Leaving a comment
- Searching and browsing by tag or category
- Editing your profile

We aim to follow the Web Content Accessibility Guidelines (WCAG) 2.2 at Level AA. **This is a goal, not a claim of conformance.** The project has not had a formal accessibility evaluation. If one is completed, we'll document the scope, date, method, and who carried it out here.

Areas we focus on:

- **Keyboard:** everything you can click, you can reach and use with a keyboard, with a visible focus indicator and a logical tab order.
- **Screen readers:** meaningful page titles, headings, labels on form fields and buttons, and alt text on images.
- **Content:** readable text sizes, enough color contrast, and no information conveyed by color alone.
- **The post editor:** writers using assistive technology can format and publish posts, and authors are prompted to add alt text to images they upload.
- **Zoom and small screens:** pages stay usable at 200% zoom and on mobile widths without horizontal scrolling.

## Contributor expectations

Any change that affects what users see or interact with should:

- Use semantic HTML (real `<button>`, `<a>`, `<label>`, heading levels in order) before reaching for ARIA.
- Work with a keyboard alone. Check that you can reach, operate, and leave every new control.
- Include text alternatives for images and icons, and labels for all form inputs.
- Keep text contrast at 4.5:1 or higher (3:1 for large text and UI components).
- Show error messages in text, linked to the field they relate to.

In your pull request, please include:

- A short note on how you checked accessibility (for example, "tabbed through the new comment form; tested with VoiceOver on Safari").
- Any known gaps you couldn't fix, so they can be tracked.

The project does not currently run automated accessibility checks in CI. Automated tools catch only some issues, so manual keyboard and screen-reader checks are still expected.

## Reporting accessibility issues

To report a barrier or ask for help, [open an issue](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/new). You do not need to add a label.

It helps if you can tell us:

- What you were trying to do
- The page or URL
- What happened, and what you expected to happen
- Your browser and operating system
- Any assistive technology you were using (for example, NVDA, JAWS, VoiceOver, TalkBack, Dragon, a screen magnifier)

Screenshots or recordings are welcome but optional. You never need to tell us about a disability to report a problem.

### Severity

Maintainers assign severity during triage. You don't need to pick one.

| Severity | What it means | Example |
|----------|---------------|---------|
| **Critical** | Blocks a core task with no workaround | The "Publish" button can't be reached by keyboard |
| **High** | A core task is very difficult or needs a workaround | Login errors aren't announced by screen readers |
| **Medium** | A task is harder than it should be but still possible | Focus order on the post editor jumps around |
| **Low** | A minor annoyance that doesn't stop the task | A decorative icon is read aloud by screen readers |

### How we respond

This project does not currently publish response-time guarantees:

- **Acknowledgement:** maintainers review reports as time allows.
- **Updates:** progress and workarounds will be posted on the issue when available.
- **Fixes:** critical and high-severity issues are prioritized ahead of new features.
- **Verification:** maintainers may ask you to confirm a fix, if you're willing.

## Ownership and maintenance

Accessibility is maintained by the Draftly maintainers, who are responsible for:

- Triaging accessibility issues and assigning severity
- Reviewing user-facing pull requests for accessibility
- Keeping this page accurate

This page is reviewed when accessibility practices or product behavior materially change. There is no fixed review schedule.

## Supported environments

We aim to support current versions of:

- **Browsers:** Chrome, Firefox, Safari, Edge
- **Devices:** desktop, laptop, and mobile
- **Input:** mouse, keyboard, touch

Assistive technology combinations we have tested:

| Assistive technology | Browser / OS | Status |
|----------------------|--------------|--------|
| VoiceOver | Safari / macOS | Not evaluated |
| NVDA | Firefox or Chrome / Windows | Not evaluated |
| TalkBack | Chrome / Android | Not evaluated |

Combinations not listed here haven't been evaluated. They may work, but we can't promise it.

## Known limitations

We haven't yet done a full review, so there may be barriers we don't know about. Known issues so far:

- The rich-text editor toolbar and contenteditable area have not been evaluated with a screen reader.
- Existing user-authored images may have missing or generic alternative text.
- No formal WCAG 2.2 AA audit has been completed.

The latest local spot check found no horizontal overflow at 390px on the home, about, editor, and pricing pages, and checked form controls had labels. This was not a keyboard, contrast, screen-reader, or formal WCAG evaluation. If you find a barrier not listed here, please [report it](#reporting-accessibility-issues).

## Feedback and improvements

Ideas for improving this page or our accessibility practices are welcome. Open an issue or a discussion with the `accessibility` label.

If something is stopping you from using the platform right now, please use the [reporting process](#reporting-accessibility-issues) above so it gets triaged.
