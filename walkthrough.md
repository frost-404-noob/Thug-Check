# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 2

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Security Metadata Routing | `server.ts` | 26 | `express.static` ignores dot-prefixed folders by default, causing `/.well-known/security.txt` to fall through to the SPA HTML page. | Low | Fixed | Added an explicit `GET /.well-known/security.txt` route serving `dist/.well-known/security.txt` with `text/plain` while keeping `dotfiles: 'deny'` on static files. |
| Dotfile Probe Hardening | `server.ts` | 39 | Requests for dot-prefixed paths such as `/.env` fell through to the SPA fallback returning `200` HTML. | Low | Fixed | Added an explicit dot-segment check in the fallback route to return `404` for dotfile paths. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `src/server/gemini.ts` | `GEMINI_API_KEY` is read exclusively from server `process.env` and never bundled into client assets, logged, or returned in API errors. |
| Input & Image Validation | `src/server/validation.ts`, `src/utils/imageSanitizer.ts` | Enforces Unicode NFKC normalization, control-character stripping, 5,000-character limit, PNG/JPEG/WEBP magic-byte verification, 4 MB decoded binary cap, and client `<canvas>` EXIF removal. |
| Prompt Injection & Output Integrity | `src/server/rules.ts`, `src/server/outputValidator.ts` | Isolates system instructions, wraps untrusted input in escaped `<untrusted_message>` tags, enforces a deterministic Nepal scam rules floor, drops unknown JSON keys, clamps scores, and fails closed to `Could not analyze safely`. |
| Safe Rendering & Link Defanging | `src/server/defang.ts`, `src/utils/safeRender.ts`, `src/components/ResultsPanel.tsx` | Renders strictly via React text nodes (no `innerHTML`/`dangerouslySetInnerHTML`/`eval`), draws share cards via Canvas `fillText`, and defangs all URLs (`hxxp://`, `[.]`) as non-clickable text. |
| Rate Limiting, Budget & Headers | `src/server/rateLimit.ts`, `src/server/headers.ts`, `src/server/app.ts` | Enforces 10 req/min/IP via rightmost Cloud Run `X-Forwarded-For` hop, fail-closed daily budget cap, POST-only + `application/json` allowlist, 6 MB body cap, slowloris timeouts, and strict self-only CSP headers. |

## PoC Verification

### Dotfile Probe & Well-Known Security Metadata
#### Summary
| Field | Value |
|---|---|
| Issue Type | Static Route Fallback Returning HTML for `/.well-known/security.txt` & `/.env` |
| Impact | Low |
| Affected File | `server.ts:24-42` |
| Test Scenario | `GET /.well-known/security.txt` and `GET /.env` against the production server |

#### How It Was Fixed
Added a dedicated `GET /.well-known/security.txt` handler before `express.static` (`dotfiles: 'deny'`), and updated the SPA catch-all handler to return `404` when any path segment starts with `.`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /.well-known/security.txt` arrives at `server.ts:27` | Served explicitly as `text/plain` `200` from `dist/.well-known/security.txt` |
| 2 | `GET /.env` arrives at `express.static` (`dotfiles: 'deny'`) and falls through to `server.ts:39` | Path segment `.env` starts with `.` and returns `404` |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - `/.well-known/security.txt` resolves cleanly while dotfile probes return `404`.
