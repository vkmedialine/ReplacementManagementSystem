# Service Center Management System

A full-stack, production-ready **Computer Hardware & IT Service Center Management System** built with React, TypeScript, Tailwind CSS, Express.js, Prisma ORM, and PostgreSQL.

## Core Modules & Features

- **Operations Dashboard**: 10 KPI summary cards, 5 Recharts visualizations (Monthly Revenue, Monthly Job Registration, Job Status Overview, Device Category Stats, Technician Performance), low-stock alerts, quick actions, and live activity feeds.
- **Customer Management**: Auto-generated Customer IDs (`CUST-00001`), search by mobile/name/company, GSTIN & state tracking, 360° Customer Detail modal with device history, job history, payment ledger, and outstanding balances.
- **Device Management**: 16 IT & hardware categories (Desktop, Laptop, Printer, Server, NAS, CCTV, DVR/NVR, Monitor, UPS, Networking, Router, Switch, Scanner, Projector, Keyboard/Mouse, Other) supporting multiple devices per customer.
- **Service Job Card Management**: Auto-numbered Job Cards (`SC-2026-00001`), 10-stage workflow, AES-256-GCM encrypted device passwords with permission-gated audited reveal, diagnosis logs, automatic inventory stock deduction/restoration for spare parts, GST (CGST+SGST intra-state / IGST inter-state), image & document uploads, and complete activity timelines.
- **Job Card & Payment Receipt Printing**: Print preview + direct printing + PDF downloads in **A4**, **80mm Thermal**, and **58mm Thermal** formats with clean `@media print` CSS.
- **Payment Management**: Cash, UPI, Bank Transfer, Credit/Debit Card, Advance/Partial/Final payments, multi-payment per job, refunds, Indian currency amount-in-words, and auto-numbered receipts (`REC-2026-00001`).
- **WhatsApp Business Cloud API Integration**: Official Meta Graph API backend integration (access token AES-256 encrypted, never exposed in frontend), 7 pre-configured status templates + payment reminder + custom templates, delivery status webhook (`/api/whatsapp/webhook`), and automatic **WhatsApp Web fallback** when API credentials are not yet configured.
- **Inventory & Spare Parts**: SKU management, Stock In/Out, automated job deductions, low-stock alerts, and full transaction ledger.
- **Technician Management & RBAC**: 5 roles (Administrator, Manager, Receptionist, Technician, Accountant) with a live configurable Role-Permission matrix, technician performance metrics, and work history.
- **14 Business Reports & Exports**: Daily/Monthly/Pending/Completed/Delivered/Cancelled Jobs, Customer Report, Technician Performance, Device Categories, Spare Parts Usage, Daily Collection, Monthly Revenue, Outstanding Payments, and GST Report — all exportable to **PDF**, **Excel (`.xlsx`)**, and **Print**.
- **Public Customer Job Tracking Portal** (`/track-job`): Rate-limited lookup by Job Card Number + Registered Mobile Number displaying only sanitized customer-visible progress, technician updates, expected delivery, and payment summary.
- **Settings, Security & Maintenance**: Company profile & logo upload, GST/printer defaults, security audit logs, JSON Backup & Restore, and one-click **Clear Sample Development Data**.

---

## Project Structure

```
Service Center Management System/
├── frontend/               # React + TypeScript + Vite + Tailwind CSS
├── backend/                # Node.js + Express + TypeScript REST API
├── prisma/                 # PostgreSQL Prisma schema, migrations & seed
├── scripts/                # Cross-platform setup, start & embedded PostgreSQL runners
├── setup-windows.bat       # Windows one-click setup launcher
├── start-windows.bat       # Windows production app launcher
├── setup-mac.command       # macOS double-click setup launcher
├── start-mac.command       # macOS double-click production app launcher
├── setup-linux.sh          # Linux setup launcher
├── start-linux.sh          # Linux production app launcher
├── uploads/                # Uploaded logos, device images & repair documents
├── docker-compose.yml      # Full containerized Postgres + Backend + Frontend stack
├── .env.example            # Environment variable template
└── package.json            # Root convenience scripts
```

---

