# Security Traceability Matrix — ठग Check (Thaga Check)

Every security requirement (`SR-*`) maps to its threat (`T-*`), implemented control, source file location, and automated test name.

| Req ID | Threat ID(s) | Control Summary | Code Location | Test Name(s) | Status |
|---|---|---|---|---|---|
| **SR-01** | T-05, T-11 | Server-only `process.env.GEMINI_API_KEY`; never exposed to client bundle, errors, or logs | `src/server/gemini.ts`, `src/server/app.ts` | `SR-10, SR-13, SR-14, SR-16` + bundle `grep` | Verified |
| **SR-02** | T-01, T-07 | Unicode NFKC normalization, control-char stripping, 5,000-char limit, non-empty check | `src/server/validation.ts` | `SR-02: accepts 5000 chars, rejects 5001 chars, strips control chars, normalizes NFKC` | Verified |
| **SR-03** | T-02, T-07 | Magic-byte check (PNG/JPEG/WEBP), 4 MB binary limit, client canvas EXIF strip | `src/server/validation.ts`, `src/utils/imageSanitizer.ts` | `SR-03`, `AC-04`, `AC-05`, `AC-06`, `AC-07` | Verified |
| **SR-04** | T-03 | System-role isolation, `<untrusted_message>` delimiter escaping, injection detection raises score | `src/server/gemini.ts`, `src/server/rules.ts` | `AC-01`, `AC-02` | Verified |
| **SR-05** | T-03, T-04 | Deterministic rules engine (Nepal brands, TLDs, shorteners, homoglyphs, OTP/PIN, urgency) + verdict floor | `src/server/rules.ts` | `SR-05`, `AC-01`, `AC-08`–`AC-11` | Verified |
| **SR-06** | T-04, T-10 | Strict `responseSchema` + server-side allowlist validator; drops unknown fields, clamps score, fails closed to `Could not analyze safely` | `src/server/outputValidator.ts` | `SR-06`, `AC-16` | Verified |
| **SR-07** | T-08, T-09 | Text-only React bindings (zero `innerHTML`/`dangerouslySetInnerHTML`/`eval`), URL/phone defanging, text sanitizer | `src/server/defang.ts`, `src/utils/safeRender.ts`, `src/components/*` | `SR-07`, `Frontend XSS`, `Frontend XSS (ResultsPanel)`, `SR-07: canvas text sanitizer` | Verified |
| **SR-08** | T-06 | Per-IP sliding-window rate limiter (10 req/min) using rightmost Cloud Run `X-Forwarded-For` hop | `src/server/rateLimit.ts` | `SR-08`, `AC-13` | Verified |
| **SR-09** | T-06 | Daily global budget cap failing closed with `503` | `src/server/rateLimit.ts`, `src/server/app.ts` | `SR-09`, `AC-14` | Verified |
| **SR-10** | T-07 | POST-only `/api/analyze`, `application/json` allowlist, 6 MB body cap, HTTP server timeouts | `src/server/app.ts`, `server.ts` | `SR-10, SR-13, SR-14, SR-16`, `AC-15` | Verified |
| **SR-11** | T-01, T-12 | Digit-sequence redaction (`[REDACTED_NUMBER]`) before AI call; zero persistence; minimal `{timestamp,status,latencyMs}` logs | `src/server/redact.ts`, `src/server/app.ts` | `SR-11`, `AC-12` | Verified |
| **SR-12** | T-12 | Visible Gemini privacy notice, OTP warning, explicit mic consent, opt-in sanitized history (`verdict,score,timestamp` only), Clear all data | `src/App.tsx`, `src/utils/historyStore.ts` | `SR-12: opt-in history stores ONLY verdict, scamScore, timestamp, id` | Verified |
| **SR-13** | T-08, T-09 | Strict CSP (`default-src 'self'`), HSTS, nosniff, no-referrer, Permissions-Policy, COOP, self-hosted fonts | `src/server/headers.ts`, `index.html`, `src/main.tsx` | `SR-10, SR-13, SR-14, SR-16` + live HTTP smoke test | Verified |
| **SR-14** | T-11 | Generic error JSON `{ error, code }` with zero stack traces or internal metadata | `src/server/app.ts` | `SR-10, SR-13, SR-14, SR-16` | Verified |
| **SR-15** | T-13 | GitHub Actions (lint, test, npm audit, gitleaks, CodeQL, Trivy, SBOM), Dependabot, pre-commit hook, WIF | `.github/workflows/*`, `.githooks/pre-commit`, `.github/dependabot.yml` | CI workflow definitions & `chmod +x .githooks/pre-commit` | Verified (CI runs on GitHub push) |
| **SR-16** | T-14 | Pinned multi-stage non-root Dockerfile, `/healthz`, `HEALTHCHECK`, `/.well-known/security.txt`, Cloud Run `max-instances=1` & Secret Manager | `Dockerfile`, `server.ts`, `docs/DEPLOYMENT.md` | Production `node server.ts` smoke test (`/healthz` 200, `security.txt` 200, `/.env` 404) | Verified |
