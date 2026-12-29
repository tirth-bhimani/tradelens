# TradeLens Monorepo

TradeLens is a behavioral analytics and rule backtesting platform for traders.

## Architecture

- **`apps/web`**: Next.js 16 (App Router, React, Tailwind CSS, TypeScript) user interface.
- **`services/analytics`**: FastAPI Python microservice performing deterministic FIFO trade pairing, Indian market statutory charges, behavioral leak analytics, and rule replay simulations.
- **`docker-compose.yml`**: Local PostgreSQL 16 database for local development.

## Deployment

Read [Production security and migration steps](SECURITY.md) before using client data.
The web app requires Supabase Auth, Storage and the numbered database migrations.
A standalone PostgreSQL container supplies only the database engine.

## Getting Started

### 1. Prerequisites
- Node.js 24 and npm 11
- Python 3.11+
- Docker & Docker Compose (optional, for local PostgreSQL)

### 2. Frontend Setup

Use `.env.example` as a template for `apps/web/.env.local` and the analytics environment.
Provide a real Supabase project URL and public key. Use a separate project for development.
Generate a random service key and set it on both servers.
```bash
# Install dependencies from root
npm ci

# Start Next.js development server
npm run dev
# App will be accessible at http://localhost:3000
```

### 3. Backend Analytics Setup
```bash
# Navigate to analytics service
cd services/analytics

# Create virtual environment
python -m venv .venv

# Activate virtual environment (Windows PowerShell)
.\.venv\Scripts\Activate.ps1

# Install package with dependencies
pip install -e ".[dev]"

# Start FastAPI server
uvicorn app.main:app --reload --port 8000
# Set the same ANALYTICS_SERVICE_KEY on both servers before starting them.
# Health status at http://localhost:8000/healthz
```

### 4. Running Tests
```bash
# Frontend tests
npm test

# Backend tests
cd services/analytics
python -m pytest -q
```
