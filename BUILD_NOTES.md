# ShepherdDNS — Build Notes

Last updated: December 15, 2026
Restored from: `E:\shepherddns-complete.tar.gz` (June 6 baseline, 95 files)

The previous working copy was lost when the old session ended. This copy is
that baseline plus every change made in the last session and the edits that
were still open when it stopped.

---

## 1. What changed in this restore

Node 22 baseline (tested on Node v22.22.3, npm 10.9.8):

- `backend/package.json`, `frontend/package.json`: `engines.node = ">=22.0.0"`, `engines.npm = ">=10.0.0"`, `@types/node` `^22.0.0`
- `backend/tsconfig.json`: target and lib `ES2023`
- `backend/Dockerfile`: `node:22-alpine` (builder + production)
- `.github/workflows/ci.yml`: `node-version: '22'` (3 jobs)
- `setup.sh`: requires Node 22+, message says "v22 LTS or newer"
- `.nvmrc`: `22`
- `.gitattributes`: LF line endings for `.sh`, `.yml`, `.sql`
- Both `package-lock.json` files refreshed with Node 22 / npm 10.9.8
- Removed 7 empty junk folders whose names contained braces (`{backend,frontend,infra,docs}` etc.)

Database (found by running the SQL on a real Postgres 16, not Supabase):

- `docs/migrations/001_initial_schema.sql`: added
  `ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;` so the table is
  not readable with the public anon key. All 22 other tables already had RLS.
- `docs/tests/supabase_stub.sql`: stand-in for `auth.uid()` and roles, for local Postgres only. Do NOT run it in Supabase.
- `docs/tests/rls_isolation_test.sql`: tenant isolation test (two families; read, insert, update, delete, move attempts).
- `docs/migrations/005_dedupe_unique_keys.sql` (new): deletes existing duplicate rows, then adds `uq_dns_queries_entry` UNIQUE NULLS NOT DISTINCT (tenant_id, timestamp, domain, client_id, device_id, action) and `uq_parent_review_queue_entry` UNIQUE (tenant_id, review_type, title). Needs PostgreSQL 15+.
- `backend/src/services/adguard/ingestion.ts`: log insert is now an upsert with `ignoreDuplicates: true` on the new DNS log key, and counts only the rows actually inserted.
- `docs/migrations/006_tenant_settings.sql` (new): adds four boolean columns to `tenants` for the Settings page AI toggles (`ai_classification_enabled`, `ai_auto_label_enabled`, `ai_auto_block_high_risk`, `ai_suggestions_enabled`), all default true.
- `docs/migrations/007_reward_expiry.sql` (new): adds `expires_at TIMESTAMPTZ` and `reward_config JSONB` to `modes` so Reward Mode can expire on the server and restore the previous rules.
- `backend/src/routes/tenant.ts`: PATCH accepts the four toggles; new `GET /api/tenant/export` returns family data as JSON (people, rooms, profiles, devices, schedules, modes, rules, newest 5000 DNS queries).
- `backend/src/routes/auth.ts`: new `DELETE /api/auth/account` (owner only) deletes the family (cascade), the login accounts, and cleans up AdGuard clients and rules.
- `backend/src/services/ai/worker.ts` and `services/rules/recommendations.ts`: the four toggles now control behavior (classification on/off, auto-label vs send to review, auto-block, suggestions on/off).
- `frontend/src/pages/dashboard/SettingsPage.tsx`: four toggles save via PATCH `/api/tenant`; Export data downloads a JSON file from `/api/tenant/export`; Delete account calls `DELETE /api/auth/account`, then signs out.

Docs and text (were open when the last session stopped):

- `INSTALL.md`: Node 22+ (v22 LTS or v26), archive name `shepherddns-complete.tar.gz`,
  sign-up step now matches the real flow (no confirmation email),
  "production-ready" claim changed to point at these notes.
- `README.md`: backend line says Node.js 22+.
- `backend/.env.example`: added `DNS_BASE_DOMAIN`, `PRIMARY_DNS`, `SECONDARY_DNS`
  (the code reads them; they were missing from the example).
- `frontend/src/pages/auth/RegisterPage.tsx`: success text no longer says to check email.
- `backend/src/routes/auth.ts`: register message no longer says to check email.

Account flow (P0 gap 6, fixed):

- `backend/src/lib/provision.ts` (new): default profiles, modes and base rules in one idempotent function. If the tenant already has profiles, it creates nothing.
- `backend/src/routes/auth.ts`: register no longer creates profiles/modes. Login sets `setup_complete` to true only when the tenant has profiles.
- `backend/src/routes/tenant.ts`: `GET /api/tenant` returns `setup_complete`. `POST /api/tenant/setup` calls `provisionTenantDefaults` (safe to repeat) and returns `{ profiles, created }`.
- `frontend/src/pages/auth/SetupWizard.tsx`: opens only when setup is not complete (otherwise goes to `/`), fills the family name from the account, and shows an error if Finish fails instead of silently leaving.

Shared logic move (P1 gap 12, Dec 15):

