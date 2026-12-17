# BizFlow AI — Local Setup & Deployment Guide

Follow these steps to run **BizFlow AI** locally with Supabase PostgreSQL or prepare a cloud deployment on Render + Vercel.

---

## 1. Prerequisites

- **Node.js** v20+ (LTS) and `npm`
- A **Supabase PostgreSQL** project (or local PostgreSQL 15+ database)
- Git

---

## 2. Backend Setup (`backend/`)

1. Navigate to the backend directory and install dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Create `backend/.env` from `backend/.env.example`:
   ```bash
   cp .env.example .env
   ```
3. Configure `backend/.env` (**never commit `.env` to Git**):
   - `PORT=4000`
   - `NODE_ENV=development`
   - `CORS_ORIGIN=http://localhost:5173`
   - `JWT_SECRET`: Generate a random secret with at least 32 characters (e.g., `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - `DATABASE_URL`: Supabase **Transaction Pooler** URL (port `6543` with `?pgbouncer=true`). URL-encode any special characters (`@`, `#`, `$`, etc.) in the password.
   - `DIRECT_URL`: Supabase **Direct / Session Pooler** URL (port `5432`) used by Prisma migrations.
4. Generate Prisma Client and apply existing migrations (safe on existing databases):
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```
5. Verify TypeScript, build, and automated tests:
   ```bash
   npm run typecheck
   npm run build
   npm test
   ```
6. Start the backend server:
   ```bash
   npm run dev
   # Health check: http://localhost:4000/api/health
   ```

---

## 3. Frontend Setup (`frontend/`)

1. Open a new terminal in `frontend/` and install packages:
   ```bash
   cd frontend
   npm install
   ```
2. Configure environment variables (`frontend/.env.local`, Git-ignored):
   - For local full-stack development using Vite's `/api` proxy (`frontend/vite.config.ts`), leave `VITE_API_URL` empty (or unset):
     ```env
     VITE_API_URL=
     ```
   - To point directly to a remote backend, set `VITE_API_URL=https://bizflow-ai-backend-yg2x.onrender.com` (without trailing `/api`).
3. Verify lint and production build:
   ```bash
   npm run lint
   npm run build
   ```
4. Start the local dev server:
   ```bash
   npm run dev
   # Open http://localhost:5173
   ```

---

## 4. Production Deployment Summary (Render + Vercel)

- **Backend (Render Web Service)**:
  - Root Directory: `backend`
  - Build Command: `npm install && npx prisma generate && npm run build`
  - Start Command: `npm start` (`node dist/src/server.js`)
  - Environment Variables: `NODE_ENV=production`, `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` (`>= 32` chars), `CORS_ORIGIN=https://bizflow-ai-mu.vercel.app`, `JWT_EXPIRES_IN_SECONDS=604800`
- **Frontend (Vercel)**:
  - Root Directory: `frontend`
  - Build Command: `npm run build`
  - Output Directory: `dist`
  - SPA Routing: `frontend/vercel.json` rewrites `/(.*)` → `/index.html`
  - Environment Variable: `VITE_API_URL=https://bizflow-ai-backend-yg2x.onrender.com`
