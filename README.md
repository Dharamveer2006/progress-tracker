<div align="center">

<img src="./src/assets/images/cadence_emblem_logo_1798660218060.jpg" alt="Progress Tracker Logo" width="82" height="82" style="border-radius: 18px;" />

# Progress Tracker

**Build daily habits, plan tasks on any day, see colorful graphs of your growth, and stay consistent — all in one private space.**

<p align="center">
  <img src="https://img.shields.io/badge/Works_On-Phone_%26_Desktop-10B981?style=for-the-badge" alt="Works on phone and desktop" />
  <img src="https://img.shields.io/badge/AI_Assistant-Stride-38BDF8?style=for-the-badge" alt="Stride AI" />
  <img src="https://img.shields.io/badge/Exports-PDF_%7C_Excel_%7C_CSV_%7C_JSON-A78BFA?style=for-the-badge" alt="Multi-format exports" />
  <img src="https://img.shields.io/badge/Deploy-Vercel_Ready-E6EDF3?style=for-the-badge" alt="Vercel ready" />
</p>

<p align="center">
  <a href="#-how-it-works">How It Works</a> •
  <a href="#-features-at-a-glance">Features</a> •
  <a href="#-graphs--analytics">Graphs</a> •
  <a href="#-date-by-date-exports">Exports</a> •
  <a href="#-privacy--admin-access">Privacy &amp; Admin</a> •
  <a href="#-quick-setup">Quick Setup</a> •
  <a href="#-for-developers-technical-reference">For Developers</a>
</p>

<br />

<img src="./src/assets/images/readme_hero_banner_1798748319024.jpg" alt="Progress Tracker Dashboard Showcase" width="100%" />

</div>

---

## 👋 What is Progress Tracker?

Progress Tracker is a simple, fast web app that helps you keep track of your daily routines, study goals, coding practice, workouts, and one-time deadlines.

- **Clean start for everyone** — When you sign in, you get a fresh, empty dashboard. No random demo tasks clutter your screen.
- **Private & synced** — Only you see your tasks and progress. Everything saves automatically so you can open it on your phone or laptop.
- **Easy for normal users, powerful for pros** — Check off tasks in one tap, or ask **Stride AI** to do multiple tasks for you in a single sentence.

---

## 🗺 How It Works

<div align="center">
  <img src="./docs/app-workflow-map.svg" alt="How Progress Tracker Works — 6 Simple Steps" width="100%" />
</div>

<br />

```mermaid
flowchart LR
  A["Sign In<br/>(Private Space)"] --> B["Add Tasks<br/>(Daily / Custom / Any Date)"]
  B --> C["Check Off<br/>(Today or Calendar)"]
  C --> D["See Your Growth<br/>(Graphs & Streaks)"]
  D --> E["Share or Export<br/>(Friends • PDF • Excel)"]
  E --> F["Stride AI<br/>(One-Sentence Control)"]
```

---

## ✨ Features at a Glance

| Tab | What You Can Do |
| :--- | :--- |
| **Today** | See today's tasks, check them off, search, filter by skill, pause/resume, or jump to any past or future day. |
| **Calendar** | View the full month, fill in missed past days, spot future planned tasks, and click **Add** on any day to schedule something new. |
| **Analytics** | Explore **6 colorful graphs**, a 16-week activity heatmap, and a weekly progress summary. |
| **Compete** | Create live challenges, invite friends by Gmail or share a join link/code, and climb the leaderboard together. |
| **Data** | Pick any date range and download **date-by-date** reports in **PDF**, **Excel**, **CSV**, or **JSON** — plus automatic cloud backups & rollback. |
| **Stride AI** | Chat to add/edit/pause/complete tasks, check progress, start competitions, or export files in one prompt. |
| **Admin** | *(Admin only)* View a clean directory of **all registered users**, their saved tasks, active days, backups, and chat counts. |

### Flexible Task Scheduling (No Confusion!)

When adding a new task, you simply choose one of three modes:

1. **Daily** — Repeats every single day (e.g., *Read 20 pages*).
2. **Custom** — Choose your exact days of the week (e.g., *Mon, Wed, Fri*).
3. **Pick date** — A one-time task on **any random day** (past, today, or future) with quick **Today** / **Tomorrow** buttons.

---

## 📊 Graphs & Analytics

Your check-ins turn automatically into colorful, interactive charts in **Analytics → Charts**:

<div align="center">
  <img src="./docs/analytics-charts-preview.svg" alt="Analytics Charts Overview Preview" width="100%" />
</div>

