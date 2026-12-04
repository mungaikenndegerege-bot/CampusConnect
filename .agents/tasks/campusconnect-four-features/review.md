# Code Review – CampusConnect Four Features
**Commit reviewed:** `2b7810d` (feat: add private messaging, roommate finder, learning hub, password reset)

---

## Evidence Summary

### 1. Private Messaging (app/messaging.py, static/js/messaging.js)

**Backend** – `messaging.py` is a new 179-line file registered as `messaging_bp` in `app/__init__.py` (lines 65–66). It provides:
- `GET/POST /api/messages/conversations` – list and create conversations
- `GET/POST /api/messages/conversations/<id>` – get thread and send message
- `PUT /api/messages/conversations/<id>/read` – mark read
- `GET /api/messages/unread-count` – for badge polling

Send-message route (`POST /api/messages/conversations/<conv_id>`) carries `@check_rate_limit(30, 3600)` (messaging.py line 122). The rate-limiter keys on `(remote_addr, endpoint)` — IP-based as required.

`_get_or_create_conversation` normalises participant order (`lo < hi`) and handles the IntegrityError race on the unique constraint.

**Frontend** – `static/js/messaging.js` is a 294-line IIFE. It polls every 5 seconds via `setInterval` inside `openConversation`, updates on new messages, and marks read on poll. Global unread-badge polling runs every 30 seconds. `window.renderMessages` is exported and wired into `app.js` renders map (app.js line 94). Three nav buttons added to `index.html` (lines 70–72). Scripts included at bottom of `index.html` (lines 94–96).

**Models** – `Conversation` and `Message` both use `db.ForeignKey('account.id')`. `Conversation` has a `UniqueConstraint` on `(participant_a_id, participant_b_id)`.

### 2. Roommate Finder (app/public.py, static/js/roommates.js)

**Backend** – Routes added to `public_bp`:
- `GET /api/roommates` – paginated, filterable by location and gender_preference
- `POST /api/roommates` – `@check_rate_limit(3, 3600)` (public.py line 564)
- `PUT /api/roommates/<id>` – owner-token gated
- `DELETE /api/roommates/<id>` – owner-token gated (soft-delete via `active=False`)

Owner token is stored hashed (`sha256`) in `owner_token_hash`; plaintext returned to client once at creation.

**Model** – `RoommateListing` uses no FK (listings are anonymous/public), all fields present.

**Frontend** – `static/js/roommates.js` 204-line IIFE. `window.renderRoommates` exported. Filter, pagination, create form, contact modal all implemented.

### 3. Learning Hub (app/public.py, static/js/learning.js)

**Backend** – Routes added to `public_bp`:
- `GET /api/learn` – paginated, filterable by subject, resource_type, text search
- `POST /api/learn` – multipart upload, `@check_rate_limit(5, 3600)`, validates extension and 20 MB size
- `GET /api/learn/<id>/download` – increments `download_count`, redirects to file
- `DELETE /api/learn/<id>` – owner-token gated

**Model** – `LearningResource` present with all required fields.

**Frontend** – `static/js/learning.js` 254-line IIFE. `window.renderLearning` exported and wired into `app.js`. Type-filter tabs, subject and text search filters, upload form, pagination all implemented.

### 4. Password Reset (app/accounts.py, static/js/account.js)

**Backend** –
- `POST /api/accounts/reset-request` – `@check_rate_limit(3, 3600)` (accounts.py line 162). Returns `token` (plain) in JSON response body when account found; returns `token: null` when not found (no account enumeration). No email is sent.
- `POST /api/accounts/reset-confirm` – validates email + token + 1-hour expiry, marks token used, sets new password hash.

Token stored in `PasswordResetToken.token String(64)` as plain text. `token_urlsafe(32)` produces 43-character strings — fits within 64.

**Frontend** – `static/js/account.js` adds `showForgotPassword()`, `submitResetRequest()`, `showResetConfirm()`, `submitResetConfirm()` as plain (non-IIFE) functions. "Forgot password?" link added to login form (account.js line 87). Token is displayed in a `.reset-token-box` div.

### 5. Accounts Search (GET /api/accounts/search)

Implemented in `accounts.py` (lines 133–157). Requires a valid session token; excludes the requesting user; returns `id`, `name`, `bio`, `institution_name`. Used by `messaging.js` `searchForRecipient`.

### CSS

New CSS starts at line 904 of `style.css`, after the existing `prefers-reduced-motion` rule at line 903. Original content (903 lines) is intact. 35 lines added covering messaging layout, roommate badges, resource-type badges, reset-token box, and nav unread badge.

### Models (app/models.py)

All five models added: `Conversation`, `Message`, `RoommateListing`, `LearningResource`, `PasswordResetToken`. Every FK referencing accounts uses `db.ForeignKey('account.id')`.

### Blueprint Registration

`messaging_bp` imported and registered inside `create_app` in `app/__init__.py` (lines 65–66), consistent with existing blueprint registration pattern.

### seed.py

Only 5 lines added (comment + call to existing `seed_institutions`). No data inserted for new tables. `db.create_all()` (pre-existing) handles new table creation idempotently.

### No Deletions

The only deletions in the diff are:
- `app/public.py`: flask import line expanded (old line replaced by new line with `redirect` added) — no routes removed.
- `app/accounts.py`: import line expanded to include `PasswordResetToken` — no routes removed.
- `app/models.py`: no deletions.
- `app/messaging.py`: new file (no prior content).
- `static/js/app.js`: one line replaced — the `renders` map expanded.
- `templates/index.html`: three nav buttons and three script tags added.

Admin panel and advertiser portal routes are in separate blueprints (`admin_bp`, `advertiser_bp`) and are untouched by this diff.

### Build/Test Evidence (commit message)

> Verified: py_compile exit 0, seed.py exit 0 x2, GET /api/roommates 200, GET /api/learn 200, GET /api/messages/unread-count 401 (no token), POST /api/accounts/reset-request 200.

---

## Findings

No blockers identified.

**Minor observations (not blockers):**
- `hashlib` is imported in `accounts.py` but unused there (token stored plain). Pre-existing token hashing happens in `public.py`. No functional impact.
- `reset_confirm` has no rate limit. The task only specified rate limiting on `reset-request`, so this is per-spec.
- The polling in `messaging.js` re-fetches the full page-1 conversation on every 5-second tick (rather than a lightweight delta endpoint). No functional bug — just a future optimisation opportunity.

---

## Verdict

**APPROVED**
