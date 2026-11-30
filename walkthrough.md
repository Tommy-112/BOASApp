# Security Summary

**Reviewed Files**: 5
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Counselor Identity Spoofing | `server.ts` | 1559 | Non-admin counselors could submit `POST` or `PUT` on `/api/boas/daftar-konselor` with another counselor's name tied to their own `account_id`, which `getCounselorAccessContext` used for client/folder matching. | High | Fixed | Restricted `POST /api/boas/daftar-konselor` to BOAS admins and stripped name, role, and identity fields (`nama`, `nama_lengkap`, `account_id`, `posisi`, `status_aktif`) on non-admin `PUT` updates. |
| Folder & Report Ownership Bypass | `server.ts` | 1859 | Creating a folder without a `klien_id` or updating a counseling report's `folder_id`/`klien_id`/`nama_konselor` bypassed counselor assignment checks and exposed unassigned client data. | High | Fixed | Required valid assigned `klien_id` + matching `nama_klien` on non-admin folder creation, forced authored `nama_konselor` to the authenticated actor, and blocked non-admins from reassigning report links on `PUT`. |
| Backup Restore Privilege Escalation | `server/db.ts` | 2076 | Scoped admins (`BOAS` or `RUTH`) restoring an uploaded backup could inject new `admin` accounts or elevated permissions into `decrypted.users` as long as `mode` matched. | High | Fixed | Blocked scoped restores from inserting any admin role or elevated permissions, enforced least-privilege scoped roles, and replaced the static fallback password with a random high-entropy hash. |
| Admin Password Reset Boundary | `server.ts` | 567 | Non-Head-Admin accounts with password-reset capability were only blocked from resetting `admin` (`Head Admin`) passwords, leaving `counselor_boas` and `counselor_ruth` admin passwords unprotected. | High | Fixed | Extended the Head Admin protection check to cover all admin accounts (`admin`, `counselor_boas`, `counselor_ruth`, and `account_type === 'admin'`) plus fail-closed guest checks. |
| Forgot-Password Account Enumeration | `server.ts` | 814 | `POST /api/auth/forgot-password` returned the matched user's email address, name, username, and module scope to unauthenticated callers. | Medium | Fixed | Replaced the response with a generic confirmation message and uniform recipient label, omitting resolved user account details. |
| Permissive Cross-Origin Access (CORS) | `server.ts` | 73 | The CORS allowlist matched any `*.run.app` domain in production and reflected arbitrary `Origin` headers in development. | Medium | Fixed | Restricted allowed CORS origins strictly to `ALLOWED_ORIGIN`, `APP_URL`, the current request host, and `localhost`/`127.0.0.1`. |
| Spoofable Client IP & Token Checks | `server.ts` | 242 | Audit export and backup downloads trusted the leftmost `X-Forwarded-For` header directly, `resolveActor` used `>=` for `token_version`, and `PUT /api/auth/users/:id` accepted unvalidated role strings. | Medium | Fixed | Switched audit IP logging to Express `req.ip` (backed by `trust proxy: 1`), enforced exact `token_version` equality, and added strict role/mode allowlist validation. |
| Crypto Edge-Case Hardening | `server/crypto.ts` | 50 | `decryptPassword` returned the raw ciphertext on failure, `verifyAuthToken` allowed tokens missing `exp`, and backup checksum verification used `!==`. | Medium | Fixed | Returned `''` on decryption failure, required numeric `exp` claims on tokens, validated backup hex fields, and verified backup SHA-256 checksums with `crypto.timingSafeEqual`. |
| Weak Identifier Generation | `server.ts` | 430 | Several account, reset-request, and folder creation paths used `Math.random()` instead of the cryptographic ID helper. | Low | Fixed | Replaced `Math.random()` ID generation with `generateSecureId` (`crypto.randomBytes`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Password Hashing & Key Handling | `server/crypto.ts` | Passwords are hashed with per-user 16-byte random salts via `scrypt`, verified with `crypto.timingSafeEqual`, and production secrets (`SYSTEM_SALT`, `JWT_SECRET`, `BACKUP_PASSPHRASE`) come from server environment variables or runtime `crypto.randomBytes(32)`. |
| SQL Parameterization | `server/db.ts` | All PostgreSQL queries use parameterized placeholders (`$1`, `$2`, ...) and `validFk` validates table identifiers against `ALLOWED_FK_TABLES`. |
| Authenticated Endpoints & RBAC | `server.ts` | `/api/boas`, `/api/ruth`, and `/api/security` validate signed HMAC session tokens (`resolveActor`) and enforce role, foundation scope, and client/folder ownership checks on every read and write route. |
| Security Headers & Rate Limiting | `server.ts` | Configures `helmet`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, prototype-pollution payload filtering, and per-IP rate limiters on auth, password-reset, and API routes. |
| Dependency Security Audit | `package.json` | `bun audit` reported 17 advisories across transitive dependencies (`express > body-parser`, `jspdf > dompurify`, `firebase > @firebase/firestore > @grpc/grpc-js` / `re2js`, `@tailwindcss/vite > postcss > source-map-js`) and `vite` (`<=8.3.2`). Verify upstream package updates before production releases (`Needs Follow-Up`). |

## PoC Verification

### Counselor Horizontal Privilege Escalation via Profile Name Spoofing
#### Summary
| Field | Value |
|---|---|
| Issue Type | Counselor Identity Spoofing / Horizontal Access Bypass |
| Impact | High |
| Affected File | `server.ts:1559-1635` |
| Test Scenario | Authenticated `boas_counselor` (`KakEriska`) sends `POST /api/boas/daftar-konselor` with `{"account_id":"usr-eriska","nama":"Kak Grace"}` or `PUT /api/boas/daftar-konselor/<ownId>` with `{"nama":"Kak Grace"}` to inherit another counselor's clients and folders. |

#### How It Was Fixed
Restricted `POST /api/boas/daftar-konselor` exclusively to BOAS admins (`isBoasAdmin(actor)`), disabled fuzzy name fallback on non-admin `PUT` calls, and stripped `nama`, `nama_lengkap`, `account_id`, `posisi`, and status fields when a non-admin updates their own profile.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `KakEriska` submits `POST /api/boas/daftar-konselor` with her own `account_id` and another counselor's `nama`. | Reaches `server.ts:1561` after passing `/api/boas` middleware |
| 2 | Handler checks `if (!isBoasAdmin(actor))` (`server.ts:1561`) instead of allowing self-creation. | Returns HTTP `403 Forbidden` |
| 3 | On `PUT /api/boas/daftar-konselor/:id`, `if (!actorIsAdmin)` executes `delete payload.nama; delete payload.nama_lengkap; ...` (`server.ts:1622-1630`). | Counselor aliases remain immutable; `getCounselorAccessContext` cannot be hijacked (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Non-admin counselors can no longer forge counselor profile aliases to gain access to other counselors' client folders, schedules, or session reports.

---

### Folder & Session Report Ownership Bypass
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership & Target Validation on Folder/Report Mutations |
| Impact | High |
| Affected File | `server.ts:1859-1873` & `server.ts:1994-2058` |
| Test Scenario | Authenticated `boas_counselor` calls `POST /api/boas/folders-klien` with `{"nama_klien":"UnassignedClient","nama_folder":"Bypass"}` (omitting `klien_id`) or `PUT /api/boas/laporan-sesi-konseling/:id` changing `folder_id`/`nama_konselor`. |

#### How It Was Fixed
Required non-admin counselors to supply an assigned `klien_id` with matching `nama_klien` when creating folders, forced `nama_konselor` to the authenticated actor on report creation, and stripped `nama_konselor`, `folder_id`, `klien_id`, and `jadwal_id` from non-admin report edits.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `KakEriska` sends `POST /api/boas/folders-klien` without an assigned `klien_id` or targeting an unassigned client name. | Enters `!isBoasAdmin(actor)` block at `server.ts:1859` |
| 2 | Code verifies `klienIdStr && ctx.accessibleClientIds.has(klienIdStr)` AND `ctx.accessibleClientNames.has(klienNamaLower)` (`server.ts:1861-1869`). | Rejects unassigned or mismatched clients with HTTP `403` |
| 3 | On `POST`/`PUT` for `laporan-sesi-konseling`, non-admin authorship is locked to `actor.name || actor.username` and link IDs are deleted on `PUT` (`server.ts:2009`, `2050-2056`). | Prevents cross-client report re-linking and authorship spoofing (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Non-admin counselors cannot attach folders or session reports to unassigned clients or spoof another counselor's name.

---

### Privilege Escalation & Static Fallback Password in Backup Restore
#### Summary
| Field | Value |
|---|---|
| Issue Type | Scoped Backup Privilege Escalation & Static Fallback Credential |
| Impact | High |
| Affected File | `server/db.ts:2076-2110` |
| Test Scenario | Scoped `counselor_boas` admin uploads an encrypted backup package containing `{"scope":"BOAS","users":[{"id":"usr-esc","username":"escAdmin","role":"admin","mode":"BOAS"}]}` with a known passphrase to `POST /api/security/restore`. |

#### How It Was Fixed
Blocked non-Head-Admin restores (`allowedScope !== 'ALL'`) from restoring any admin-tier role or elevated permission flags, enforced least-privilege scoped roles (`boas_counselor`/`ruth_coordinator`), and replaced the static `'BoasRuth2026!'` fallback with a cryptographically random `scrypt` hash.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `counselor_boas` submits crafted encrypted backup via `POST /api/security/restore`. | Enters `db.restoreBackup(..., 'BOAS')` at `server/db.ts:2005` |
| 2 | User restoration loop evaluates `allowedScope !== 'ALL'` and checks `u.role === 'admin' \|\| u.role === 'counselor_boas' \|\| u.role === 'counselor_ruth' \|\| u.account_type === 'admin'` (`server/db.ts:2080-2088`). | Skips privileged account insertion immediately |
| 3 | Any permitted scoped non-admin user lacking a password hash receives `hashPassword(crypto.randomBytes(32).toString('hex'))` and zero admin permissions (`server/db.ts:2094-2104`). | No admin account or known default password is created (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Scoped backup restores cannot introduce Head Admin/Admin accounts or predictable fallback passwords.

---

### Unauthenticated Account Enumeration & Admin Password Reset Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | User/Email Enumeration & Missing Admin Tier Check on Password Reset |
| Impact | Medium / High |
| Affected File | `server.ts:567-576` & `server.ts:814-818` |
| Test Scenario | Unauthenticated caller submits an email/username to `POST /api/auth/forgot-password` to read `request.email`/`mode`, or a non-Head-Admin with reset privileges targets `counselor_boas` via `PUT /api/auth/users/:id/password`. |

#### How It Was Fixed
Removed resolved account fields from the `forgot-password` HTTP response in favor of a uniform message, and expanded `PUT /api/auth/users/:id/password` to require `requestingUser.role === 'admin'` before resetting any admin account (`admin`, `counselor_boas`, `counselor_ruth`, `account_type === 'admin'`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated user calls `POST /api/auth/forgot-password` with a target email/username. | Handler logs internal request and returns uniform JSON (`server.ts:814-818`) |
| 2 | Non-Head-Admin sends `PUT /api/auth/users/usr-grace/password`. | Enters `targetIsAnyAdmin` check at `server.ts:567-576` |
| 3 | `targetUser.role === 'counselor_boas'` triggers `targetIsAnyAdmin === true` while `requestingUser.role !== 'admin'`. | Rejects request with HTTP `403 Forbidden` (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Unauthenticated callers cannot probe account details via password reset, and only the Head Admin can reset Administrator passwords.