- **Progress Momentum** — See if your daily completion rate is climbing over time (click any point to inspect that day).
- **By Skill & Category** — Colored bars matching your custom tags so you immediately see which skills are strongest.
- **Effort Share (Donut)** — Visual split of where your total effort actually goes.
- **Skill Balance Radar** — Quickly spot which area needs a bit more attention.
- **Day-of-Week Rhythm** — Discover your best days and weekly dip points (`Sun`–`Sat`).
- **Current vs. Best Streak** — Compare your active streak with your personal record on every task.

---

## 🤖 Stride AI Assistant

<div align="center">
  <img src="./src/assets/images/readme_stride_ai_1798748319311.jpg" alt="Stride AI Command Assistant" width="100%" />
</div>

Just tell **Stride** what you want in plain English — it can run **up to 25 actions from one message**:

- *"Add 'Revise DSA' daily under Coding, add 'Project Demo' on Jan 15, and open Calendar."*
- *"Mark all my Health tasks done today and show me my Analytics charts."*
- *"Pause my Reading task and create a 30-day challenge with my friend."*

Before anything risky happens (like deleting a task or wiping data), the app **always asks you to confirm first**.

---

## 📥 Date-by-Date Exports & Safe Backups

<div align="center">
  <img src="./src/assets/images/readme_export_workflow_1798748321371.jpg" alt="Date-by-Date Exports and Cloud Backups" width="100%" />
</div>

In the **Data** tab, choose a quick preset (**7D**, **30D**, **90D**, **This year**, **All time**) or any custom **From / To** dates and download structured **date-by-date** data:

| Format | What's Inside |
| :--- | :--- |
| **PDF Report** | Header summary cards, skill breakdown, task streaks, daily summary log, and a color-coded **Date-by-Date Task Breakdown** (*Completed*, *Missed*, *Upcoming*). |
| **Excel (`.xlsx`)** | **5 clean sheets:** `Summary`, `Date-by-Date`, `Daily Summary`, `Tasks & Streaks`, and `Skills & Categories`. |
| **CSV** | Switch with one click between **Date-by-date** (every task on every day) and **Daily summary**. |
| **JSON (v1)** | Full backup you can re-import anytime to restore your workspace. |

```mermaid
pie showData
  title What's Inside the Exported Excel Workbook (5 Sheets)
  "Date-by-Date (Every Task × Day)" : 30
  "Daily Summary (Day Totals & Missed)" : 20
  "Tasks & Streaks" : 20
  "Skills & Categories" : 15
  "Summary (KPIs)" : 15
```

Plus, automatic **Cloud Backups** let you save labeled checkpoints and **Roll back** anytime — a safety copy is always created first so you can never lose your current progress.

---

## 🔒 Privacy & Admin Access

Every regular user's data is completely isolated. **Only the verified admin account** can open the **Admin** tab to view all users.

```mermaid
flowchart LR
  subgraph Regular["Regular User (Verified Login)"]
    U1["Own Tasks & Streaks"]
    U2["Own Backups & Exports"]
    U3["Own Stride AI Chats"]
  end

  subgraph Admin["Verified Admin Account"]
    A1["All Registered Users Directory"]
    A2["User Totals (Users • Tasks • Backups • Chats)"]
    A3["Inspect Any User's Tasks, Activity & History"]
  end

  U1 & U2 & U3 -. "Blocked from other users" .-x A1
  Admin -- "Read-only oversight<br/>(PostgreSQL & Firestore)" --> A1 & A2 & A3
```

- **Regular users** can only read and edit their own workspace.
- **Verified admin** gets read-only access to **all users** — their tasks, active days, backups, recent activity, and Stride AI history — on both **local/Express (PostgreSQL)** and **Vercel (Cloud Firestore)**.

> ⚠️ Admin access requires a **verified** email token matching the configured `ADMIN_EMAIL` (server-side in Express and in `firestore.rules`). Passwords and API keys are never stored in code.

---

## ⚡ Quick Setup

1. **Install packages:**
   ```bash
   npm install
   ```
2. **Add your keys in `.env`** (copy from `.env.example`):
   - `GEMINI_API_KEY` — enables Stride AI.
   - `APP_URL` — your app URL.
   - `DATABASE_URL` *(optional)* — PostgreSQL database (without it, Cloud Firestore handles storage automatically).
   - `ADMIN_EMAIL` *(optional)* — verified email that receives the Admin Console.
3. **Turn on sign-in methods in Firebase Console:**
   - Enable **Google**, **Email/Password**, **GitHub**, or **Microsoft**.
   - For GitHub & Microsoft OAuth, set the callback URL to: `https://<your-project-id>.firebaseapp.com/__/auth/handler`
   - Add your domain (`localhost` and your live Vercel/preview domain) under **Authorized domains**.