- `backend/src/lib/domains.ts` (new): root domain, wildcard pattern match and AdGuard reason mapping. `services/adguard/ingestion.ts` imports them; `domain-matching.test.ts` imports them from the same file (local copies removed).
- `backend/src/lib/ai-validation.ts` (new): AI classification/device validation and `classifyConfidence` with default thresholds. `services/ai/classifier.ts` and `services/ai/worker.ts` import them; `ai-validation.test.ts` imports the same functions (local copies removed). Worker behavior is unchanged (same threshold branches).
- `backend/src/lib/rule-priority.ts` (new): `resolveRule` and its types; `rule-priority.test.ts` imports it.
- Test count stays 12 files / 122 tests because these tests now cover the production functions.

Reward Mode server expiry (P1 gap 16, Dec 15):

- `backend/src/services/reward/index.ts` (new): `startRewardMode` sets temporary `allow` rules for the chosen devices (all family devices when none are named), saves the previous device rules in `modes.reward_config`, and sets `modes.expires_at`. `endRewardMode` restores those previous rules (or deletes the rule if none existed), disables the mode and clears the fields. `expireDueRewards` ends all enabled reward modes whose `expires_at` has passed.
- Safety: only services visible to this family and with maturity below 5 can be rewarded. A device id from another family is rejected. Starting a new reward while one is active restores the old one first.
- `backend/src/routes/index.ts`: new `POST /api/modes/reward` (`service_id`, optional `device_ids`, `minutes` 1–1440) starts the reward and syncs rules. `POST /api/modes/:id/deactivate` now restores the previous rules for Reward Mode. Sync errors are logged and do not undo the change.
- `backend/src/services/scheduler/index.ts`: new task every minute calls `expireDueRewards()` and syncs rules once if any reward ended.
- `frontend/src/components/rules/RewardModeModal.tsx`: calls `POST /api/modes/reward`; the countdown uses the server `expires_at`; expiry and "End Reward Early" both call deactivate and the server restores the rules. The modal no longer writes rules by itself.
- `frontend/src/pages/dashboard/SchedulesPage.tsx`: an active Reward Mode shows its end time.
- `docs/migrations/README.md`: added step 5 for `007_reward_expiry.sql`.

One-click internet pause (Dec 15):

- `docs/migrations/011_internet_pauses.sql` (new): adds `internet_pauses` (tenant_id, target_type `device` or `person`, target_id, pause_until, created_by, timestamps) with a unique key on (tenant_id, target_type, target_id) and RLS tenant isolation. Run after `010`.
- `backend/src/lib/pause.ts` (new): `pauseUntil(preset, now, timezone)` for `30m`, `1h` and `until_morning` (next 07:00 in the family timezone, today if it is before 07:00 and tomorrow otherwise, with DST refinement), `isPauseActive`, and `expireDuePauses(now)` which deletes rows whose end time has passed and returns the changed families.
- `backend/src/routes/pauses.ts` (new) + registered in `backend/src/index.ts` at `/api/pauses`: `GET` active pauses, `POST` (target_type, target_id, preset; validates the target belongs to the family; upserts the pause; syncs rules; audit `pause_internet`), `DELETE /:id` (resumes, syncs rules, audit `resume_internet`).
- `backend/src/services/adguard/sync.ts`: new `buildPauseRules` (priority 2, after security). Active pauses block all DNS with `||*^$client=<client_id>` for the device, or every device of the family member for a person target. Allow rules (`@@`) for paused clients are removed from the pushed set, because an AdGuard allow rule beats a block rule. Expired pauses are ignored (`pause_until > now`).
- `backend/src/services/scheduler/index.ts`: new one-minute job calls `expireDuePauses()` and syncs rules once if any pause ended, so a pause ends even if the parent closed the page.
- Frontend: `types` (`InternetPause`, `PausePreset`), `lib/api.ts` (`api.pauses.list/create/remove`), `hooks/useApi.ts` (`usePauses` with 30-second refresh, `useCreatePause`, `useDeletePause`), `lib/pause.ts` (`formatPauseUntil`, `activePauseFor`), and new `components/rules/PauseInternetButton.tsx` (Pause button with 30 minutes / 1 hour / Until morning presets; shows "Paused until …" and Resume while active).
- Where the button is: DevicesPage (per device, paused time under the device name), DeviceDetailPage header, FamilyPage person cards, and Overview.
- Dashboard (OverviewPage): red banner lists every active pause with target name, end time and Resume; device rows show "Paused until …", a red pause pill and a Pause/Resume button; new "Family members" card pauses all devices of a person.
- Pause state is derived from DNS: a paused device cannot resolve any domain until the end time (or Resume). The rule sync runs right after the pause is saved or resumed, and the scheduler checks every 5 minutes and at expiry.
- `backend/src/tests/pause.test.ts` (new): 10 tests for preset end times (30m, 1h, until morning in UTC and New York, bad timezone), device and person pause rules, expired pause ignored, allow-rule removal for paused clients, and expiry cleanup. Backend tests: 16 files / 150 tests pass.
- Docs: `INSTALL.md` table has step 12 (`011`); `docs/migrations/README.md` lists `011`.
- Not run on a real database or AdGuard: migration `011` was not applied to Postgres/Supabase yet, and the live pause behavior was not checked in a browser or against AdGuard. If a device has no `client_id`, a pause cannot target it by DNS rule.

