#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════
# ShepherdDNS — Local Development Quick Start
# Usage: chmod +x setup.sh && ./setup.sh
# ══════════════════════════════════════════════════════════════

set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

echo ""
echo -e "${BLUE}╔══════════════════════════════════════╗${NC}"
echo -e "${BLUE}║  ShepherdDNS — Local Setup            ║${NC}"
echo -e "${BLUE}╚══════════════════════════════════════╝${NC}"
echo ""

# ── Check dependencies ─────────────────────────────────────────
echo -e "${YELLOW}Checking dependencies...${NC}"

if ! command -v node &> /dev/null; then
  echo -e "${RED}✗ Node.js not found. Install from https://nodejs.org (v22+)${NC}"
  exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 22 ]; then
  echo -e "${RED}✗ Node.js v22+ required (v22 LTS or newer). Found: $(node -v)${NC}"
  exit 1
fi

echo -e "${GREEN}✓ Node.js $(node -v)${NC}"

if ! command -v docker &> /dev/null; then
  echo -e "${YELLOW}⚠ Docker not found — skipping AdGuard Home setup${NC}"
  echo -e "  Install Docker to run AdGuard Home locally: https://docker.com"
  SKIP_DOCKER=true
fi

if [ "$SKIP_DOCKER" != "true" ]; then
  echo -e "${GREEN}✓ Docker found${NC}"
fi

echo ""

# ── Set up backend ─────────────────────────────────────────────
echo -e "${YELLOW}Setting up backend...${NC}"
cd backend

if [ ! -f .env ]; then
  cp .env.example .env
  echo -e "${GREEN}✓ Created backend/.env from .env.example${NC}"
  echo -e "${YELLOW}  → Open backend/.env and fill in your Supabase and OpenAI keys${NC}"
else
  echo -e "${GREEN}✓ backend/.env already exists${NC}"
fi

npm install --silent
echo -e "${GREEN}✓ Backend dependencies installed${NC}"
cd ..

# ── Set up frontend ────────────────────────────────────────────
echo -e "${YELLOW}Setting up frontend...${NC}"
cd frontend

if [ ! -f .env ]; then
  cp .env.example .env
  echo -e "${GREEN}✓ Created frontend/.env from .env.example${NC}"
  echo -e "${YELLOW}  → Open frontend/.env and fill in your Supabase keys${NC}"
else
  echo -e "${GREEN}✓ frontend/.env already exists${NC}"
fi

npm install --silent
echo -e "${GREEN}✓ Frontend dependencies installed${NC}"
cd ..

# ── Start AdGuard Home ─────────────────────────────────────────
if [ "$SKIP_DOCKER" != "true" ]; then
  echo ""
  echo -e "${YELLOW}Starting AdGuard Home...${NC}"
  cd infra

  # Create required directories
  mkdir -p adguard/work adguard/conf

  # Copy default config if not already set up
  if [ ! -f adguard/conf/AdGuardHome.yaml ]; then
    cp adguard/AdGuardHome.yaml adguard/conf/AdGuardHome.yaml
    echo -e "${GREEN}✓ AdGuard default config copied${NC}"
  fi

  docker-compose up -d adguard
  echo -e "${GREEN}✓ AdGuard Home started${NC}"
  echo -e "${YELLOW}  → Complete setup at: http://localhost:3001${NC}"
  echo -e "${YELLOW}  → Set username/password, then update ADGUARD_USERNAME and ADGUARD_PASSWORD in backend/.env${NC}"
  cd ..
fi

# ── Database setup reminder ────────────────────────────────────
echo ""
echo -e "${YELLOW}Database setup (Supabase):${NC}"
echo -e "  1. Create project at https://supabase.com"
echo -e "  2. Run docs/schema.sql in the SQL editor"
echo -e "  3. Run docs/rls.sql"
echo -e "  4. Run docs/seed.sql"
echo -e "  5. Copy keys to backend/.env and frontend/.env"

# ── Done ───────────────────────────────────────────────────────
echo ""
echo -e "${BLUE}══════════════════════════════════════════${NC}"
echo -e "${GREEN}Setup complete!${NC}"
echo ""
echo -e "After filling in your .env files, start the dev servers:"
echo ""
echo -e "  ${BLUE}Terminal 1 — Backend:${NC}"
echo -e "  cd backend && npm run dev"
echo ""
echo -e "  ${BLUE}Terminal 2 — Frontend:${NC}"
echo -e "  cd frontend && npm run dev"
echo ""
echo -e "  ${BLUE}Dashboard:${NC} http://localhost:5173"
echo -e "  ${BLUE}API:${NC}       http://localhost:4000"
if [ "$SKIP_DOCKER" != "true" ]; then
  echo -e "  ${BLUE}AdGuard:${NC}   http://localhost:3001"
fi
echo ""
echo -e "See ${BLUE}docs/deployment.md${NC} for production deployment guide."
echo -e "${BLUE}══════════════════════════════════════════${NC}"
