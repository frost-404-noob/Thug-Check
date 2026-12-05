# ठग Check (Thaga Check)

AI-powered scam message, screenshot, and call detector built for Nepal (`frost-404-noob/Thug-Checker`).  
Built following a strict Shift-Left Secure SDLC with traceable security requirements (`SR-01`–`SR-16`), STRIDE threat modeling, fail-closed deterministic rules + Gemini multimodal structured JSON analysis, and zero server-side persistence of user messages.

## Features
- **3 Input Modes:** Paste SMS/WhatsApp/email (up to 5,000 chars), upload screenshot (client `<canvas>` strips EXIF metadata + server verifies PNG/JPEG/WEBP magic bytes <= 4 MB), or dictate a suspicious call (explicit microphone consent).
- **Nepal-Specific Rules Engine + Gemini Multimodal Analysis:** Detects eSewa/Khalti/IME Pay/ConnectIPS/Ncell/bank impersonation, homoglyph & Punycode lookalike domains, URL shorteners, suspicious TLDs, OTP/PIN harvesting, lottery/foreign-job advance fees, and prompt-injection attempts.
- **Fail-Closed & Privacy-First:** Redacts 6+ digit numbers (`[REDACTED_NUMBER]`) before calling Gemini, validates AI output against a strict schema (dropping unknown keys, clamping scores, never returning `"Looks Safe"` on malformed output), and stores zero message content on the server.
- **Bilingual (English / नेपाली):** Full UI and AI output toggle, "Explain to my parents" simple-Nepali mode, 3-step action plan + Nepal Police Cyber Bureau emergency guide, defanged Link Autopsy, and plain-text X-Ray highlights.

---

## Repository Structure (Security-First Layout)

```text
.
├── api/
│   ├── analyze.js                       # Vercel Serverless Function (POST /api/analyze) reusing src/server/*
│   └── healthz.js                       # Vercel Serverless Function (GET /api/healthz, rewritten from /healthz)
├── .github/
│   ├── CODEOWNERS                      # Enforces owner review on workflows, Dockerfile & server code
│   ├── PULL_REQUEST_TEMPLATE.md         # Security & SDLC checklist for PRs
│   ├── dependabot.yml                   # Automated npm & GitHub Actions dependency updates
│   ├── ISSUE_TEMPLATE/
│   │   ├── config.yml                   # Routes security bugs to private advisories
│   │   └── bug_report.yml               # Warns reporters never to paste OTPs or secrets
│   └── workflows/
│       ├── ci-secops.yml                # Lint, tests, npm audit, Gitleaks, CodeQL, Trivy, SBOM
│       └── deploy-cloudrun.yml          # Keyless Workload Identity Federation deploy to Cloud Run
├── .githooks/
│   └── pre-commit                       # Blocks API keys/private keys before commit
├── docs/                                # Shift-Left SDLC artifacts (Requirements, STRIDE, Traceability)
├── public/.well-known/
│   └── security.txt                     # RFC 9116 vulnerability contact metadata
├── src/
│   ├── components/                      # XSS-safe React components (ScamMeter, ResultsPanel, EmergencyGuide)
│   ├── data/demos.ts                    # Bilingual UI strings + 5 Nepal demo messages
│   ├── server/                          # Shared validation, redaction, defanging, rules, Gemini, output validator, rate limits
│   ├── shared/types.ts                  # Shared strict TypeScript contracts
│   └── utils/                           # Client EXIF canvas strip, safe text segmentation, opt-in history
├── tests/                               # Security, abuse-case, and frontend XSS tests
├── Dockerfile                           # Pinned multi-stage non-root Alpine image + HEALTHCHECK
├── .dockerignore                        # Excludes .git, .env*, docs, tests from container image
├── .env.example                         # Safe template (zero real secrets)
├── .gitignore                           # Ignores .env*, node_modules, dist, SARIF/SBOM outputs
├── LICENSE                              # Apache-2.0 License
├── SECURITY.md                          # Vulnerability disclosure policy
├── package.json & package-lock.json     # Deterministic npm lockfile for npm ci & audit
├── server.ts                            # Single-origin Node server with Slowloris timeouts (local dev & Cloud Run)
└── vercel.json                          # Vercel static dist/ + serverless functions, security headers & 30s maxDuration
```

