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

[If you add automated checks such as axe-core, Lighthouse, or eslint-plugin-jsx-a11y to CI, name them here. Automated tools catch only some issues, so manual keyboard and screen reader checks are still expected.]

## Reporting accessibility issues

To report a barrier or ask for help, [open an issue](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/new) and add the `accessibility` label, or email [your-email@example.com] if you'd rather not use GitHub.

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

This is a small project maintained by [one person / a small team], so these are targets rather than guarantees:

- **Acknowledgement:** within [5] working days.
- **Updates:** we'll post progress on the issue, and suggest a workaround if one exists.
- **Fixes:** critical and high-severity issues are prioritized ahead of new features.
- **Verification:** before closing an issue, we'll ask you to confirm the fix works for you, if you're willing.

## Ownership and maintenance

Accessibility is owned by [Ridham Gupta (@ridhamgupta020-ai)], who is responsible for:

- Triaging accessibility issues and assigning severity
- Reviewing user-facing pull requests for accessibility
- Keeping this page accurate

This page is reviewed [every 6 months] and whenever a major feature ships. If ownership changes, the new owner will be named here and in the README.

## Supported environments

We aim to support current versions of:

- **Browsers:** Chrome, Firefox, Safari, Edge
- **Devices:** desktop, laptop, and mobile
- **Input:** mouse, keyboard, touch

Assistive technology combinations we have tested:

| Assistive technology | Browser / OS | Status |
|----------------------|--------------|--------|
| [VoiceOver] | [Safari / macOS] | [Not yet tested / Partially tested / Tested] |
| [NVDA] | [Firefox or Chrome / Windows] | [Not yet tested] |
| [TalkBack] | [Chrome / Android] | [Not yet tested] |

Combinations not listed here haven't been evaluated. They may work, but we can't promise it.

## Known limitations

We haven't yet done a full review, so there may be barriers we don't know about. Known issues so far:

- [Example: Images in older posts may be missing alt text. Authors can add it by editing the post. Tracked in #__]
- [Example: The rich text editor's toolbar has not been tested with screen readers.]

So far we have checked: [e.g. keyboard navigation of the login and sign-up pages]. If you find a barrier not listed here, please [report it](#reporting-accessibility-issues).

## Feedback and improvements

Ideas for improving this page or our accessibility practices are welcome. Open an issue or a discussion with the `accessibility` label.

If something is stopping you from using the platform right now, please use the [reporting process](#reporting-accessibility-issues) above so it gets triaged.
