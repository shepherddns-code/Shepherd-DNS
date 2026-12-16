# ShepherdDNS — Deployment Guide

## Overview

| Service | Platform | Cost |
|---|---|---|
| Backend API | Railway | Free tier |
| Frontend | Netlify | Free tier |
| Database + Auth | Supabase | Free tier |
| AdGuard Home | Railway (separate service) or local VPS | Free |

---

## Step 1: Supabase Setup (Database + Auth)

1. Go to https://supabase.com and create a new project.

2. In the Supabase Dashboard → SQL Editor, run these files in order:
   - `docs/schema.sql`
   - `docs/rls.sql`
   - `docs/seed.sql`

3. Go to Project Settings → API and copy:
   - **Project URL** → `SUPABASE_URL`
   - **anon public key** → `SUPABASE_ANON_KEY`
   - **service_role key** → `SUPABASE_SERVICE_ROLE_KEY` (keep secret!)

4. In Authentication → Settings:
   - Enable email/password sign-in
   - Set your Site URL to your frontend domain (e.g. `https://your-app.netlify.app`)

---

## Step 2: AdGuard Home Setup

### Option A: Docker locally (development)
```bash
cd infra
docker-compose up -d
# Visit http://localhost:3001 for AdGuard setup wizard
# Set username and password → add to backend/.env
```

### Option B: Railway (production)

1. In Railway, create a new service from Docker image: `adguard/adguardhome`
2. Set environment variable: `AGH_ARGS=--no-check-update`
3. Expose ports: 3000 (web UI), 53 (DNS — TCP+UDP)
4. Complete the AdGuard setup wizard at your Railway domain
5. Note your AdGuard URL, username, and password

### Option C: VPS (most control)
```bash
# On your VPS (Ubuntu 22.04)
apt update && apt install docker.io docker-compose -y
mkdir -p /opt/shepherddns
cd /opt/shepherddns
# Copy infra/docker-compose.yml here
docker-compose up -d adguard
```

**Important:** After AdGuard setup, go to Settings → Filters and enable safe browsing. Enable safe search under Settings → DNS Blocklists.

---

## Step 3: Backend on Railway

1. Push your code to GitHub.

2. Go to https://railway.app → New Project → Deploy from GitHub Repo → select your repo → `backend/` directory.

3. Add these environment variables in Railway dashboard:
```
NODE_ENV=production
PORT=4000
HOST=0.0.0.0
SUPABASE_URL=<from step 1>
SUPABASE_ANON_KEY=<from step 1>
SUPABASE_SERVICE_ROLE_KEY=<from step 1>
ADGUARD_URL=<your adguard URL>
ADGUARD_USERNAME=<your adguard username>
ADGUARD_PASSWORD=<your adguard password>
OPENAI_API_KEY=sk-your-key-here
OPENAI_MODEL=gpt-4o-mini
JWT_SECRET=<generate: openssl rand -hex 32>
CORS_ORIGINS=https://your-app.netlify.app
AI_AUTO_BLOCK_HIGH_RISK=true
DEFAULT_DNS_LOG_RETENTION_DAYS=7
```

4. Railway will auto-deploy on every push to main.

5. Note your Railway backend URL (e.g. `https://shepherddns-api.railway.app`).

---

## Step 4: Frontend on Netlify

1. Go to https://netlify.com → Add new site → Import from Git → select your repo.

2. Set build settings:
   - Base directory: `frontend`
   - Build command: `npm run build`
   - Publish directory: `frontend/dist`

3. Add environment variables:
```
VITE_API_URL=https://shepherddns-api.railway.app
VITE_SUPABASE_URL=<from step 1>
VITE_SUPABASE_ANON_KEY=<from step 1>
```

4. Deploy. Note your Netlify URL.

5. Go back to Supabase → Authentication → Settings → Site URL → set to your Netlify URL.

6. Go back to Railway backend → update `CORS_ORIGINS` to your Netlify URL.

---

## Step 5: Configure Router DNS

Once everything is deployed, go to your ShepherdDNS dashboard → Settings → DNS Setup to get your family's DNS addresses. Then:

1. Log in to your router admin panel.
2. Find DNS settings (usually under WAN or Advanced → DNS).
3. Set Primary DNS to your AdGuard Home IP/domain.
4. Save and restart.

All devices on your home network will now use ShepherdDNS.

---

## Step 6: Test

1. Visit your Netlify URL and create your family account.
2. Complete the setup wizard.
3. Add a test device.
4. In Settings → DNS Setup, copy your DNS addresses.
5. Test DNS resolution with: `nslookup google.com <your-dns-ip>`
6. In ShepherdDNS → AdGuard → Force Sync.
7. Check Activity Log for DNS queries.

---

## Local Development

```bash
# 1. Clone repo
git clone https://github.com/yourname/shepherddns
cd shepherddns

# 2. Start AdGuard
cd infra && docker-compose up -d && cd ..

# 3. Set up backend
cd backend
cp .env.example .env
# Fill in .env with your Supabase and OpenAI keys
# Set ADGUARD_URL=http://localhost:3001
npm install
npm run dev   # starts on :4000

# 4. Set up frontend (new terminal)
cd frontend
cp .env.example .env
# Set VITE_API_URL=http://localhost:4000
npm install
npm run dev   # starts on :5173

# 5. Visit http://localhost:5173
```

---

## Keeping Costs at $0

| What | How |
|---|---|
| Railway free tier | 500 hours/month free (enough for 1 service 24/7) |
| Netlify free tier | 100GB bandwidth, 300 build minutes/month |
| Supabase free tier | 500MB DB, 2GB bandwidth, 50k auth users |
| OpenAI | Only called for unknown domains. With gpt-4o-mini, 1000 classifications ≈ $0.10 |

When you get your first paying family, upgrade Railway to a paid plan ($5/mo) for always-on deployment.

---

## Security Checklist

- [ ] `SUPABASE_SERVICE_ROLE_KEY` is server-side only, never in frontend env
- [ ] AdGuard admin panel is not publicly accessible (IP-restricted or behind auth)
- [ ] All secrets are in environment variables, never in code
- [ ] HTTPS everywhere (Netlify and Railway handle this automatically)
- [ ] Rate limiting enabled on backend (`RATE_LIMIT_MAX=100`)
- [ ] RLS enabled on all Supabase tables (`docs/rls.sql` applied)
- [ ] Audit log is recording parent actions
- [ ] DNS logs auto-delete after retention period

---

## Scaling Later

When you have multiple families:
1. Move AdGuard to a dedicated VPS or Fly.io for lower latency
2. Consider PowerDNS or CoreDNS for better multi-tenant DNS isolation
3. Enable Stripe billing using the `subscriptions` table
4. Add Railway autoscaling or move to Fly.io with multiple replicas
