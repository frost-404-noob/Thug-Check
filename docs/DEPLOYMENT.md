# Deployment & Hardening Guide — ठग Check (Thaga Check)

## 1. Branch Protection Rules (`main`)
Configure in GitHub **Settings -> Branches -> Add branch protection rule (`main`)**:
- Require a pull request before merging (at least 1 approval).
- Dismiss stale pull request approvals when new commits are pushed.
- Require status checks to pass before merging:
  - `Typecheck, Tests & Build`
  - `Dependency Audit (High/Critical Gate)`
  - `Secret Scan (Gitleaks)`
  - `PR Dependency Review`
  - `CodeQL SAST`
  - `Container Scan (Trivy) & SBOM`
- Require conversation resolution before merging.
- Do not allow bypassing the above settings (`enforce_admins`).

## 2. Cloud Run Security Settings
- **Single-Instance Cap (`--max-instances=1`)**: Guarantees the in-memory per-IP rate limiter (`10 req/min`) and daily global budget cap (`MAX_DAILY_ANALYSES=500`) apply globally across all traffic without needing external Redis.
- **Concurrency & Resource Limits**: `--concurrency=20`, `--timeout=30s`, `--memory=512Mi`, `--cpu=1`.
- **Least-Privilege Runtime Service Account**: Grant ONLY `roles/secretmanager.secretAccessor` on the single `GEMINI_API_KEY` secret — no project-wide `Editor`, no Cloud Storage, no Firestore, no IAM admin permissions.
- **Workload Identity Federation (WIF)**: GitHub Actions authenticates using OIDC tokens (`google-github-actions/auth@v2`), eliminating long-lived service account JSON keys.

## 3. Billing Budget Alert
Set a monthly budget alert (e.g., USD $5 / $10) in **Google Cloud Console -> Billing -> Budgets & alerts** with email/PubSub notifications at 50%, 90%, and 100% thresholds.

## 4. Alternative Serverless Target (`vercel.json`)
`vercel.json` is included if you deploy to Vercel instead of Cloud Run.
**Warning:** Serverless platforms spawn multiple ephemeral instances. On Vercel, the in-memory `10 req/min/IP` rate limit and `MAX_DAILY_ANALYSES` counter operate **per-instance**, not globally. For multi-instance deployments, move rate limiting/budgeting to Upstash Redis or Cloud Armor.
