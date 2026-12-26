# CloudVault — Secure S3 Object Storage Engine

**Live Demo:**   https://cloudvault-6q58.onrender.com
*(Note: The backend runs on Render's free tier—if idle for 15 minutes, the first request takes ~30–40 seconds to wake up.)*

CloudVault is a full-stack secure cloud storage application engineered to solve real-world file-upload scaling and security bottlenecks without routing binary streams through Node.js server RAM.

---

## Architecture & Engineering Highlights

* **Zero-RAM-Bottleneck Uploads (Direct-to-S3 Presigned URLs):** Clients request short-lived `PUT` presigned URLs via `@aws-sdk/client-s3` and stream files directly to S3-compatible object storage, keeping Node.js memory usage constant ($O(1)$) regardless of file size.
* **Defense-in-Depth File Verification (Magic-Byte Inspection):** After upload, the backend issues an HTTP `Range: bytes=0-4100` request to inspect the file's binary magic-byte header (`file-type`) before promoting metadata from `PENDING` to `READY`—preventing spoofed MIME types or renamed executables.
* **Stateless `HttpOnly` JWT Authentication:** Uses `HttpOnly`, `Secure`, `SameSite=None` cookies to eliminate XSS token theft while isolating every database query by authenticated `user_id`.
* **Distributed Rate Limiting (Upstash Redis):** Atomic Lua-script sliding/fixed-window rate limiting (`INCR` + `PEXPIRE`) configured with Express `trust proxy` to enforce IP-based abuse protection across distributed instances.
* **Observability & Automated Orphan Cleanup:** Structured JSON logging via `pino` / `pino-http` (with sensitive `cookie` and `authorization` headers redacted) alongside a background cleanup worker that purges abandoned `PENDING` S3 uploads.

---

## Tech Stack

* **Frontend:** React, TypeScript, Vite, Tailwind CSS, Axios
* **Backend:** Node.js, Express, TypeScript, Pino
* **Database & Object Storage:** PostgreSQL (`pg`), S3-Compatible Storage (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)
* **Caching & Rate Limiting:** Redis (`ioredis` / Upstash)
* **Deployment:** Render (Static Site + Node Web Service)

---

## Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/mikemunga/cloudVault
   cd cloudvault
   ```
2. **Backend (`server/`):**
   ```bash
   cd server
   npm install
   # Add DATABASE_URL, JWT_SECRET, REDIS_URL, CORS_ORIGIN, and S3_* keys to server/.env
   npm run dev
   ```
3. **Frontend (`client/`):**
   ```bash
   cd ../client
   npm install
   # Add VITE_API_URL=http://localhost:4000 to client/.env
   npm run dev
   ```