# ShepherdDNS — Deployment Guide

## Overview

| Service | Platform | Cost |
|---|---|---|
| Backend API | Railway | Free tier |
| Frontend | Netlify | Free tier |
| Database + Auth | Supabase | Free tier |
| AdGuard Home | VPS with a public IP (recommended) | Free–low cost |

---

## Step 1: Supabase Setup (Database + Auth)

1. Go to https://supabase.com and create a new project.

2. In the Supabase Dashboard → SQL Editor, open `docs/supabase_setup.sql` and run it. This one file contains the schema, RLS policies, seed data, migrations 001–012 and the table grants. On a database that already has the older schema, run only `docs/migrations/012_grants.sql`.

3. Go to Project Settings → API and copy:
   - **Project URL** → `SUPABASE_URL`
   - **anon public key** → `SUPABASE_ANON_KEY`
   - **service_role key** → `SUPABASE_SERVICE_ROLE_KEY` (keep secret!)

4. In Authentication → URL Configuration:
   - Set Site URL to your frontend URL (e.g. `https://shepherddns.netlify.app`)
   - Add `https://shepherddns.netlify.app/**` (and `http://localhost:5174/**` for local tests) to Redirect URLs
   - In Authentication → Providers, enable Email

---

## Step 2: AdGuard Home Setup

### Option A: Docker locally (development)
```bash
cd infra
docker-compose up -d
# Visit http://localhost:3001 for AdGuard setup wizard
# Set username and password → add to backend/.env
```

### Option B: VPS (recommended for production)

AdGuard Home must answer DNS queries on port 53 (UDP and TCP), or serve DNS-over-HTTPS/TLS. Railway and most web app hosts do not expose UDP port 53, so use a small VPS with a public IP.

1. Create an Ubuntu VPS with a public IPv4 address.
2. Install Docker and run AdGuard Home (use `infra/docker-compose.yml`, or the AdGuard Home installer).
3. Open these ports in the VPS firewall: 53/udp and 53/tcp for DNS, 80/tcp and 443/tcp for HTTPS (DoH and the backend API), and 853/tcp if you want DoT.
4. Keep the AdGuard admin port 3000 off the public internet. Run the backend on the same VPS (or a private network) and set `ADGUARD_URL=http://127.0.0.1:3000`.
5. Set a strong AdGuard password. Do not reuse the local test password.

**Important:** After AdGuard setup, go to Settings → Filters and enable safe browsing. Enable safe search under Settings → DNS Blocklists.

---

## Step 3: Backend (Railway or the same VPS)

Railway works only if the backend can reach `ADGUARD_URL` over the internet. The simple setup is to run the backend on the same VPS as AdGuard Home with Docker (`backend/Dockerfile`), so `ADGUARD_URL=http://127.0.0.1:3000` stays private.

1. Push your code to GitHub.

2. For Railway: go to https://railway.app → New Project → Deploy from GitHub Repo → select your repo → set the root directory to `backend/` (Railway reads `backend/railway.toml`). For a VPS: build and run `backend/Dockerfile`.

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
GROQ_API_KEY=<your Groq key>
GROQ_BASE_URL=https://api.groq.com/openai/v1
GROQ_MODEL=openai/gpt-oss-120b
JWT_SECRET=<generate: openssl rand -hex 32>
CORS_ORIGINS=https://shepherddns.netlify.app
DNS_BASE_DOMAIN=dns.yourdomain.com
PRIMARY_DNS=<public AdGuard IP or hostname>
SECONDARY_DNS=<second public DNS address, or same as primary>
AI_AUTO_BLOCK_HIGH_RISK=true
DEFAULT_DNS_LOG_RETENTION_DAYS=7
```

`DNS_BASE_DOMAIN`, `PRIMARY_DNS` and `SECONDARY_DNS` are shown in the app's Router Setup page. Set them to your real public DNS addresses before you give the app to your family.

4. Railway will auto-deploy on every push to main.

5. Note your Railway backend URL (e.g. `https://shepherddns-api.railway.app`).

---

## Step 4: Frontend on Netlify

1. Go to https://netlify.com → Add new site → Import from Git → select your repo.

2. Netlify reads `netlify.toml` from the repo root. It sets base directory `frontend`, build command `npm run build` and publish directory `dist`. Leave the base directory blank in the site settings.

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
3. Set Primary DNS to the public IP or domain shown in Settings → DNS Setup. If you have one DNS server, use the same address for Secondary DNS.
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
# Fill in .env with your Supabase and Groq keys
# Set ADGUARD_URL=http://localhost:3000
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
| Groq | Free plan (no card). Only called for unknown domains. Default model `openai/gpt-oss-120b`: 30 requests/min, 1,000 requests/day, 200,000 tokens/day |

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
