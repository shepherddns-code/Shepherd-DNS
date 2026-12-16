# ShepherdDNS — Go-Live Plan

Status on Dec 16, 2026: **live on the free PC setup.** The app is on Netlify, and the PC serves the API and DNS-over-HTTPS through a free Tailscale Funnel. Plain DNS works on the home network. No monthly cost.

## Live now

| Part | Address / place |
|---|---|
| Frontend | https://shepherddns-612.netlify.app (Netlify site `shepherddns-612`, id `f816128c-c302-43dc-8e21-548a0541b8a6`) |
| API | `https://michael.tailfc0cb4.ts.net:10000/api` → `http://127.0.0.1:4000/api` |
| DoH | `https://michael.tailfc0cb4.ts.net:10000/dns-query` (device URL adds `/<client_id>`) |
| Home LAN DNS | `192.168.86.44` (PC Ethernet IP; AdGuard Home port 53) |
| AdGuard HTTPS | `https://127.0.0.1:4443/dns-query`, self-signed cert in `C:/Users/micha/AdGuardHome/AdGuardHome/tls/` |
| Database and auth | Supabase project `nrvxekduqvgnuogpbokj` |
| AI | Groq `openai/gpt-oss-120b`, on |
| Tunnel | Tailscale Funnel on port 10000 only (`/api`, `/dns-query`); existing Serve entries on ports 443 and 8443 were not changed |
| Netlify site env | `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` set in the site |

Checks made: public DoH answers DNS queries on both the family path and a device path; AdGuard query log shows `client_id` from the device DoH path; API `/api` returns Fastify responses; CORS allows the Netlify origin; `/` and `/login.html` on the tunnel return 404, so the AdGuard admin page is not public; `health` and SPA route on Netlify return 200; backend build plus 152 tests pass; frontend build passes.

## Remaining steps

1. **Supabase auth URLs (manual, in Supabase dashboard).** Authentication → URL Configuration: set Site URL to `https://shepherddns-612.netlify.app` and add `https://shepherddns-612.netlify.app/**` to Redirect URLs. Keep `http://localhost:5174/**` for local work.
2. **Test the live site and one real device.** Open the Netlify URL, log in, and check People, Devices, and Settings → DNS Setup. On a phone or laptop, use a DoH client/profile with the family or device DoH URL. Android Private DNS (DoT) will not work because DoT is not exposed through the tunnel. On home Wi-Fi, set the router DNS to `192.168.86.44` (and reserve that IP for the PC on the router).
3. **Auto-start after a PC reboot (not done yet).** Tailscale runs as an Automatic Windows service. AdGuard Home and the backend are running as normal processes now. After a reboot, start `AdGuardHome.exe` and the backend (`cd shepherddns/backend && npm start`). Add Task Scheduler entries or Windows services if you want them to start by themselves.
4. **Change the local AdGuard password.** The old one was posted in chat. Use a new strong password in AdGuard Home, then update `ADGUARD_PASSWORD` in `shepherddns/backend/.env` and restart the backend.
5. **Keep the backend running.** It is currently started from the Freebuff background process. For a permanent setup, run `npm start` from a non-Freebuff window or as a Windows service.
6. **Redeploy the frontend after changes.** From `shepherddns/frontend`: `VITE_API_URL=https://michael.tailfc0cb4.ts.net:10000 npm run build`, then `netlify deploy --prod --dir=dist --site f816128c-c302-43dc-8e21-548a0541b8a6`. Or connect the GitHub repo in Netlify.
7. **Optional later:** buy a domain (about $5–12/year) and use Cloudflare Tunnel or a VPS to drop the `:10000` port and DoT limits. Tailscale Funnel is beta and has non-configurable bandwidth limits.
