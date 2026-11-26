# Security Summary

**Reviewed Files**: 7
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Role & Ownership Access Control | `server.ts` | 1761 | Non-admin counselors could read or edit any client session report, folder, or counseling schedule without verifying ownership or folder sharing. | High | Fixed | Added `getCounselorAccessContext` and enforced ownership/shared-folder checks across schedule, folder, and counseling session report endpoints. |
| Admin-Only Record Exposure | `server.ts` | 2624 | Several sensitive BOAS and RUTH read endpoints relied only on section-level middleware, allowing non-admin counselors to fetch full applicant lists, intake forms, or archived records. | High | Fixed | Added explicit `isBoasAdmin` and `isRuthAdmin` guards on `calon-konselor`, `formulir-klien`, and `arsip` routes. |
| Audit Export Endpoint Access | `server.ts` | 1013 | `/api/security/audit-export` fell under the admin-only `/api/security` middleware, blocking authenticated non-admin exports while risking inconsistent actor checks. | Medium | Fixed | Allowed `/audit-export` past the admin middleware while enforcing strict signed-in authentication (`401` for guests) and validated export formats inside the route handler. |
| Spoofable Audit Attribution | `server.ts` | 895 | Resolving a password reset request accepted a client-supplied `resolvedBy` string for attribution instead of the verified session actor. | Medium | Fixed | Removed reliance on `req.body.resolvedBy` and derived the resolving administrator strictly from `requestingUser`. |
| Token Persistence in Browser Storage | `src/utils/authFetch.ts` | 1 | Session bearer tokens were persisted in `localStorage`, increasing exposure if any browser script ran on the origin. | Medium | Fixed | Replaced `localStorage` token storage with an in-memory module store while continuing to rely on `HttpOnly` session cookies across reloads. |
| Hardcoded Production Backup Key Fallback | `server/crypto.ts` | 7 | `BACKUP_PASSPHRASE` fell back to a literal static string in production if the environment variable was unset. | High | Fixed | Switched the production fallback to a runtime `crypto.randomBytes(32)` secret, added startup warnings, and declared required secrets in `.env.example`. |
| Dynamic Table Name Lookup | `server/db.ts` | 200 | `validFk` interpolated its `table` argument into a SQL query string without validating the table name against a fixed list. | Medium | Fixed | Added `ALLOWED_FK_TABLES` allowlist enforcement so non-allowlisted table names throw immediately. |
| Unbounded Bulk Requests & Filename Header | `server.ts` | 2656 | Bulk restore/delete endpoints accepted arbitrary array lengths and `backup/download` passed the raw stored filename into `Content-Disposition`. | Low | Fixed | Deduplicated and capped bulk ID lists to 500 string entries per request and sanitized backup download filenames via `path.basename` and character allowlisting. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Password Storage & Verification | `server/crypto.ts` | Uses per-user random 16-byte salts with memory-hard `scrypt` hashing (`scrypt:salt:hash`) and timing-safe comparisons. |
| Encrypted Database Backups | `server/crypto.ts` | Encrypts JSON backup payloads with AES-256-GCM using PBKDF2-SHA256 derived keys and authenticates integrity tags on restore. |
| Session Cookies & Signing | `server.ts` | Signs session tokens with HMAC-SHA256 (`timingSafeEqual` verification) and sets `HttpOnly`, `SameSite=Lax`, and production `Secure` cookie attributes. |
| SQL Parameterization | `server/db.ts` | Uses parameterized PostgreSQL queries (`$1`, `$2`, ...) for all user-supplied filters, identifiers, and record payloads. |
| Dependency Security Audit | `package.json` | `bun audit` flagged 17 advisories (mostly transitive dependencies in `express > body-parser`, `jspdf > dompurify`, `firebase`, and `vite` <= 8.3.2); verify `SYSTEM_SALT`, `JWT_SECRET`, and `BACKUP_PASSPHRASE` env vars in production and monitor upstream updates (`Needs Follow-Up` for runtime dependency bumps). |

## PoC Verification

### Unisolated Counselor Access to Client Session Reports & Folders
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership & Folder-Sharing Check |
| Impact | High |
| Affected File | `server.ts:1761` |
| Test Scenario | Authenticated `boas_counselor` (`KakEriska`) requests `GET /api/boas/laporan-sesi-konseling`, `GET /api/boas/folders-klien`, or attempts `GET /api/boas/formulir-klien`. |