## One-Click Setup & Run (Windows, macOS & Linux)

**Prerequisites:** [Node.js 18+ LTS](https://nodejs.org) (PostgreSQL is bundled automatically via built-in `embedded-postgres` on port `5433`, or you can connect your own PostgreSQL / Docker DB in the Setup Wizard).

### Windows
1. Double-click **`setup-windows.bat`** (creates `.env` with secure random keys, installs dependencies, generates Prisma client, initializes built-in PostgreSQL, and builds frontend + backend).
2. Double-click **`start-windows.bat`** to start the app in production mode and open your browser automatically.

### macOS
1. Double-click **`setup-mac.command`** in Finder (or run `./setup-mac.command` in Terminal).
2. Double-click **`start-mac.command`** to start the app in production mode and open your browser automatically.

### Linux
1. Run `./setup-linux.sh`
2. Run `./start-linux.sh` (pass `--no-open` on headless servers).

### Universal NPM Commands (All Platforms)
```bash
npm run setup        # Full setup (env, dependencies, Prisma client, built-in DB init, production build)
npm run start:prod   # Start built-in PostgreSQL + unified production server on http://localhost:5001
npm run dev          # Developer watch mode (Vite on :5173 + Express tsx watch on :5001)
```

On first launch, the **Setup Wizard** (`/setup`) guides you through verifying PostgreSQL, creating your Administrator account, configuring Company Branding, and choosing whether to keep or clear sample data.

---

## Quick Start (Manual / Developer Setup)

### 1. Configure Environment
Copy `.env.example` to `.env` and update secrets before production use:
```bash
cp .env.example .env
```

### 2. Install Dependencies
```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

### 3. Start PostgreSQL Database
**Option A — Docker (Recommended for production/team setups):**
```bash
docker compose up -d postgres
```

**Option B — Built-in Local PostgreSQL (No Docker or Homebrew required):**
```bash
npm run db:start
```
This runs a genuine local PostgreSQL instance on port `5433` using `.pgdata/`.

### 4. Run Prisma Migrations & Seed
```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

### 5. Start Backend & Frontend
```bash
# Single one-line command (starts PostgreSQL if needed, Backend + Frontend with --host LAN access)
npm start
# (Or: npm run all / npm run dev / npm run dev -- --host)

# Or run separately in two terminals:
# Terminal 1 — Backend API (http://localhost:5001)
npm run dev:backend

# Terminal 2 — Frontend App (http://localhost:5173)
npm run dev:frontend
```

---

## Development Login Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Administrator** | `admin@techcare.in` | `Admin@123` |
| **Manager** | `manager@techcare.in` | `Manager@123` |
| **Receptionist** | `reception@techcare.in` | `Reception@123` |
| **Technician** | `amit.tech@techcare.in` | `Tech@123` |
| **Accountant** | `accounts@techcare.in` | `Accounts@123` |

> **Going to Production:** Sign in as Administrator → **Settings** → **Backup & Maintenance** → click **Clear Sample Development Data** to remove demo records while keeping staff accounts and settings. Change all default passwords and regenerate `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `ENCRYPTION_KEY` in `.env`.

---

## WhatsApp Business Cloud API Setup

1. Create a Meta App with the **WhatsApp** product enabled in the Meta for Developers portal.
2. Copy your **Phone Number ID**, **WhatsApp Business Account ID (WABA)**, and generate a permanent **System User Access Token**.
3. Configure them either in `.env` (`WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_ACCESS_TOKEN`) or via **Settings → WhatsApp Cloud API** (stored encrypted with AES-256-GCM in PostgreSQL).
4. Set Meta Webhook callback URL to `https://your-domain.com/api/whatsapp/webhook` with your `WHATSAPP_WEBHOOK_VERIFY_TOKEN` to receive real-time `SENT` / `DELIVERED` / `READ` / `FAILED` delivery updates.
5. For business-initiated messages outside the 24-hour customer service window, map your Meta-approved template names in **WhatsApp Center → Message Templates**.
6. If credentials are not configured, the system transparently operates in **WhatsApp Web Fallback Mode** (opening pre-filled `wa.me` links and logging messages to history).