---

## Local Development & Testing

```bash
# 1. Install dependencies & enable pre-commit secret hook
npm ci
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit

# 2. Configure local secrets (never commit .env)
cp .env.example .env
# Edit .env and set GEMINI_API_KEY (and optionally GEMINI_MODEL, MAX_DAILY_ANALYSES)

# 3. Run tests, typecheck, and build
npm test
npm run lint
npm run build

# 4. Start local single-origin dev server (http://localhost:3000)
npm run dev
```

---

## Vercel Serverless Deployment

Vercel serves the Vite-built `dist/` frontend as static files with security headers configured in `vercel.json`, routes `/api/analyze` to `api/analyze.js` (`maxDuration: 30`), and rewrites `/healthz` to `api/healthz.js`.

1. Import `frost-404-noob/Thug-Checker` into Vercel (Node.js 22.x).
2. In **Project Settings > Environment Variables**, configure only server-side environment variables:
   - `GEMINI_API_KEY` (required)
   - `GEMINI_MODEL` (optional, defaults to `gemini-4-hydrogen`)
   - `MAX_DAILY_ANALYSES` (optional, defaults to `500`)
3. Deploy (`vercel --prod` or push to `main`).

> **Important Serverless Security Note:** On Vercel and other serverless platforms, in-memory rate limits (`10 req/min/IP`) and daily budget caps (`MAX_DAILY_ANALYSES`) are **per ephemeral function instance**, not global across concurrent instances. For strict global caps, configure distributed storage (e.g., Upstash Redis / Vercel KV) or deploy the single-instance Cloud Run container below.

---

## Exact Copy-Paste Deploy Steps (Google Cloud Run + Secret Manager)

```bash
# Set your GCP project and region
export PROJECT_ID="YOUR_GCP_PROJECT_ID"
export REGION="asia-south1"
export SERVICE_NAME="thaga-check"

gcloud config set project "$PROJECT_ID"

# 1. Enable required APIs
gcloud services enable run.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

# 2. Create the GEMINI_API_KEY secret in Google Secret Manager
printf '%s' "YOUR_REAL_GEMINI_API_KEY" | gcloud secrets create GEMINI_API_KEY --data-file=- --replication-policy="automatic"

# 3. Create a dedicated least-privilege runtime service account
gcloud iam service-accounts create thaga-check-runner \
  --display-name="Thaga Check Cloud Run Runtime"

# Grant access ONLY to the GEMINI_API_KEY secret
gcloud secrets add-iam-policy-binding GEMINI_API_KEY \
  --member="serviceAccount:thaga-check-runner@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"

# 4. Deploy single-origin container to Cloud Run (HTTPS provided automatically)
gcloud run deploy "$SERVICE_NAME" \
  --source . \
  --region "$REGION" \
  --allow-unauthenticated \
  --max-instances=1 \
  --concurrency=20 \
  --timeout=30s \
  --memory=512Mi \
  --cpu=1 \
  --port=8080 \
  --service-account="thaga-check-runner@${PROJECT_ID}.iam.gserviceaccount.com" \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest" \
  --set-env-vars="NODE_ENV=production,MAX_DAILY_ANALYSES=500"

# 5. Print the public HTTPS URL
gcloud run services describe "$SERVICE_NAME" --region "$REGION" --format="value(status.url)"
```

## Push to GitHub (`frost-404-noob/Thug-Checker`)

```bash
git init
git branch -M main
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit
git add .
git commit -m "feat: hardened release with Vercel serverless functions (Gates 1-7)"
git remote add origin https://github.com/frost-404-noob/Thug-Checker.git
git push -u origin main
```