#### How It Was Fixed
Added `getCounselorAccessContext` in `server.ts` to resolve all clients, folders, shared `allowed_counselors` entries, and authored reports belonging to the signed-in counselor, and gated admin-only collections behind `isBoasAdmin(actor)`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `KakEriska` sends `GET /api/boas/folders-klien` or `GET /api/boas/laporan-sesi-konseling` with valid session credentials. | Passed `/api/boas` role middleware (`server.ts:963`) |
| 2 | Route checks `isBoasAdmin(actor)` (`false`) and invokes `getCounselorAccessContext(actor)` (`server.ts:1761`). | Computes owned and shared folder/client IDs |
| 3 | Response filters strictly via `ctx.accessibleFolderIds` / `ctx.canAccessLaporan(r)`; `GET /api/boas/formulir-klien` returns HTTP `403`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Non-admin BOAS counselors can no longer read or modify unassigned client folders, session reports, or admin intake records.

---

### Spoofable Actor Attribution on Password Reset Resolution
#### Summary
| Field | Value |
|---|---|
| Issue Type | Trusting Client-Supplied Actor Identity |
| Impact | Medium |
| Affected File | `server.ts:895` |
| Test Scenario | Admin calls `POST /api/auth/password-reset-requests/:id/resolve` with `{"newPassword":"...", "resolvedBy":"SpoofedAdmin"}`. |

#### How It Was Fixed
Ignored `req.body.resolvedBy` completely and derived `adminName` from the authenticated `requestingUser` session object.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated admin submits resolve request with tampered `resolvedBy` field in JSON body. | Request enters `/api/auth/password-reset-requests/:id/resolve` |
| 2 | Server sets `adminName = requestingUser.name || requestingUser.username || 'Admin'` at `server.ts:895` and passes `requestingUser.id || adminName` to `db.resolvePasswordResetRequest` at `server.ts:921`. | Client-supplied `resolvedBy` discarded |
| 3 | Audit log and resolved record store the verified session admin identity. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Audit attribution for password reset approvals cannot be forged via request body parameters.

---

### Static Production Fallback Key for Encrypted Backups
#### Summary
| Field | Value |
|---|---|
| Issue Type | Predictable Production Cryptographic Fallback |
| Impact | High |
| Affected File | `server/crypto.ts:7` |
| Test Scenario | Production startup (`NODE_ENV=production`) when `BACKUP_PASSPHRASE` is omitted from environment variables. |

#### How It Was Fixed
Replaced the literal fallback string `'boas-ruth-backup-key'` in production with a runtime `crypto.randomBytes(32).toString('hex')` secret and logged a startup warning while declaring `BACKUP_PASSPHRASE=` in `.env.example`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Server boots with `NODE_ENV=production` and empty `BACKUP_PASSPHRASE`. | Module loads `server/crypto.ts` |
| 2 | Line 7 evaluates `isProd ? crypto.randomBytes(32).toString('hex') : 'boas-ruth-backup-key'`. | Generates high-entropy secret |
| 3 | Line 13 logs `[SECURITY]` configuration reminder; no predictable literal secret is active in production. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Production deployments never default to a publicly known backup passphrase.

---

### Session Token Persistence & Unvalidated Foreign Key Table Lookup
#### Summary
| Field | Value |
|---|---|
| Issue Type | Persistent Client Token Storage & Unchecked Table Identifier |
| Impact | Medium |
| Affected File | `src/utils/authFetch.ts:1` and `server/db.ts:200` |
| Test Scenario | Reading token via browser `localStorage`, or invoking `validFk(q, 'users; DROP TABLE account', '1')`. |

#### How It Was Fixed
Moved client bearer token caching from `localStorage` into an in-memory JavaScript closure (`src/utils/authFetch.ts`) paired with `HttpOnly` server cookies, and guarded `validFk` with the `ALLOWED_FK_TABLES` `Set` allowlist (`server/db.ts:200-213`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Login completes in `App.tsx`; `setAuthToken(token)` stores the bearer token in memory only (`src/utils/authFetch.ts`). | `localStorage` remains empty of auth tokens |
| 2 | Any internal call to `validFk` checks `ALLOWED_FK_TABLES.has(table)` at `server/db.ts:211`. | Rejects unknown table names before query assembly |
| 3 | Only verified allowlisted table names execute parameterized `$1` queries. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Auth tokens are absent from persistent web storage and database helper table names are strictly constrained.
