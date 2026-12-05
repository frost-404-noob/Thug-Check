## Summary
<!-- Describe what this PR changes and why. -->

## Security & SDLC Checklist
- [ ] No API keys, tokens, `.env` files, or credentials are committed.
- [ ] No user-supplied strings are rendered with `dangerouslySetInnerHTML`, `innerHTML`, or `eval`.
- [ ] External links remain defanged (`hxxp://`, `[.]`) and non-clickable in the UI.
- [ ] Server-side validation, fail-closed defaults, and rate/budget limits remain intact.
- [ ] `npm test`, `npm run lint`, and `npm run build` pass locally.
- [ ] `/docs/TRACEABILITY.md` updated if security controls changed.
