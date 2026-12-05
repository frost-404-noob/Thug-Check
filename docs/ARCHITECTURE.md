# System Architecture — ठग Check (Thaga Check)

**Document Status:** Gate 2 Baseline  
**Pattern:** Single-Origin Stateless Full-Stack Service

---

## 1. End-to-End Request Pipeline

```
Browser Client (React SPA, Same-Origin)
   │  1. Optional Canvas Re-encode (strips EXIF/GPS, enforces <= 4MB)
   │  2. Displays Gemini privacy notice & OTP warning
   ▼
POST /api/analyze (Content-Type: application/json, max 6 MB)
   │
   ├─► [1] HTTP & Security Middleware
   │       - Security headers (CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP)
   │       - Method check (POST only -> else 405) & Content-Type check (application/json -> else 415)
   │       - Server timeouts (headersTimeout, requestTimeout)
   │
   ├─► [2] Quota & Abuse Protection
   │       - Extract client IP via single trusted proxy hop (Cloud Run GFE)
   │       - Per-IP sliding window: max 10 requests / 60s -> else 429
   │       - Daily global budget counter: fail closed when exhausted -> 503
   │
   ├─► [3] Input Validation & Sanitization
   │       - Unicode NFKC normalization
   │       - Strip ASCII/Unicode control chars (preserve \n, \r, \t)
   │       - Enforce <= 5,000 characters; require non-empty text or image
   │       - If image present: decode base64, verify PNG/JPEG/WEBP magic bytes, enforce <= 4 MB
   │
   ├─► [4] Privacy Redaction
   │       - Replace 6+ consecutive digits (OTPs, PINs, accounts, cards) with [REDACTED_NUMBER]
   │       - Original message is never stored or logged
   │
   ├─► [5] Deterministic Rules Engine (Independent Layer)
   │       - Scan normalized text & extracted URLs (pure string parsing, NEVER fetches URLs)
   │       - Detect: Nepal brand lookalikes, homoglyphs/punycode, suspicious TLDs, URL shorteners,
   │         OTP/PIN requests, urgency/advance-fee cues, prompt-injection attempts
   │       - Compute deterministic rulesScore, tactic flags, and link autopsy findings
   │
   ├─► [6] Gemini Multimodal Analysis (Server-Side Only)
   │       - Reads process.env.GEMINI_API_KEY (Secret Manager)
   │       - Model: gemini-4-hydrogen
   │       - System prompt in systemInstruction; redacted text in <untrusted_message>
   │       - Strict responseSchema enforcing JSON structure
   │
   ├─► [7] Output Validation, Verdict Floor & Defanging
   │       - Parse & validate AI JSON against strict allowlist (drop unknown keys)
   │       - Clamp scamScore to [0, 100]; validate verdict enum
   │       - On any AI error or invalid schema -> FAIL CLOSED ("uncertain" / "Could not analyze safely")
   │       - Enforce rules floor: if rules high-risk -> minimum "Suspicious" (score >= 50)
   │       - Defang all URLs & domains (hxxp://, [.])
   │       - Validate highlight character offsets within bounds of original text
   │
   └─► [8] Response & Minimal Privacy Logging
           - Return sanitized JSON to client
           - Log ONLY { timestamp, status, latencyMs } to stdout
```

---

## 2. Privacy & Zero-Persistence Guarantees

- **Zero Server Storage:** No database, no object storage, no disk cache. Request payloads exist strictly in request-scoped V8 memory and are eligible for GC immediately after the HTTP response completes.
- **Minimal Structured Logs:** Access/audit logs emit strictly `{ "timestamp": ISO8601, "status": HTTP_CODE, "latencyMs": number }`. User IPs, message text, image hashes, and verdicts are omitted from logs.
- **Same-Origin Architecture:** Express serves both the Vite-built static frontend (`dist/`) and `/api/analyze` from the same origin, eliminating cross-origin credential or CORS surface.

---

## 3. Hosting & Serverless Alternatives

### Primary Target: Google Cloud Run
- **Port:** Listens on `process.env.PORT` (default `8080` in production, `3000` in local AI Studio dev preview).
- **Scaling & Caps:** `--max-instances=1` ensures in-memory rate limits and the daily global budget counter apply consistently across all traffic.
- **Secrets:** `GEMINI_API_KEY` injected from Google Secret Manager (`--set-secrets=GEMINI_API_KEY=GEMINI_API_KEY:latest`).

### Alternative: Vercel (`vercel.json`)
- A `vercel.json` configuration is provided for teams choosing Vercel serverless deployment.
- **Important Security Caveat:** On serverless platforms (Vercel Functions), instances scale horizontally and recycle unpredictably. In-memory rate limits (`10/min/IP`) and the in-memory daily budget cap (`MAX_DAILY_ANALYSES`) operate **per ephemeral instance**, not globally. For multi-instance production hosting, replace the in-memory store with a centralized store (e.g., Upstash Redis) and enforce Cloud/API-level billing quotas.

---

## 4. Compliance Mapping Summary

| Framework | Architectural Alignment |
|---|---|
| **OWASP Top 10** | A01 (Same-origin, POST-only), A02 (HTTPS/HSTS/Secret Manager), A03 (Text escaping + prompt isolation), A04 (Rules floor + fail-closed), A05 (Strict CSP/headers + non-root container), A06 (Minimal pinned deps + audit/SBOM), A08 (Magic bytes + schema allowlist), A09 (Privacy-safe logs), A10 (Zero outbound URL fetching) |
| **OWASP ASVS** | Level 2 alignment across Input Validation (V5), Error/Log Handling (V7), File Handling (V12), API Security (V13), Configuration (V14) |
| **OWASP LLM Top 10** | Mitigates LLM01 (Prompt Injection), LLM02 (PII/OTP Redaction), LLM05 (Fail-closed output validation), LLM06 (Zero LLM agency/tools), LLM10 (Per-IP + daily quota caps) |