Pause edge cases (Dec 16):

- Deleting a device removes its pause row (`backend/src/routes/index.ts`, device DELETE). Deleting a person removes that person's pause row and syncs rules if a pause was removed.
- `GET /api/pauses` (`backend/src/routes/pauses.ts`) now hides pauses whose device or person no longer exists and deletes those orphan rows.
- A person pause with no assigned devices saves no DNS rule and does not remove allow rules (covered by a new test in `pause.test.ts`). The Overview "Family members" card now says "no devices" for a person with no devices.
- Overview, DevicesPage and DeviceDetailPage now say when a device is paused by its family member's pause (for example "Paused until … · Noa's pause").
- Backend tests: 16 files / 151 tests pass.

AdGuard client ID fix (Dec 16):

- `backend/src/routes/index.ts`: `generateDnsIdentity` now makes `device-<hex>` (hyphen) instead of `device_<hex>`. AdGuard Home v1.0.2 checks the ClientID as a hostname label and rejects `_` with HTTP 400, so device create/assign could not register the client. New devices get a valid ID.
- Existing local test device `Noa's iPad` was updated in the local Supabase `devices` row to `device-5835644adc` (`dns_identity` and `client_id`). No SQL migration: no other families exist yet.
- `frontend/src/pages/dashboard/DevicesPage.tsx`: "Save Assignment" now sends `null` for empty person/room/profile selects. Before, empty strings failed the API UUID schema and the page showed "Failed to assign device".
- AdGuard `$client=` rules: AdGuard Home matches `$client=` by client **name** or IP, not by ClientID. Rules are built with `$client=<client_id>`, so `backend/src/services/adguard/devices.ts` now sets the AdGuard client name to the client ID (`adguardClientName` returns the client ID). `backend/src/services/adguard/client.ts` update now renames an existing client to the new name. Verified live: with the client renamed to `device-5835644adc`, the pause rule `||*^$client=device-5835644adc` blocked `example.com` in AdGuard query log (`FilteredBlackList`). The local test client was renamed to `device-5835644adc`.
- Backend tests: 16 files / 151 tests pass.

One-file Supabase setup (Dec 16):

- `docs/migrations/012_grants.sql` (new): grants schema usage and table/sequence/function privileges to `anon`, `authenticated` and `service_role`, plus default privileges for future tables. First live Supabase test showed `permission denied for table tenants` on REST and in rule sync, because the setup SQL had no GRANT statements. Run it after `011`. Not applied to a live Supabase project yet.
- `docs/supabase_setup.sql` (new): all setup SQL in one file, in order: `schema.sql`, `rls.sql`, `seed.sql`, then migrations `001`, `004`–`012`. Copy all of it into one Supabase SQL Editor query and run it once on a new project.
- `INSTALL.md` and `docs/migrations/README.md` now name this file as the fast path; the per-file steps stay as an alternative.
- Not run on a live Supabase project. The file is a plain join of the existing SQL files (no psql commands inside).

Free PC live setup (Dec 16):

