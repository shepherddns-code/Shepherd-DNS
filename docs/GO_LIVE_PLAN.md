# ShepherdDNS — Go-Live Plan

Status on Dec 16, 2026: the app works on the local PC. The items below move it to a public site for real devices.

## Done already

- Supabase schema, RLS, seed data, migrations 001–012 and grants.
- Local backend, frontend, AdGuard Home, pause/resume, expiry and device cleanup tests.
- AI classification works with the Groq key and model `openai/gpt-oss-120b`.
- Fixes committed and pushed to GitHub.
- Deploy config fixed:
  - `backend/railway.toml` installs dev dependencies, builds, then starts `node dist/index.js`.
  - `netlify.toml` moved to the repo root with base `frontend`.
- Netlify CLI is logged in on this PC as `michael@bufordlcm.com` (team `michael-im-es7g's team`). No ShepherdDNS site exists yet.

## What is still needed

### 1. Pick a public DNS host and domain

AdGuard Home must accept DNS on port 53 (UDP and TCP) or serve DoH/DoT. Web hosts like Railway do not expose UDP 53. Use a small VPS with a public IPv4 address.

Decisions needed:
- VPS provider (for example DigitalOcean, Hetzner, or Oracle free tier).
- Domain name (for example `shepherddns.net` or a name you own) and access to its DNS records.
- DNS plan: `dns.<domain>` for AdGuard/DoH, `api.<domain>` for the backend, Netlify URL for the app.

### 2. Put AdGuard Home on the VPS

- Install Docker and run AdGuard Home (`infra/docker-compose.yml` or the installer).
- Set a new strong admin password. Do not reuse the local test password (it was posted in chat).
- Firewall: allow 53/udp, 53/tcp, 80/tcp, 443/tcp; allow 853/tcp only if DoT is needed. Keep admin port 3000 private.
- Point `dns.<domain>` at the VPS. Set a TLS certificate so DoH works at `https://dns.<domain>/dns-query` (Caddy or a reverse proxy can do this).
- Turn on the filters you want in AdGuard.

### 3. Deploy the backend

- Run `backend/Dockerfile` on the same VPS (or Railway if it can reach AdGuard over HTTPS).
- Set production environment values:
  - `NODE_ENV=production`, `PORT=4000`, `HOST=0.0.0.0`
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
  - `ADGUARD_URL=http://127.0.0.1:3000` (if on the same VPS), `ADGUARD_USERNAME`, `ADGUARD_PASSWORD`
  - `GROQ_API_KEY`, `GROQ_BASE_URL=https://api.groq.com/openai/v1`, `GROQ_MODEL=openai/gpt-oss-120b`
  - New `JWT_SECRET` (generate with `openssl rand -hex 32`; do not reuse the local value)
  - `CORS_ORIGINS=https://<your-netlify-site>` only
  - `DNS_BASE_DOMAIN`, `PRIMARY_DNS`, `SECONDARY_DNS` with real public values
- Put the backend behind HTTPS at `api.<domain>`.
- Check `GET https://api.<domain>/health`. Confirm the scheduler logs run (log ingestion, pause expiry, rule sync).
- Make sure the service runs all the time and restarts on crash.

### 4. Deploy the frontend on Netlify

- Create a Netlify site from the GitHub repo, or use the logged-in Netlify CLI.
- Set site environment values:
  - `VITE_API_URL=https://api.<domain>`
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
- Deploy and open the site. Check that login and data loading work.
- In Supabase → Authentication → URL Configuration, set Site URL to the Netlify URL and add the Netlify URL to Redirect URLs.

### 5. Test with a real device

- Log in on the live site as a parent.
- Check the people, devices and DNS addresses in Router Setup.
- On one phone, set DNS to the VPS IP or add the DoH URL from the app.
- Run `nslookup` or open a site on that phone and check that queries appear in Activity.
- Pause the phone's person, confirm a blocked site fails, then Resume and confirm it works again.
- Check the audit log and the backend logs.
- Test one time limit or schedule if you use them.

### 6. Before sharing with anyone else

- Change the local AdGuard password and rotate any key that was exposed in chat.
- Keep `SUPABASE_SERVICE_ROLE_KEY` on the server only.
- Limit access to AdGuard admin (firewall, or HTTPS plus strong password).
- Check Supabase backups and log retention settings.
- Watch Groq usage; the free plan has daily limits.
- Watch hosting cost; use an always-on plan if the scheduler must run 24/7.