4. **Run the app:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

---

## 🛠 For Developers (Technical Reference)

<details>
<summary><b>Click to expand Architecture, API Endpoints, Database Schema & Deployment</b></summary>

### System Architecture

```mermaid
flowchart LR
  UI["React 19 + Vite 8 + Tailwind v4<br/>(Recharts 3 • jsPDF • SheetJS)"]
  Express["Express Server (server.ts)<br/>Auth • Data • Backups • Admin • AI"]
  Vercel["Vercel Functions (/api/*)<br/>health • coach/*"]
  PG[("PostgreSQL<br/>(Drizzle ORM)")]
  FS[("Cloud Firestore<br/>(Hardened Rules)")]
  AI["Gemini Interactions API"]

  UI -- "Bearer Firebase Token" --> Express
  UI -- "Serverless Mode" --> Vercel
  UI <--> FS
  Express <--> PG
  Express & Vercel --> AI
```

**Automatic Vercel Fallback:** If `/api/data/*` or `/api/admin/*` returns `404`/`405` (serverless Vercel deployments without Express/Postgres), the app catches `SqlUnavailableError` and seamlessly routes user sync, backups, Stride chat history, and admin directory reads through **Cloud Firestore**.

### Key API Endpoints

| Method | Route | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Health check + `geminiConfigured` |
| `POST` | `/api/coach/chat` | Public* | Stride AI multi-action chat (`api/_lib/coachHandler.ts`) |
| `POST` | `/api/coach/analyze` | Public* | Habit review & suggested tweaks |
| `POST` | `/api/coach/quick-prompt` | Public* | Fast one-shot AI prompt |
| `GET` / `PUT` | `/api/data/state` | Signed-in | Load or save user snapshot |
| `GET` / `POST` | `/api/data/backups` | Signed-in | List or create named backups |
| `POST` | `/api/data/backups/:id/restore` | Signed-in | Roll back (auto-saves safety copy first) |
| `DELETE` | `/api/data/backups/:id` | Signed-in | Delete a user-owned backup |
| `PUT` | `/api/data/coach` | Signed-in | Save Stride AI message history |
| `DELETE` | `/api/data/all` | Signed-in | Delete all data for current user |
| `GET` | `/api/admin/me` | Signed-in | Returns `{ isAdmin: boolean }` |
| `GET` | `/api/admin/users` | Admin | List **all users** + aggregate totals |
| `GET` | `/api/admin/users/:userId` | Admin | Full read-only detail for one user |

### Storage Schema

- **PostgreSQL (`src/db/schema.ts`):** `users`, `user_snapshots`, `snapshot_backups`, `coach_messages`.
- **Firestore (`firestore.rules`):**
  - `/users/{userId}` — owner full access; verified admin read-only (`get`, `list`).
  - `/users/{userId}/backups/{backupId}` — owner full access; verified admin read-only.
  - `/users/{userId}/coach/{threadId}` — owner full access; verified admin read-only.
  - `/competitions/{competitionId}` & `/participants/{uid}` — invite/link-based live leaderboards.

### Folder Layout

```text
api/                 # Vercel serverless functions + shared Gemini handler
docs/                # Visual SVG workflow & analytics graphics for README
src/components/      # Today, Calendar, Analytics, Compete, Data, Admin, Stride AI
src/db/              # Drizzle PostgreSQL schema & scoped data store
src/lib/             # Exports, streaks, Firestore sync, admin readers, SQL sync
src/middleware/      # Firebase ID token & admin email middleware
firestore.rules      # Default-deny security rules with verified admin read-only
server.ts            # Express API + Vite middleware entry point
vercel.json          # Vite build & /api rewrite config
```

### Deploy to Vercel

1. Push to GitHub and import into **Vercel** (`npm run build` → `dist`).
2. Add `GEMINI_API_KEY` and `APP_URL` in Vercel **Environment Variables**.
3. Add your `.vercel.app` domain to **Firebase Authentication → Authorized domains**.
4. Deploy `firestore.rules` if you edit them: `firebase deploy --only firestore:rules`.

### Commands

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start dev server on port `3000` |
| `npm run build` | Build production frontend bundle |
| `npm start` | Start production Express server |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run clean` | Remove build artifacts |

</details>

---

<div align="center">

**Made for everyone who wants to stay consistent — simply, privately, and visually.**

*React 19 • TypeScript • Tailwind CSS • Recharts • PostgreSQL • Firebase • Gemini AI*

</div>
