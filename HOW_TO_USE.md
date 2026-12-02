# How to Install & Run Service Center Management System

This guide covers step-by-step setup and daily startup on **Windows**, **macOS**, **Linux**, and **Docker**.

---

## 1. Prerequisites (Windows, macOS & Linux)

1. **Install Node.js 18+ (LTS)** from: https://nodejs.org
   - During Windows setup, keep **Add to PATH** enabled.
2. **PostgreSQL Database**: **No separate PostgreSQL installation is required!**
   - By default, the setup uses the built-in **embedded PostgreSQL** server (`.pgdata/` on port `5433`).
   - *(Optional)* If you already have your own PostgreSQL or Docker server, you can connect to it in the `.env` file or via the browser Setup Wizard.
3. **Internet Connection (First-Time Setup Only)**: Needed once during `setup` to download npm dependencies (`node_modules`) and the OS-native Prisma/PostgreSQL runtime. After setup completes, the app runs completely offline on your computer/LAN.

---

## 2. Windows Setup & Run Guide

### First-Time Setup
1. Extract the `.zip` archive to a permanent folder (for example, `C:\ServiceCenter`).
2. Open the extracted folder and **double-click `setup-windows.bat`**.
   - *If Windows Defender SmartScreen asks, click **More info** -> **Run anyway**.*
3. Wait for setup to complete:
   - Generates `.env` with secure random JWT & AES-256 keys (never overwrites an existing `.env`).
   - Installs dependencies, generates Prisma Client, initializes built-in PostgreSQL, and builds the production app.

### Starting the App
1. Double-click **`start-windows.bat`**.
2. Your browser will open automatically:
   - **First run**: Opens `http://localhost:5001/setup` (First-Time Web Setup Wizard).
   - **Normal daily use**: Opens `http://localhost:5001`.
3. Keep the launcher terminal window open while using the software. To stop safely, press `Ctrl + C` in the terminal window.

*(Optional Terminal Commands in Command Prompt / PowerShell inside the folder: `npm run setup`, `npm run start:prod`, or `npm run dev`)*

---

## 3. macOS Setup & Run Guide

### First-Time Setup
1. Double-click the `.zip` archive in Finder to extract the `service-center-management-system` folder.
2. Open the extracted folder and **double-click `setup-mac.command`** (or run `./setup-mac.command` in Terminal).
   - *If macOS Gatekeeper warns that it is from an unknown developer:* Right-click **`setup-mac.command`** -> choose **Open** -> click **Open**.
   - If running from Terminal for the first time after extraction:
     ```bash
     chmod +x setup-mac.command start-mac.command setup-linux.sh start-linux.sh scripts/unix-launch.sh
     ./setup-mac.command
     ```

### Starting the App
1. Double-click **`start-mac.command`** (or run `./start-mac.command` in Terminal).
2. Browser opens automatically to `http://localhost:5001/setup` (first run) or `http://localhost:5001`.
3. To stop cleanly, press `Ctrl + C` in Terminal so built-in PostgreSQL shuts down cleanly.

---

## 4. Linux Setup & Run Guide

### First-Time Setup
1. Extract the archive and open a terminal inside the folder:
   ```bash
   unzip service-center-management-system.zip
   cd service-center-management-system
   chmod +x setup-linux.sh start-linux.sh scripts/unix-launch.sh
   ./setup-linux.sh
   ```

### Starting the App
- **Desktop Linux (opens browser automatically):**
  ```bash
  ./start-linux.sh
  ```
- **Headless / SSH Server (no browser):**
  ```bash
  ./start-linux.sh --no-open
  ```
- Press `Ctrl + C` (or send `SIGTERM`) to shut down the Node server and built-in PostgreSQL cleanly.

---

## 5. First-Time Web Setup Wizard (`/setup`)

When starting the app on a brand-new machine, the Setup Wizard automatically walks through:
1. **Database Connection Check**: Verifies PostgreSQL is reachable (`localhost:5433` by default).
2. **Initialize Database & Migrations**: Creates all tables and essential defaults (roles, permissions, device categories, WhatsApp templates).
3. **Create Administrator Account**: Set your Admin name, email/username, and password.
4. **Company Branding & System Defaults**: Configure shop/company name, logo, GST rate, currency, and printer defaults.
5. **Sample Data Option**: Choose whether to **Load Sample Data** (for demo/testing) or **Keep Clean Database** (for live shop usage).

---

## 6. Accessing From Other Computers & Phones on Shop Wi-Fi (LAN)

When `start-*` launches, it prints both local and network addresses in the terminal:
```text
Local URL:        http://localhost:5001
Network LAN URL:  http://192.168.1.50:5001
```
- Staff PCs, reception counters, technicians, and phones connected to the **same Wi-Fi/LAN router** can open the **Network LAN URL** directly in their browser.
- If other devices cannot connect, allow **Node.js** / port **5001** in Windows Defender Firewall or macOS/Linux firewall (`ufw allow 5001`).

---

## 7. Universal NPM Commands (All Platforms)

Run inside the project root directory on Windows, macOS, or Linux:

| Command | Purpose |
| :--- | :--- |
| `npm run setup` | Full installation: create `.env`, install packages, generate Prisma Client, initialize DB, build production bundle |
| `npm run setup:migrate` | Same as above + apply any new Prisma migrations non-destructively (recommended when updating existing installs) |
| `npm run start:prod` | Start built-in PostgreSQL + unified single-port production server (`http://localhost:5001`) |
| `npm run dev` | Developer watch mode with live reload (Frontend Vite on `:5173`, Backend Express on `:5001`) |
| `npm run build` | Rebuild backend (`tsc`) and frontend (`vite build`) |
| `npm run package:zip` | Build a clean, secret-free shareable `.zip` in `release/service-center-management-system.zip` |

---

## 8. Docker Setup (Alternative Containerized Deployment)

If you prefer Docker + Docker Compose on Windows, macOS, or Linux:
```bash
docker compose up -d --build
```
- Frontend UI: `http://localhost:5173`
- Backend API: `http://localhost:5000/api`

---

## 9. Important Data Folders & Backups

- `.env`: Local environment configuration & encryption keys (automatically generated; keep private).
- `.pgdata/`: Built-in PostgreSQL database files. Always stop the app cleanly (`Ctrl + C`) before copying or shutting down PC.
- `uploads/`: Uploaded company logo, device photos, and repair documents.
- **In-App Backups**: Sign in as Administrator -> **Settings -> Backup & Maintenance** to export or restore JSON backups anytime.

---

## 10. Troubleshooting

- **`Node.js is not installed`**: Install Node.js 18+ LTS from `https://nodejs.org` and reopen your terminal / launcher.
- **`Port 5001 is already in use`**: Another instance of the app or service is already using port `5001`. Stop the existing process or pass `--port 5002` (e.g. `./start-linux.sh --port 5002` or `npm run start:prod -- --port 5002`).
- **Upgrading an existing installation with newer code**: Copy your `.env`, `.pgdata/`, and `uploads/` safely (or extract new code without overwriting them) and run `npm run setup:migrate`.