- Frontend deployed to Netlify site `shepherddns-612` (https://shepherddns-612.netlify.app) with `VITE_API_URL=https://michael.tailfc0cb4.ts.net:10000`; Netlify env vars set; `frontend/public/_redirects` added for SPA routes.
- Backend and DoH are public through Tailscale Funnel port 10000: `/api` -> `http://127.0.0.1:4000/api`, `/dns-query` -> `https+insecure://127.0.0.1:4443/dns-query`. The AdGuard admin page is not exposed (`/` and `/login.html` return 404). Existing Serve entries on 443/8443 were not changed.
- AdGuard Home HTTPS enabled on port 4443 with a self-signed cert in `C:/Users/micha/AdGuardHome/AdGuardHome/tls/` via `/control/tls/configure`; admin HTTP on 3000 still works.
- `backend/.env`: `DNS_BASE_DOMAIN=michael.tailfc0cb4.ts.net:10000`, `PRIMARY_DNS=192.168.86.44`, `SECONDARY_DNS=192.168.86.44`, `CORS_ORIGINS` includes the Netlify URL.
- `dns-urls.ts`: DoH URL keeps a port in `DNS_BASE_DOMAIN`; DoT hostnames are empty when a port is set (DoT is not exposed through the tunnel). Devices/Device Detail hide an empty DoT row; Router Setup notes DoH works anywhere while plain DNS is home only. Backend 152 tests pass; frontend build passes.
- Verified live: public DoH returns DNS answers for `/dns-query` and `/dns-query/device-5835644adc`, AdGuard query log records `client_id=device-5835644adc`; API returns Fastify responses; CORS allows the Netlify origin; Netlify `/` and `/login` return 200.
- Not done: Supabase Auth Site/Redirect URLs; PC reboot auto-start for AdGuard Home and backend (Tailscale is an Automatic service; AdGuard Home and backend are normal processes); AdGuard admin password change.

Deployment prep (Dec 16):

- `backend/railway.toml`: build command is now `npm ci --include=dev && npm run build`, start command is `npm start`. The old start command ran the build on every boot and could fail when `NODE_ENV=production` skips dev dependencies.
- Moved `frontend/netlify.toml` to the repo root (`netlify.toml`, base `frontend`) so Netlify reads it from the repo root.
- Updated `docs/deployment.md`: one-file Supabase setup, auth redirect URLs, AdGuard Home on a VPS (DNS needs UDP/TCP 53; Railway does not expose it), production env values including DNS vars, and Netlify root config.
- Added `docs/GO_LIVE_PLAN.md` with the remaining go-live steps and decisions.
- Netlify CLI is logged in as `michael@bufordlcm.com`; no ShepherdDNS Netlify site exists yet. Nothing is deployed. Checks before commit: backend build + 151 tests passed, frontend build passed.

Live pause test (Dec 16, local Supabase + AdGuard Home v1.0.2 on Windows):

- Ran `docs/supabase_setup.sql` (with missing grants found and fixed by `012_grants.sql`), then device pause, resume, person pause, person-with-no-devices pause, late device assignment, delete while paused, and scheduler expiry.
- Device pause on `Noa's iPad` added `||*^$client=device-5835644adc`. A DNS query for `example.com` as that client was blocked (`FilteredBlackList`) and resolved again after Resume. Resume removed the DB row and the rule.
- Person pause on Noa blocked `Noa's iPad` with the same rule. Person pause on Misha (no devices) saved with no AdGuard rule. After assigning a new device `Misha's iPhone` (`device-912829bdf6`) while Misha was paused, the next sync added `||*^$client=device-912829bdf6` and a test query was blocked.
- Deleting a device while its person was paused removed the device, its AdGuard client and its rule after Sync now; the person pause row stayed. A script using the backend modules confirmed a device pause row is removed with the device and that the scheduler removes an expired pause row and rule in 56 s without manual sync.
- Live bugs found and fixed: missing table GRANTs (`012_grants.sql`); AdGuard Home v1.0.2 rejects `_` in a ClientID (new IDs use `device-<hex>`); Assign form sent empty strings instead of `null`; AdGuard `$client=` matches the client **name**, not the ClientID (client name is now the client ID and existing clients are renamed on update).
- Not checked live: `until_morning` end time in a real timezone, browser UI text for person pauses (not viewed), and real device traffic over DoH/DoT. The `AI classification failed for cluster` log lines came from `.lan` test domains made by our `nslookup` checks; test clusters are deleted and AI works with the configured Groq key and model `openai/gpt-oss-120b` (live test: Roblox cluster classified as gaming, maturity 3, confidence 0.98).

Daily time limits and insight upgrade (Dec 15):

- `docs/migrations/008_time_limits.sql` (new): adds `time_limits` (target_type device/profile/person/whole_home, target_id, service_id or null for all entertainment, daily_minutes, days_of_week, enabled) and `device_usage_daily` (per device/service/day active minutes). Both tables have RLS; `time_limits` allows tenant CRUD, `device_usage_daily` allows tenant read only (server writes with service role). Fixed the tracking insert to use the real `description` column (was `name`).
- `docs/migrations/009_time_limit_people.sql` (new): adds the `person` target type to the `time_limits` check constraint. Run after `008`. Fixed the tracking insert to use `description`.
- `docs/migrations/010_pending_review_queue_unique.sql` (new): replaces the all-status unique constraint `uq_parent_review_queue_entry` from migration 005 with a partial unique index `uq_parent_review_queue_pending` on (tenant_id, review_type, title) WHERE status = 'pending'. Old approved/rejected/ignored items stay in history, and a new pending suggestion with the same title can be created. Removes duplicate pending rows first. Run after `009`.
- `backend/src/lib/review-queue.ts` (new): `enqueuePendingReviewItem` skips when a pending item with the same tenant, review_type and title exists, otherwise inserts a new pending row and returns true on success. Used by the recommendation engine, health bypass alerts and the AI worker. `recommendations.ts` now counts only newly inserted suggestions. `health.ts` no longer uses `upsert` with `onConflict` (which a partial unique index cannot target). `recommendations.test.ts` covers heavy usage, after-bedtime and mature-content suggestions with a device that inherits its child profile from a family member, plus an old approved title and an existing pending title.
- Family-member shared budgets: `sync.ts` now adds usage across all target devices for `person`, `profile` and `whole_home` limits. A 3-hour limit is one total budget across all their devices, not 3 hours per device. A `device` limit still applies to that device alone. Devices are linked to a family member by `devices.person_id` (Devices page → Assign to Person); the time limit form now lists Family members and sums their device usage in the usage bar.
- Entertainment-only usage: the `service_id = null` usage row now means entertainment minutes only (distinct active minutes with a query to a service in gaming, streaming, social media, video or entertainment). Unmatched domains and other services no longer count toward an "All entertainment" limit. `services/limits/usage.ts` loads the family's visible entertainment service ids and passes them to `computeDailyUsage`. The usage bar says "entertainment today" for these limits, and the help text explains the rule. `time-limits.test.ts` checks that non-entertainment and unmatched queries are excluded.
- Effective profile inheritance: new `backend/src/lib/device-profile.ts` (`effectiveProfileId`, `resolveEffectiveProfile`) resolves a device's profile in this order: device override (`devices.profile_id`), then family member's profile (`people.profile_id`), then room's profile (`rooms.profile_id`). `sync.ts` uses it for profile rules, active mode child-device detection and profile time limits. AI recommendations (`services/rules/recommendations.ts`) use the same lookup for heavy-usage, after-bedtime and mature-content checks, so a child device that inherits its profile from a family member gets child-profile recommendations. Device API responses include `people.profile_id` and `rooms.profile_id`; `TimeLimitsSection` resolves profile targets the same way; DevicesPage and DeviceDetailPage show inherited profile names ("from person" / "from room"). An explicit device profile override still wins. No migration needed. `device-profile.test.ts`, `recommendations.test.ts`, `rule-sync.test.ts` and `time-limits.test.ts` cover inherited profiles.
- `backend/src/lib/usage.ts` (new): local-day + active-minute calculation. A minute counts when the device made at least one allowed DNS query in it; blocked/filtered queries do not count.
- `backend/src/services/limits/usage.ts` (new): `recalculateUsageForTenant` / `recalculateAllUsage` rebuild today's counters from the last 36 hours of DNS queries in the family timezone.
- `backend/src/services/adguard/sync.ts`: new `buildTimeLimitRules` (priority 3, after modes). A limit blocks its service, or all entertainment categories when `service_id` is null, for each target device that reached `daily_minutes` today in the family timezone. Whole-home limits fall back to unscoped rules only when no device has a `client_id`; device/profile limits never go unscoped.
- `backend/src/services/scheduler/index.ts`: the 5-minute rule sync job now recalculates active usage for all families before syncing rules.
- `backend/src/routes/time-limits.ts` (new) + registered in `backend/src/index.ts`: `GET/POST /api/time-limits`, `PATCH/DELETE /api/time-limits/:id`, `GET /api/time-limits/usage`. Input is validated with zod; targets and services are checked against the family; changes trigger rule sync and audit logs.
- `frontend/src/components/rules/TimeLimitsSection.tsx` (new) + mounted on SchedulesPage: create/pause/delete limits, day picker, quick minute presets, today's usage bar, and a limit-reached badge.
- Activity insight upgrade: `GET /api/activity` now accepts `q` (domain search) and `offset`; new `GET /api/activity/export` returns CSV with the same filters; ActivityPage has domain search, date range, service filter, more row limits and an Export CSV button.
- ReportsPage now uses `GET /api/reports/weekly` instead of aggregating 500 rows in the browser: last 7 days, top services, top blocked, most active devices, new services and pending review count.
- Security hardening from the migration review: `PATCH /api/modes/:id` now accepts only `name`, `enabled`, `priority`, `mode_type`, `schedule_id` (zod strict), so `expires_at` / `reward_config` cannot be written from the API.
- `backend/src/tests/time-limits.test.ts` (new): 6 tests for usage calculation and rule enforcement. Backend tests: 15 files / 141 tests pass.
- Docs: `INSTALL.md` setup table now includes step 8 (`007`) and step 9 (`008`); `docs/migrations/README.md` lists `008`.
- Not run on a real database: migration `008` was not applied to Postgres/Supabase yet. No live AdGuard or browser check was done. Usage is an estimate from DNS-active minutes, not OS screen time. Checks run every 5 minutes, so a block can start up to 5 minutes after the limit is reached.

Review approve fix (P1 gap 13, Dec 15):

- `backend/src/services/review/apply.ts` (new): `applyReviewItem(tenantId, item)` applies `new_service` (service + domains + tags + profile rules + suggestion/cluster updates) and `policy_suggestion` (device rule, with schedule_only using Bedtime Mode schedule or fallback block).
- `backend/src/routes/index.ts`: `POST /api/review/:id/approve` loads the item (404 if missing), applies it (500 on error, item stays pending), sets `approved`, calls `syncForTenant` when something was applied, and audits `{ applied, synced }`.
- `frontend/src/hooks/useApi.ts`: approve invalidates `rules` as well as `review`.
- `backend/src/tests/review-apply.test.ts` (new): 8 tests with an in-memory Supabase mock.
- Note: `new_device` (assign) and `anomaly` items have no suggested rule in their data, so approve only marks them approved.
- `frontend/src/pages/dashboard/ReviewPage.tsx`: the review card now reads `service_name`, `service_type`, `maturity_level` and `risks` from `data.classification`, the fields the AI worker actually stores (it read the old `suggested_*` names, so those rows were blank).

DoH URL fix (P1 gap 11, Dec 15):

- AdGuard Home DoH endpoint is `/dns-query` plus an optional ClientID path segment: `/dns-query/{ClientID}`. There is no `/f/{family}/d/{device}` path in AdGuard Home. Each device is already added to AdGuard as a persistent client with `dns_identity` as its ID (default `client_id`).
- `backend/src/lib/dns-urls.ts`: one helper for family DoH URL, family DoT hostname, device DoH URL and device DoT hostname.
- `backend/src/routes/dns-config.ts`: uses the helper; saves the new format over old stored values; removed the unused `dnsBase` local.
- `backend/src/routes/index.ts` (device DNS setup): uses the helper; removed an unused tenant query and the old two-token URL.
- Docs: `INSTALL.md` lines about DoH/DoT URLs and section 8 rewritten to the AdGuard format; `backend/.env.example` has a note about the URL format.
- Caveat: a device whose parent set a custom `client_id` (for example a LAN IP) is matched by that IP/MAC in AdGuard. The per-device DoH URL uses `dns_identity`, which is the ClientID used when `client_id` is the default.

Rule sync review (Dec 15):

- `sync.ts` now reads `timezone` in the same `tenants` query as `id` (one query per tenant, not two). If the timezone is missing, `isScheduleActive` uses the schedule's timezone, then UTC; the old hardcoded `America/New_York` fallback is gone.
- Removed unused `schedule_id` columns from the rule select lists. Updated the stale comment in family default rules.
- New tests in `rule-sync.test.ts`: `schedule_only` uses the family timezone, falls back to the schedule timezone when the family has none, and works on Whole Home rules with family scoping. 105 tests pass.

Last P0 items (gap 10 and the retention leftover of gap 8, fixed Dec 15):

- `frontend/src/components/ui/RuleSyncStatus.tsx` is now mounted on the Overview page (shows last sync result, rule count, and a "Sync now" button). The sync success message uses the fresh `rules_count` from the sync response.
- `useDnsConfig` is now used by `frontend/src/pages/dashboard/RouterSetupPage.tsx`: the page shows the family's saved primary/secondary DNS and DoH/DoT values (from `GET /api/dns-config`), falling back to live AdGuard addresses when no config is saved yet.
- Log retention rows on the Settings page are editable: `dns_log_retention_days` and `summary_retention_days` are added to the `PATCH /api/tenant` schema (1–365, columns from migration 004) and saved per family. `ActivityPage` now shows the family's real retention days instead of a fixed "7 days".

---

## 2. Verified now (Dec 15, 2026, Windows, Node v22.22.3)

| Check | Result |
|---|---|
| `backend`: `npx tsc --noEmit` | pass |
| `backend`: `npx vitest run` | 12 files, 122 tests pass |
| `backend`: `npm run build` | pass (`dist/index.js`) |
| `frontend`: `npx tsc --noEmit` | pass |
| `frontend`: `npm run build` | pass (Vite, ~6 s) |
| Boot smoke test of `dist/index.js` | `/health` = 200, `/api/tenant` = 401, bad `/api/auth/register` = 400, security headers present |

Verified in the last session on a real Postgres 16:

- `schema.sql`, `rls.sql`, `seed.sql`, `001_initial_schema.sql`, `004_tenant_dns_config.sql` all apply cleanly in that order.
- Migrations `005_dedupe_unique_keys.sql`, `006_tenant_settings.sql`, `007_reward_expiry.sql`, `008_time_limits.sql`, `009_time_limit_people.sql`, `010_pending_review_queue_unique.sql` and `011_internet_pauses.sql` were NOT run on Postgres yet (that test PC had no Postgres or Docker). Run them on a scratch Postgres 15+ or Supabase project before production. `ingestion-dedupe.test.ts` and `reward-expiry.test.ts` cover their logic with a mock.
- 23 tables, all with RLS after the 001 patch.
- Seed data: 45 services, 107 service domains, 55 risk tags.
- Isolation test: family A sees only family A rows; insert/update/delete/move into family B is blocked by RLS; unknown user sees 0 rows.
- `updated_at` trigger works.
- `dns_queries` stores duplicate rows (no unique constraint).
- `parent_review_queue` upsert with `onConflict: 'tenant_id,review_type,title'` fails (no unique constraint).

NOT verified: live Supabase project, real AdGuard Home, Groq calls, browser UI.

Node v26: the engine check allows it (`>=22.0.0`). v26 was not tested here.

---

## 3. What is needed to run it

1. Dependencies are installed in this copy (`backend/node_modules`, `frontend/node_modules`). If you copy the archive instead, run `npm install` in both folders.
2. Create a Supabase project and run these in the SQL editor, in order:
   `docs/schema.sql` → `docs/rls.sql` → `docs/seed.sql` → `docs/migrations/001_initial_schema.sql` → `docs/migrations/004_tenant_dns_config.sql` → `docs/migrations/005_dedupe_unique_keys.sql` → `docs/migrations/006_tenant_settings.sql` → `docs/migrations/007_reward_expiry.sql` → `docs/migrations/008_time_limits.sql` → `docs/migrations/009_time_limit_people.sql` → `docs/migrations/010_pending_review_queue_unique.sql` → `docs/migrations/011_internet_pauses.sql`
3. Copy `backend/.env.example` to `backend/.env` and fill in: Supabase URL + anon key + service role key, AdGuard URL/username/password, Groq key (`GROQ_API_KEY`), and `DNS_BASE_DOMAIN`, `PRIMARY_DNS`, `SECONDARY_DNS`.
4. Copy `frontend/.env.example` to `frontend/.env` and fill in `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
5. Start AdGuard Home (Docker: `infra/docker-compose.yml`) and finish its first-run wizard on http://localhost:3001.
6. Start: `cd backend && npm run dev` and `cd frontend && npm run dev`. Or run `./setup.sh` (Git Bash) which does steps 1–5.
7. Optional: `git init` and make a first commit. The archive has `.gitignore` but no `.git` folder.

---

## 4. What is left — open gaps (checked in code)

### P0 — core behavior is wrong or missing

1. ~~**Rule sync overwrites other families.**~~ FIXED (Dec 15). `sync.ts` now rebuilds all tenants' rules and pushes them to AdGuard in ONE `setFilteringRules` call (`syncAllTenants` / `rebuildAll`). `syncForTenant` also rebuilds all families, so a manual "sync now" or mode toggle cannot wipe other families. The scheduler calls `syncAllTenants` once. If one tenant fails to build, the others still sync and the failed tenant is logged as `status: 'failed'` in `rule_sync_log`. Family-wide rules (Whole Home profile) are now scoped to the family's devices that have a `client_id`: if the family has any such devices, each rule is emitted once per device with `$client=<client_id>`. If none are set yet, the rule stays unscoped so the family is not left unprotected. `rule-sync.test.ts` covers both cases.
2. ~~**Mode schedules do not work.**~~ PARTLY FIXED (Dec 15).
   - Modes with no schedule now apply while enabled (not skipped).
   - Schedule check moved to `backend/src/lib/schedule.ts` and uses the family timezone (`tenants.timezone`) via `Intl.DateTimeFormat` instead of server local time. If the family has no timezone, the schedule's own timezone is used, then UTC. Bad timezone names fall back to UTC. Overnight windows now use the previous day after midnight. `schedule.test.ts` imports the real function and has timezone tests.
   - `schedule_only` policy now follows its attached schedule: blocks only while the schedule is active in the family timezone; no schedule or a disabled schedule means no block (no schema change needed — `schedule_id` already exists on all three rule tables). Device, profile, room and Whole Home rules all use the same `ruleAction` helper. Tested in `rule-sync.test.ts`.
   - Mode rules match devices with `client_id`, which is now set on create/assign (item 7).
3. ~~**Health check upsert fails.**~~ FIXED (Dec 15). Migration `005_dedupe_unique_keys.sql` removes duplicate rows and adds `uq_parent_review_queue_entry` UNIQUE (tenant_id, review_type, title), which the `health.ts` upsert needs.
4. ~~**Duplicate DNS log rows.**~~ FIXED (Dec 15). Same migration adds `uq_dns_queries_entry` UNIQUE NULLS NOT DISTINCT (tenant_id, timestamp, domain, client_id, device_id, action) after removing existing duplicates. `ingestion.ts` now upserts with `ignoreDuplicates: true` and counts only inserted rows. Needs PostgreSQL 15+ for NULLS NOT DISTINCT (Supabase is on 15+).
5. ~~**Recommended rule points at wrong id.**~~ FIXED (Dec 15). `recommendations.ts` now selects `devices(id, ...)` and stores `device_id: v.device.id` in the after-bedtime suggestion.
6. ~~**Account flow mismatch.**~~ FIXED (Dec 15). New flow: register creates auth user + tenant + owner only; login returns `setup_complete = false` until profiles exist; the wizard creates profiles, modes and base rules once; later logins and visits to `/setup` go to `/`. Accounts created before this fix already have profiles and skip the wizard.
7. ~~**Device `client_id` is never set.**~~ FIXED (Dec 15). New `backend/src/services/adguard/devices.ts` (`registerDeviceInAdGuard`, `removeDeviceFromAdGuard`, `deviceClientId`). Create, patch, and assign routes in `routes/index.ts` set `client_id = existing client_id || dns_identity` and register the device as an AdGuard client (`ids: [client_id]`, name `"<device name> (<dns_identity>)"`). Delete removes the client. If AdGuard is down, the device is still saved and a warning is logged. `AdGuardClient.upsertClient` now keeps the existing client name on update; `deleteClientByClientId` added. `device-client.test.ts` covers the helper.
8. ~~**Settings page is mostly placeholders**~~ FIXED (Dec 15): the 4 AI toggles save to `tenants` (migration 006) and control the AI worker and recommendation engine; Export data downloads a JSON file (`GET /api/tenant/export`); Delete account really deletes the family and login accounts (`DELETE /api/auth/account`, owner only). DNS log retention and summary report retention are now editable dropdowns saved to the family (`PATCH /api/tenant`; audit logs stay fixed at 180 days). Left: export includes the newest 5000 DNS rows only.
9. ~~**Router "Test connection" is fake.**~~ FIXED (Dec 15). `RouterSetupPage.tsx` now calls `POST /api/adguard/test-connection` (added `api.adguard.testConnection`). Shows: active (connected + queries in last 10 min), AdGuard running but no queries yet, or not connected, with the server message.
10. ~~**Unused components:**~~ FIXED (Dec 15). `RuleSyncStatus` is mounted on the Overview page and `useDnsConfig` is used by `RouterSetupPage.tsx` to show the family's saved DNS address and DoH/DoT values.

### P1 — inconsistent or incomplete

11. ~~**DoH URL formats do not match.**~~ FIXED (Dec 15). AdGuard Home serves DoH at `https://{base}/dns-query` and `https://{base}/dns-query/{ClientID}` (a persistent client's ClientID), and DoT with `{ClientID}.{base}` as the TLS server name. It does not serve nested `/f/{family}/d/{device}` paths. New `backend/src/lib/dns-urls.ts` holds the one format: family = `https://{base}/dns-query`, device = `https://{base}/dns-query/{dns_identity}`, DoT = `{dns_identity}.{base}`. Both `dns-config.ts` and `routes/index.ts` use it. `dns-config.ts` also overwrites old stored `doh_url`/`dot_hostname` values with the new format. `dns-urls.test.ts` covers the helpers. Docs updated: `INSTALL.md` (domain section and section 8), `backend/.env.example`.
12. ~~**Rule engine logic is only in tests.**~~ FIXED (Dec 15). Shared logic now lives in `backend/src/lib/` and the tests import it: `domains.ts` (`extractRootDomain`, `domainMatchesPattern`, `mapAdGuardReason`; used by `ingestion.ts`), `ai-validation.ts` (`validateClassification`, `validateDeviceDetection`, `VALID_POLICIES`, `VALID_DEVICE_TYPES`, `classifyConfidence` and thresholds; used by `classifier.ts` and `worker.ts`), `schedule.ts` (`isScheduleActive`; used by `sync.ts`), and `rule-priority.ts` (`resolveRule`; imported by `rule-priority.test.ts`). No test keeps its own copy of these functions. Note: `sync.ts` still builds the AdGuard rule list in scope order (security, modes, device, profile, room, family); `resolveRule` is not called by a route or worker module yet.
13. ~~**Review approve does nothing but set status.**~~ FIXED (Dec 15). New `backend/src/services/review/apply.ts` (`applyReviewItem`) applies the suggestion, then `POST /api/review/:id/approve` saves the new rule or classification, marks the item approved, and syncs rules. `new_service`: creates or reuses the service, adds missing domains/risk tags (only to this family's own service), applies AI profile policy recommendations (`profile_service_rules`), and marks the AI suggestion `approved` and the domain cluster `matched`. `policy_suggestion`: upserts a `device_service_rules` row for `suggested_policy` or `suggested_action = add_to_bedtime_mode`. `schedule_only` attaches the Bedtime Mode schedule (or first enabled schedule); if the family has no schedule it falls back to `block` so the rule works. `new_device` and `anomaly` have no automatic rule and only change status. The route returns `{ applied, synced }`; a sync failure does not undo the approval. `review-apply.test.ts` covers these cases (8 tests). Frontend approve toast now says "Suggestion approved and applied" and refreshes the rules cache.
14. **`detectDeviceType` is never called** by production code (`services/ai/classifier.ts`).
15. **Missing spec endpoints:** `classify-domain-cluster`, `recommend-rules`, `detect-device` (AI routes) are still missing. CSV export is now implemented (`GET /api/activity/export` + ActivityPage button). New daily time limits (per device, profile, family member or whole home) rely on migrations 008 and 009, which have not been run on a real database yet.
16. ~~**Reward mode expiry runs only in the browser**~~ FIXED (Dec 15). The backend stores `modes.expires_at` and `modes.reward_config` (migration 007). A one-minute scheduler job ends due rewards, restores the previous device rules, and syncs rules. The browser timer only shows the countdown; closing the page no longer skips expiry. Early end calls the same server restore path. `reward-expiry.test.ts` has 5 tests. Migration 007 has not been run on a real database yet.
17. ~~**Parent review queue has no unique constraint**~~ FIXED with item 3 (migration 005).

---

## 5. Suggested order for the next session

1. Decide the account flow (item 6) and fix it — it blocks every new user.
2. Fix data safety: per-tenant rule sync (1), duplicate DNS log rows (4), review queue constraint (3).
3. Fix mode schedules + timezone + `client_id` (2, 7).
4. Wire the UI to the real backend: RuleSyncStatus (10).
5. Move shared rule logic into `src/lib` (12), apply rules on review approve (13), reward mode expiry (16).
6. Add the missing endpoints and CSV export (15).
