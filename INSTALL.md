# ShepherdDNS — Installation Guide

Complete setup instructions from zero to a running family DNS filter.

**Estimated time:** 45–90 minutes for a first-time install.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Part 1 — Local Development](#part-1--local-development)
3. [Part 2 — Cloud Deployment (Railway + Netlify, free)](#part-2--cloud-deployment)
4. [Part 3 — VPS Self-Hosted (recommended for production)](#part-3--vps-self-hosted)
5. [Part 4 — First 30 Minutes After Install](#part-4--first-30-minutes-after-install)
6. [Troubleshooting](#troubleshooting)
7. [Running Tests](#running-tests)
8. [Updating](#updating)
9. [Security Checklist](#security-checklist)
10. [What to Build Next](#what-to-build-next)

---

## Prerequisites

Install these before you start:

| Tool | Why | Download |
|---|---|---|
| Node.js 22+ | Backend and frontend | https://nodejs.org (v22 LTS or v26; tested on v22) |
| Docker Desktop | Runs AdGuard Home locally | https://docker.com/products/docker-desktop |
| Git | Version control | https://git-scm.com |

Create accounts at:

| Service | Why it's needed | Link |
|---|---|---|
| **Supabase** (free) | Database + authentication | https://supabase.com |
| **Groq** (free) | AI service classification | https://console.groq.com |
| **GitHub** | Code hosting + CI/CD | https://github.com |

**Verify Node.js is installed:**
```bash
node --version   # must show v22.x.x or higher
npm --version    # must show 10.x.x or higher
```

**Verify Docker is running:**
```bash
docker --version       # must show Docker version 24+
docker ps              # must not show an error
```

---

## Part 1 — Local Development

### 1.1 Extract the project

```bash
# Extract the archive
tar -xzf shepherddns-complete.tar.gz
cd shepherddns

# Make the setup script executable
chmod +x setup.sh

# Run it — installs dependencies, creates .env files, starts AdGuard
./setup.sh
```

The script checks for Node.js and Docker, installs npm packages in both
`backend/` and `frontend/`, creates `.env` files from the examples, and
starts AdGuard Home in Docker.

---

### 1.2 Complete AdGuard Home first-run wizard

AdGuard Home is your DNS engine. It needs one-time setup.

1. Open **http://localhost:3001** in your browser
2. Click **Get Started**
3. **Admin Web Interface** step: leave port as **3000**, click Next
4. **DNS Server** step: leave port as **53**, click Next
5. Set a **username** and **password** — write these down
6. Click **Open Dashboard** to confirm it works

Now add those credentials to your backend config:

```bash
# Open the backend env file in your text editor
nano backend/.env
# OR: code backend/.env  (VS Code)
# OR: open -e backend/.env  (Mac TextEdit)
```

Find and update:
```
ADGUARD_USERNAME=admin          ← replace with your username
ADGUARD_PASSWORD=changeme       ← replace with your password
```

---

### 1.3 Set up Supabase

#### Create the project

1. Go to https://supabase.com and sign in
2. Click **New project**
3. Name it `shepherddns`, choose the region closest to you
4. Set a strong database password (save it somewhere safe)
5. Click **Create new project** — takes about 2 minutes

#### Copy your API keys

When the project is ready, go to **Settings → API** in the Supabase dashboard.

Copy these values into `backend/.env`:

```
SUPABASE_URL=https://YOUR-PROJECT-ID.supabase.co
SUPABASE_ANON_KEY=eyJhbGci...   (the "anon public" key)
SUPABASE_SERVICE_ROLE_KEY=eyJhbGci...   (the "service_role secret" key)
```

Also copy `SUPABASE_URL` and the anon key into `frontend/.env`:

```
VITE_SUPABASE_URL=https://YOUR-PROJECT-ID.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGci...
```

> ⚠️  The `service_role` key bypasses all security policies.
> It must only go in `backend/.env`. Never put it in the frontend.

#### Run the database setup SQL

In the Supabase dashboard, click **SQL Editor** in the left sidebar.

**Fast way:** open `docs/supabase_setup.sql`, copy all of it, paste it into one query, and click **Run**. That file has steps 1–13 below in the correct order. It is for a new project.

Or run each file below in a separate query, in this exact order:

| Step | File | What it does |
|---|---|---|
| 1 | `docs/schema.sql` | Creates all base tables, indexes, and triggers |
| 2 | `docs/rls.sql` | Adds Row Level Security to every table |
| 3 | `docs/seed.sql` | Seeds 40+ global services with domain patterns |
| 4 | `docs/migrations/001_initial_schema.sql` | Sets up migration tracking |
| 5 | `docs/migrations/004_tenant_dns_config.sql` | Adds per-tenant DNS config columns |
| 6 | `docs/migrations/005_dedupe_unique_keys.sql` | Adds unique keys for DNS logs and the review queue (removes duplicate rows) |
| 7 | `docs/migrations/006_tenant_settings.sql` | Adds the per-family AI settings columns |
| 8 | `docs/migrations/007_reward_expiry.sql` | Adds Reward Mode expiry and rule-restore columns |
| 9 | `docs/migrations/008_time_limits.sql` | Adds daily time limits and usage tracking tables with RLS |
| 10 | `docs/migrations/009_time_limit_people.sql` | Adds family-member targets for shared daily limits |
| 11 | `docs/migrations/010_pending_review_queue_unique.sql` | Makes the review queue title key apply to pending items only |
| 12 | `docs/migrations/011_internet_pauses.sql` | Adds temporary internet pauses for a device or family member |
| 13 | `docs/migrations/012_grants.sql` | Grants table access to the Supabase API roles (fixes "permission denied for table") |

For each file: click **New query**, paste the entire file contents, click **Run**.
You should see "Success" after each one.

**Verify:** Click **Table Editor** — you should see tables like `tenants`,
`devices`, `services`, `dns_queries`, etc.

---

### 1.4 Configure email auth (for password reset to work)

1. In Supabase → **Authentication → URL Configuration**
2. Set **Site URL** to: `http://localhost:5173`
3. Under **Redirect URLs**, click **Add URL** and add both:
   - `http://localhost:5173/verify-email`
   - `http://localhost:5173/reset-password`
4. Click **Save**

---

### 1.5 Add your Groq API key

1. Go to https://console.groq.com and sign in, or create a free account. The free plan needs no card.
2. Open **API Keys** at https://console.groq.com/keys
3. Click **Create API Key**, name it `shepherddns-dev`, and copy the key (it starts with `gsk_`)
4. In `backend/.env`:
   ```
   GROQ_API_KEY=gsk-your-key-here
   GROQ_BASE_URL=https://api.groq.com/openai/v1
   ```

> **Free plan:** The default model is `openai/gpt-oss-120b` (set `GROQ_MODEL` to change it).
> The Groq free plan allows 30 requests per minute, 1,000 requests per day, and
> 200,000 tokens per day for this model. AI only runs on domains it can't match to the
> 40+ pre-seeded services. The AI worker waits and retries when it gets a 429 rate-limit error.

---

### 1.6 Generate a JWT secret

This is a random string used to sign internal tokens. Generate one:

```bash
# Mac / Linux:
openssl rand -hex 32

# Windows (PowerShell):
[Convert]::ToBase64String((1..32 | ForEach-Object { [byte](Get-Random -Max 256) }))
```

Add the output to `backend/.env`:
```
JWT_SECRET=paste-your-generated-value-here
```

---

### 1.7 Review your final .env files

**`backend/.env`** should look like this (with your real values):

```env
NODE_ENV=development
PORT=4000
HOST=0.0.0.0

SUPABASE_URL=https://abcdefgh.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

ADGUARD_URL=http://localhost:3001
ADGUARD_USERNAME=admin
ADGUARD_PASSWORD=your-adguard-password

GROQ_API_KEY=gsk-...
GROQ_BASE_URL=https://api.groq.com/openai/v1

JWT_SECRET=a1b2c3d4e5f6...32-hex-chars...

CORS_ORIGINS=http://localhost:5173

AI_AUTO_BLOCK_HIGH_RISK=true
DEFAULT_DNS_LOG_RETENTION_DAYS=7
DEFAULT_AUDIT_LOG_RETENTION_DAYS=180
```

**`frontend/.env`**:
```env
VITE_API_URL=http://localhost:4000
VITE_SUPABASE_URL=https://abcdefgh.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

---

### 1.8 Start the development servers

Open two terminal windows (keep both running):

**Terminal 1 — Backend:**
```bash
cd shepherddns/backend
npm run dev
```
You should see: `ShepherdDNS backend started { port: 4000, host: '0.0.0.0' }`

**Terminal 2 — Frontend:**
```bash
cd shepherddns/frontend
npm run dev
```
You should see: `Local:   http://localhost:5173/`

---

### 1.9 Create your first account

1. Open **http://localhost:5173** in your browser
2. Click **Create family account**
3. Fill in your name, family name, email, and a password (8+ characters)
4. Click **Create Account**
5. On the success screen, click **Go to Sign In** and sign in
   - No confirmation email is sent. The account is active immediately.
6. Complete the 4-step Setup Wizard:
   - Step 1: Family name, timezone, protection style (choose Balanced to start)
   - Step 2: Add family members (add yourself as Parent, add children with age ranges)
   - Step 3: Add rooms (Family Room, Kids Room — optional but helpful)
   - Step 4: Review what will be set up, click Finish
7. You'll land on the Overview dashboard

---

### 1.10 Test DNS filtering is working

The fastest way to test locally is to point your own computer's DNS to the
local AdGuard instance.

**Mac:**
1. System Settings → Network → your Wi-Fi → Details → DNS
2. Click **+** and add `127.0.0.1`
3. Move it to the top of the list → OK → Apply

**Windows:**
1. Settings → Network & Internet → your connection → DNS server assignment → Edit
2. Manual → IPv4 on → Preferred DNS: `127.0.0.1` → Save

**Verify it worked:**
1. In the ShepherdDNS dashboard → Settings → DNS Engine → click **Force sync now**
2. Browse to a few websites (google.com, youtube.com, etc.)
3. Go to **Activity Log** — you should see DNS queries appearing within 30 seconds

If you see requests in the Activity Log, ShepherdDNS is working.

---

## Part 2 — Cloud Deployment

Deploy on Railway (backend + AdGuard) and Netlify (frontend) for free.

### 2.1 Push code to GitHub

```bash
cd shepherddns
git init
git add .
git commit -m "Initial ShepherdDNS"

# Create a new private repo at github.com/new named "shepherddns"
# then run:
git remote add origin https://github.com/YOUR-USERNAME/shepherddns.git
git branch -M main
git push -u origin main
```

---

### 2.2 Deploy AdGuard Home on Railway

1. Go to https://railway.app → **New Project** → **Deploy a Docker Image**
2. Image name: `adguard/adguardhome:latest`
3. After it appears in the project, click the service → **Variables** → Add:
   ```
   AGH_ARGS=--no-check-update
   ```
4. Click **Settings → Networking**:
   - Click **Add port** → enter `3000` → click **Generate Domain**
     (this gives you the AdGuard web admin URL)
   - Click **Add port** → enter `53` → click **Add TCP Proxy**
     (this gives you a `hostname:port` for DNS — note it down)
5. Click **Deploy** and wait for it to go green
6. Visit the Railway domain for port 3000 and complete the AdGuard setup wizard
   (same as Step 1.2 — set a username and password)
7. Save the **TCP proxy hostname and port** for port 53 — this is your DNS server

> **Note on Railway TCP proxies:** Railway gives you a `hostname:PORT` not a
> plain IP for TCP services. Most routers expect a plain IP for DNS.
> If your router requires a plain IP, use Part 3 (VPS) instead — it's only $6/month
> and gives you a real static IP.

---

### 2.3 Deploy the Backend on Railway

1. In your Railway project → **New Service** → **Deploy from GitHub**
2. Select your `shepherddns` repository
3. When asked for the root directory: type `backend`
4. Railway will detect `railway.toml` automatically
5. Click **Variables** and add all of these:

```
NODE_ENV=production
PORT=4000
HOST=0.0.0.0
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
ADGUARD_URL=https://your-adguard.up.railway.app
ADGUARD_USERNAME=your-adguard-username
ADGUARD_PASSWORD=your-adguard-password
GROQ_API_KEY=gsk-your-key
GROQ_BASE_URL=https://api.groq.com/openai/v1
JWT_SECRET=your-32-char-secret
CORS_ORIGINS=https://your-app.netlify.app
AI_AUTO_BLOCK_HIGH_RISK=true
DEFAULT_DNS_LOG_RETENTION_DAYS=7
DNS_BASE_DOMAIN=your-railway-domain.up.railway.app
PRIMARY_DNS=your-tcp-proxy-host
SECONDARY_DNS=your-tcp-proxy-host
```

6. Click **Deploy** → wait for the health check `/health` to return 200
7. Click **Settings → Networking → Generate Domain** to get your API URL
   (looks like `https://shepherddns-api-production.up.railway.app`)

---

### 2.4 Deploy the Frontend on Netlify

1. Go to https://app.netlify.com → **Add new site** → **Import an existing project**
2. Connect GitHub → choose your `shepherddns` repo
3. Build settings:
   - **Base directory:** `frontend`
   - **Build command:** `npm run build`
   - **Publish directory:** `frontend/dist`
4. Click **Add environment variables** and add:
   ```
   VITE_API_URL=https://shepherddns-api-production.up.railway.app
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
5. Click **Deploy site**
6. When it finishes, note your Netlify URL (e.g. `https://your-app.netlify.app`)

---

### 2.5 Update redirect URLs for production auth

**In Supabase → Authentication → URL Configuration:**

1. Change Site URL to: `https://your-app.netlify.app`
2. Add to Redirect URLs:
   - `https://your-app.netlify.app/verify-email`
   - `https://your-app.netlify.app/reset-password`
3. Save

**In Railway Backend → Variables:**
```
CORS_ORIGINS=https://your-app.netlify.app
```
(Railway auto-redeploys when variables change)

---

## Part 3 — VPS Self-Hosted

A $6/month VPS gives you a real static IP address for DNS — the cleanest
production setup. Recommended if you want real families using ShepherdDNS.

**Recommended providers:**
- Hetzner CX11 (~€4/month) — best value in Europe
- DigitalOcean Basic Droplet ($6/month) — great US/global coverage
- Vultr ($6/month) — good global options
- Linode/Akamai ($5/month)

**Requirements:** Ubuntu 22.04 LTS, 1GB RAM (2GB recommended), static IP.

---

### 3.1 Provision the server

```bash
# SSH into your new VPS
ssh root@YOUR_VPS_IP

# Update and install dependencies
apt update && apt upgrade -y
apt install -y docker.io docker-compose git curl ufw

# Start Docker on boot
systemctl enable docker
systemctl start docker

# Set up basic firewall
ufw default deny incoming
ufw default allow outgoing
ufw allow ssh
ufw allow 53/tcp
ufw allow 53/udp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 853/tcp      # DNS-over-TLS (optional)
```

---

### 3.2 Clone and configure

```bash
# Clone your repo
git clone https://github.com/YOUR-USERNAME/shepherddns.git /opt/shepherddns
cd /opt/shepherddns

# Create and edit the env file
cp backend/.env.example backend/.env
nano backend/.env
```

Fill in all values. Key differences for VPS production:
```env
NODE_ENV=production
ADGUARD_URL=http://adguard:3000     ← internal Docker hostname
PRIMARY_DNS=YOUR_VPS_IP             ← your VPS public IP
SECONDARY_DNS=YOUR_VPS_IP
DNS_BASE_DOMAIN=dns.yourdomain.com  ← your domain (or VPS IP if no domain)
CORS_ORIGINS=https://your-app.netlify.app
```

Configure Caddy with your domain:
```bash
cp infra/caddy/Caddyfile ./Caddyfile
nano Caddyfile
# Replace every instance of "shepherddns.example.com" with your real domain
```

---

### 3.3 Run AdGuard first-run setup

```bash
# Temporarily allow AdGuard admin port
ufw allow 3001/tcp

# Start just AdGuard first
cd /opt/shepherddns
docker-compose -f infra/docker-compose.prod.yml up -d adguard

# Wait ~10 seconds, then visit:
# http://YOUR_VPS_IP:3001
```

Complete the AdGuard setup wizard (same steps as Part 1, Step 1.2).

After setup:
```bash
# Block the admin port from the public internet
# (Caddy will proxy it with authentication instead)
ufw delete allow 3001/tcp
```

---

### 3.4 Start everything

```bash
cd /opt/shepherddns
docker-compose -f infra/docker-compose.prod.yml up -d

# Check all services are running
docker-compose -f infra/docker-compose.prod.yml ps
```

You should see `api`, `adguard`, and `caddy` all in the `running` state.

---

### 3.5 Point a domain at your VPS (strongly recommended)

Without a domain you use the raw IP for DNS. With a domain you get:
- DoH URL per device: `https://dns.yourdomain.com/dns-query/DEVICE-TOKEN`
  (AdGuard Home matches `DEVICE-TOKEN` as the device's ClientID)
- DoT hostname per device: `DEVICE-TOKEN.dns.yourdomain.com`
  (needs a wildcard certificate for `*.dns.yourdomain.com`)
- A proper HTTPS certificate for the admin panel

Buy a domain at Cloudflare Registrar (cheapest option) and add DNS records:

```
Type  Name       Value
A     @          YOUR_VPS_IP
A     api        YOUR_VPS_IP
A     dns        YOUR_VPS_IP
A     adguard    YOUR_VPS_IP
```

Then reload Caddy:
```bash
docker exec shepherd-caddy caddy reload --config /etc/caddy/Caddyfile
```

---

### 3.6 Deploy frontend to Netlify

Follow Part 2, Steps 2.4 and 2.5, using your VPS API URL instead of a Railway URL:

```
VITE_API_URL=https://api.yourdomain.com
```

And in `backend/.env`:
```
CORS_ORIGINS=https://your-app.netlify.app
```

---

## Part 4 — First 30 Minutes After Install

Once the dashboard is up and a device or router is pointing at ShepherdDNS:

### Checklist: First 30 minutes

**1. Add family members** (5 min)
- Go to **People** → Add Person
- Add each child with their age range (Little Kid / Younger Child / Preteen / Teen)
- Add yourself and co-parent as Parents
- Assign each person a profile (Younger Child, Teen, or Parent)

**2. Add and assign devices** (10 min)
- Go to **Devices** → Add Device for each phone, tablet, computer, TV, and console
- Click **Assign** on each device and link it to a person or room
- For child devices: click the device name → **DNS Setup** tab → follow the instructions
  for that specific device type (iPhone, Android, Chromebook, etc.)

**3. Enable Bedtime Mode** (2 min)
- Go to **Schedules**
- Toggle **Bedtime Mode** on
- Default: 8:30 PM – 6:30 AM weekdays, 10 PM – 7 AM weekends
- Edit the schedule to match your family

**4. Enable School Mode** (2 min)
- Toggle **School Mode** on
- Default: 8:00 AM – 3:00 PM Monday–Friday
- Blocks games and entertainment, allows school apps

**5. Review the Rules Matrix** (5 min)
- Go to **Rules Matrix**
- Confirm TikTok, Discord, Reddit are blocked for child profiles
- Set YouTube to Schedule Only for younger children
- Adult Content and Gambling are blocked everywhere by default — leave them

**6. Test it works** (5 min)
- On a device you've configured, try visiting `tiktok.com`
- It should fail to load
- In the dashboard → **Activity Log** — you'll see the blocked request
- Settings → DNS Engine → click **Test Connection** to verify end-to-end

**7. Check back in 24–48 hours**
- Go to **Review Queue**
- AI will have identified services it didn't recognise
- Review each one: Approve, Reject, or Ignore

**8. Configure your router for whole-home coverage** (optional, 10 min)
- Settings → DNS Engine → **Open Router Setup Guide**
- Select your router brand and follow the steps
- This protects all devices automatically, even ones you haven't individually configured

---

## Troubleshooting

### "AdGuard is not reachable" in Settings

Your backend can't connect to AdGuard Home.

```bash
# Is AdGuard running?
docker ps | grep adguard

# Test locally:
curl http://localhost:3001/control/status

# Test from inside Docker (production):
docker exec shepherd-api wget -qO- http://adguard:3000/control/status
```

If AdGuard is stopped, restart it:
```bash
# Local dev:
docker-compose up -d adguard

# VPS:
docker-compose -f infra/docker-compose.prod.yml up -d adguard
```

If the URL is wrong, check `ADGUARD_URL` in `backend/.env`.
- Local dev: `http://localhost:3001`
- Docker Compose: `http://adguard:3000`

---

### "No activity in the Activity Log"

DNS queries aren't reaching AdGuard.

**Check 1 — Is the device using ShepherdDNS DNS?**
```bash
# From the device, run:
nslookup google.com YOUR_DNS_IP
# Should respond from YOUR_DNS_IP, not 8.8.8.8 or similar
```

**Check 2 — Is port 53 open?**
```bash
# From another machine:
nc -zv YOUR_DNS_IP 53
# Should say "Connection succeeded"

# On VPS:
ufw status   # should show 53/tcp and 53/udp ALLOW
```

**Check 3 — Flush DNS cache** after changing DNS settings:
```bash
# Mac:
sudo dscacheutil -flushcache && sudo killall -HUP mDNSResponder

# Windows:
ipconfig /flushdns
```

---

### "Login fails" or "can't create account"

1. Check that `SUPABASE_URL` and `SUPABASE_ANON_KEY` are correct in both `.env` files
2. Make sure you ran all 5 SQL files in order (schema → rls → seed → migration 001 → migration 004)
3. Check Supabase is enabled: Dashboard → Authentication → Providers → Email → should show Enabled
4. Open browser DevTools (F12) → Console tab for specific error messages
5. Check Supabase → Logs → Auth for server-side errors

---

### "Password reset email never arrives"

1. Check spam folder first
2. Supabase free tier: 3 auth emails per hour limit — wait a few minutes
3. Check that redirect URLs in Supabase include both `/verify-email` and `/reset-password` for your domain
4. Supabase → Logs → Auth → look for the email send attempt

---

### "Some sites still load when they should be blocked"

DNS filtering can be bypassed by:

| Bypass method | How to fix |
|---|---|
| iCloud Private Relay (iPhone/iPad) | Settings → [Your Name] → iCloud → Private Relay → turn off |
| Browser DNS-over-HTTPS (Chrome) | Settings → Privacy and Security → Security → Use secure DNS → off |
| Android Private DNS | Settings → Network → Advanced → Private DNS → Off |
| Firefox DoH | Settings → General → Network Settings → DNS over HTTPS → off |
| VPN app on the device | Remove or disable the VPN |
| Device cached DNS | Wait 5 min or flush DNS cache (see above) |

---

### "The frontend shows a blank page"

```bash
# Open browser DevTools → Console — read the error
# Common causes:

# 1. Missing env vars — check frontend/.env has all three values
cat frontend/.env

# 2. Backend not running — check it's up
curl http://localhost:4000/health
# Should return: {"status":"ok",...}

# 3. CORS error — check CORS_ORIGINS in backend/.env includes frontend URL exactly
grep CORS_ORIGINS backend/.env
```

---

### "Docker says port 53 is already in use"

On Linux, `systemd-resolved` listens on port 53 by default.

```bash
# Check what's using port 53:
sudo lsof -i :53

# If it's systemd-resolved, disable its DNS stub:
sudo nano /etc/systemd/resolved.conf
# Add/change: DNSStubListener=no
sudo systemctl restart systemd-resolved
```

---

## Running Tests

```bash
cd backend
npm test
```

Output:
```
Test Files  6 passed (6)
Tests       79 passed (79)
```

**With coverage report:**
```bash
npm run test:coverage
# Opens coverage/index.html with line-by-line coverage
```

**What the tests cover:**
- `adguard-rules.test.ts` — DNS rule translation (block/allow, wildcards, per-client)
- `domain-matching.test.ts` — Domain pattern matching (caught 2 production bugs)
- `ai-validation.test.ts` — AI response validation, confidence thresholds
- `rule-priority.test.ts` — Rule priority engine (security always overrides device rules)
- `schedule.test.ts` — Schedule active detection including overnight schedules
- `api-integration.test.ts` — API auth, validation, response shapes

---

## Updating

### Local development

```bash
git pull origin main
cd backend && npm install && npm run dev
# In another terminal:
cd frontend && npm install && npm run dev
```

### Railway (automatic)

Railway auto-deploys on every push to `main`. GitHub Actions CI runs first
(type check + tests + build). A failed CI build blocks the deploy.

### VPS

```bash
cd /opt/shepherddns
git pull origin main
docker-compose -f infra/docker-compose.prod.yml up -d --build api
```

### Database migrations

When a new `docs/migrations/NNN_*.sql` file appears:
1. Open Supabase → SQL Editor → New query
2. Paste the migration file contents
3. Click Run
4. Always run migrations in order — never skip one

---

## Security Checklist

Before pointing real family devices at your instance:

- [ ] `SUPABASE_SERVICE_ROLE_KEY` is only in `backend/.env` — never in frontend
- [ ] AdGuard admin panel is not publicly accessible on port 3001 (blocked by firewall or behind Caddy auth)
- [ ] `JWT_SECRET` is a unique random value — not copied from the example file
- [ ] AdGuard username and password are strong and unique
- [ ] VPS firewall allows only ports 22, 53 (TCP+UDP), 80, 443 (and 853 for DoT)
- [ ] Supabase RLS policies are active — ran `docs/rls.sql` successfully
- [ ] `AI_AUTO_BLOCK_HIGH_RISK=true` is set in production
- [ ] DNS log retention is set to a level you're comfortable with (default: 7 days)
- [ ] HTTPS is active on all public endpoints (Netlify and Railway handle this automatically; Caddy handles it on VPS)
- [ ] GitHub repo is set to **private** (it contains your Caddyfile with domain names)

---

## What to Build Next

ShepherdDNS runs for one family in a local or test setup. Before you use it
with real devices, read `BUILD_NOTES.md` for the open gaps. These are the next
features to build when you're ready to grow:

### 1. Stripe billing
The `subscriptions` table is in the schema, ready and waiting.
Add a `/api/billing` route, Stripe webhook handler, plan-limit middleware,
and a billing section in Settings.

Suggested tiers:
- **Free** — 1 family, basic filtering, 7-day log retention
- **Family Plus** ($9/mo) — per-device profiles, AI, schedules, 30-day logs
- **Advanced** ($15/mo) — more devices, longer retention, priority support

### 2. Invite a co-parent / multi-admin
The `role` column (`owner`, `admin`, `viewer`) is already in `user_profiles`.
Add an invitation flow: send an email, create a `user_profiles` row with
the new user's `auth_user_id` and the same `tenant_id` as the owner.

### 3. Supabase Realtime
Replace the 30-second poll in Activity Log with a live Supabase subscription:
```typescript
supabase
  .channel('dns_queries')
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dns_queries', filter: `tenant_id=eq.${tenantId}` }, handleNewQuery)
  .subscribe();
```
Also update the Review Queue badge instantly when AI detects something.

### 4. Export logs as CSV
The "Export data" button in Settings shows a placeholder.
Add a backend endpoint that streams `dns_queries` as a CSV response:
```typescript
app.get('/api/activity/export', async (req, reply) => {
  reply.header('Content-Type', 'text/csv');
  reply.header('Content-Disposition', 'attachment; filename="activity.csv"');
  // stream query results as CSV rows
});
```

### 5. Audit log viewer page
The `/api/reports/audit` endpoint already exists.
Add a page at `/audit` that shows who changed what rule, and when.
Useful for two-parent families to see each other's changes.

### 6. Dark mode
The Tailwind config uses semantic color tokens throughout.
Add `dark:` variant classes to `index.css` component layers and
a toggle in Settings that sets `document.documentElement.classList.toggle('dark')`.

### 7. Push notifications
Notify parents when a high-risk service appears on a child device,
or when a device shows bypass risk.
Integrate a service worker and a notification provider (OneSignal is free to start).

### 8. DNS-over-HTTPS endpoint
AdGuard Home serves DoH at `https://<DNS_BASE_DOMAIN>/dns-query`. It does not
serve nested paths like `/dns-query/f/.../d/...`.

ShepherdDNS shows two formats, both served by AdGuard Home:
- Family: `https://<DNS_BASE_DOMAIN>/dns-query` (clients are matched by IP).
- Device: `https://<DNS_BASE_DOMAIN>/dns-query/<CLIENT-ID>`. Each device is
  added to AdGuard Home as a persistent client with its DNS identity as the
  ClientID, so per-device rules and activity work over DoH.

For DoT, enable TLS in AdGuard Home and use a wildcard certificate for
`*.<DNS_BASE_DOMAIN>`. The device hostname is `<CLIENT-ID>.<DNS_BASE_DOMAIN>`.

If you add a DNS proxy in front of AdGuard later, keep the same
`/dns-query/<CLIENT-ID>` path so the shown URLs keep working.

### 9. PowerDNS / CoreDNS migration
When you have 10+ families, replace AdGuard with a proper multi-tenant DNS resolver.
The backend adapter at `services/adguard/client.ts` is designed to be swapped out —
all routes go through it and nothing else touches AdGuard directly.

### 10. Mobile app
The backend API is complete. A React Native or Expo app using the same
API client would give parents quick access on their phone without opening a browser.
The auth flow (JWT + Supabase) works identically from a mobile app.
