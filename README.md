# PhotoShareShare (ERB-BackEnd)

A modernized, security-hardened photography sharing & EXIF metadata platform built with **Node.js 22**, **TypeScript**, **Express 5**, **MongoDB**, **EJS**, **Zod**, and **Sharp**.

## Key Features & Security Highlights

- **Strict TypeScript + Express 5 + Modular Architecture**: `routes → controllers → services → repositories` with Zod schema validation and centralized error handling.
- **Zero-Vulnerability Dependencies**: Audited with `npm audit` (0 vulnerabilities).
- **Strong Authentication & Session Security**: Node.js `crypto.scrypt` password hashing with constant-time verification, session regeneration on login, full session destruction on logout, and persistent MongoDB session storage (`connect-mongo`).
- **OWASP Defense-in-Depth**:
  - Strict Content-Security-Policy (no inline scripts/handlers) & security headers via `helmet`
  - Global & auth-endpoint rate limiting via `express-rate-limit`
  - Double-submit cookie CSRF protection (`csrf-csrf`) on all state-changing routes
  - Magic-bytes image verification (`file-type`) + `sharp` WebP re-encoding with UUID filenames
  - Safe authenticated media delivery via `res.sendFile(..., { root, dotfiles: 'deny' })`
  - Strict ownership enforcement on profile updates, account deletion (`DELETE /users/me`), and photo deletion (`DELETE /api/photos/:id`)

## Quick Start (Local)

```bash
cd final-proj
cp .env.example .env
npm install
npm run dev
```

## Build & Test

```bash
cd final-proj
npm run typecheck
npm run build
npm test
```

## Docker Compose (App + MongoDB 7)

```bash
cd final-proj
docker compose up --build
```
