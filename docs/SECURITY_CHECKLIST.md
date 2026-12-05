# Security Verification Checklist — ठग Check (Thaga Check)

Every item maps to **OWASP ASVS v4.0**, **OWASP Top 10 (2021)**, and **OWASP Top 10 for LLM Applications**, with the exact implementing file and verifying test/check.

| Control | OWASP Top 10 | OWASP ASVS | OWASP LLM Top 10 | Implementing File(s) | Verification Proof |
|---|---|---|---|---|---|
| `GEMINI_API_KEY` read strictly from server `process.env`; never in client bundle or error responses | A02, A05 | V1.14, V7.4 | LLM02 | `src/server/gemini.ts`, `src/server/app.ts` | `tests/security.test.ts` (`SR-10, SR-13, SR-14, SR-16`) + `grep` on `dist/` |
| Text input capped at `5,000` chars, NFKC normalized, control chars stripped | A03 | V5.1, V5.2 | LLM01 | `src/server/validation.ts` | `tests/security.test.ts` (`SR-02`) |
| Screenshot uploads checked by exact PNG/JPEG/WEBP magic bytes & `4 MB` decoded cap; client `<canvas>` strips EXIF | A03, A08 | V12.1, V12.2 | — | `src/server/validation.ts`, `src/utils/imageSanitizer.ts` | `tests/security.test.ts` (`SR-03`), `tests/abuse.test.ts` (`AC-04`–`AC-07`) |
| Prompt-injection defense: `systemInstruction` isolation, `<untrusted_message>` delimiter escaping, rules boost | A03, A04 | V5.1 | LLM01 | `src/server/gemini.ts`, `src/server/rules.ts` | `tests/abuse.test.ts` (`AC-01`, `AC-02`) |
| Deterministic Nepal rules engine + verdict floor (`>= Suspicious` on high risk) | A04 | V1.5 | LLM01, LLM05 | `src/server/rules.ts`, `src/server/outputValidator.ts` | `tests/security.test.ts` (`SR-05`), `tests/abuse.test.ts` (`AC-01`, `AC-08`–`AC-11`) |
| Strict AI JSON schema validation: drops unknown keys, clamps `[0,100]`, fails closed (`Could not analyze safely`), never `Looks Safe` on error | A08 | V5.1, V7.4 | LLM05 | `src/server/outputValidator.ts` | `tests/security.test.ts` (`SR-06`), `tests/abuse.test.ts` (`AC-16`) |
| XSS prevention: React text nodes only (zero `innerHTML`/`dangerouslySetInnerHTML`/`eval`), text sanitizer | A03 | V5.3 | LLM05 | `src/utils/safeRender.ts`, `src/components/ResultsPanel.tsx` | `tests/frontend.test.ts` (`Frontend XSS`, `Frontend XSS (ResultsPanel)`, `SR-07`) |
| URL & domain defanging (`hxxp://`, `[.]`), pure string Link Autopsy, zero outbound fetches (no SSRF) | A10 | V5.3, V12.6 | LLM06 | `src/server/defang.ts`, `src/server/rules.ts` | `tests/security.test.ts` (`SR-07`), `tests/abuse.test.ts` (`AC-03`, `AC-08`) |
| Per-IP rate limiting (`10/min`) using rightmost trusted Cloud Run `X-Forwarded-For` hop | A04, A05 | V13.1 | LLM10 | `src/server/rateLimit.ts`, `src/server/app.ts` | `tests/security.test.ts` (`SR-08`), `tests/abuse.test.ts` (`AC-13`) |
| Fail-closed daily global budget cap (`MAX_DAILY_ANALYSES`) returning `503` | A04 | V13.1 | LLM10 | `src/server/rateLimit.ts`, `src/server/app.ts` | `tests/security.test.ts` (`SR-09`), `tests/abuse.test.ts` (`AC-14`) |
| POST-only `/api/analyze`, `application/json` allowlist, `6 MB` body cap, HTTP `headersTimeout`/`requestTimeout` | A01, A05 | V13.2, V14.4 | LLM10 | `src/server/app.ts`, `server.ts` | `tests/security.test.ts` (`SR-10`), `tests/abuse.test.ts` (`AC-15`) |
| Digit redaction (`6+` digits -> `[REDACTED_NUMBER]`), zero server storage, minimal `{timestamp,status,latencyMs}` logs | A09 | V7.1, V7.2 | LLM02 | `src/server/redact.ts`, `src/server/app.ts` | `tests/security.test.ts` (`SR-11`), `tests/abuse.test.ts` (`AC-12`) |
| Opt-in client history (`verdict`, `scamScore`, `timestamp` only), Clear all data, explicit mic consent, OTP warning | A01 | V8.2, V8.3 | LLM02 | `src/utils/historyStore.ts`, `src/App.tsx` | `tests/frontend.test.ts` (`SR-12`) |
| Strict security headers (self-only CSP, `frame-ancestors 'none'`, HSTS, `nosniff`, `no-referrer`, `Permissions-Policy`, COOP), self-hosted fonts | A05 | V14.4, V10.3 | — | `src/server/headers.ts`, `src/main.tsx`, `index.html` | `tests/security.test.ts` (`SR-13`), production HTTP header smoke check |
| Generic errors without stack traces | A05, A09 | V7.4 | — | `src/server/app.ts` | `tests/security.test.ts` (`SR-14`) |
| Container & CI/CD hardening (non-root `Dockerfile`, `HEALTHCHECK`, `/healthz`, CodeQL, Trivy, Gitleaks, SBOM, WIF) | A05, A06 | V14.1, V14.2 | LLM03 | `Dockerfile`, `.github/workflows/*`, `.githooks/pre-commit`, `public/.well-known/security.txt` | Production `/healthz` & `security.txt` smoke check + CI definitions |
