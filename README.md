<div align="center">

<img src="./src/assets/images/cadence_emblem_logo_1798660218060.jpg" alt="Progress Tracker Emblem" width="88" height="88" style="border-radius: 18px;" />

# Progress Tracker

**A full-stack daily habit, skill & one-time task workspace built for deep consistency.**

Plan repeating routines or one-off tasks on any date, visualize your progress with vibrant Recharts analytics, compete live with friends, export date-ranged PDF/Excel/CSV/JSON reports, and control the entire app in one sentence with **Stride AI**.

<p align="center">
  <img src="https://img.shields.io/badge/React-19-13181F?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-13181F?style=for-the-badge&logo=typescript&logoColor=3178C6" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8-13181F?style=for-the-badge&logo=vite&logoColor=646CFF" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-13181F?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Express-4-13181F?style=for-the-badge&logo=express&logoColor=E6EDF3" alt="Express" />
  <img src="https://img.shields.io/badge/PostgreSQL-Drizzle_ORM-13181F?style=for-the-badge&logo=postgresql&logoColor=4169E1" alt="PostgreSQL + Drizzle" />
  <img src="https://img.shields.io/badge/Firebase-Auth_%26_Firestore-13181F?style=for-the-badge&logo=firebase&logoColor=FFCA28" alt="Firebase Auth & Firestore" />
  <img src="https://img.shields.io/badge/Gemini-Interactions_API-13181F?style=for-the-badge&logo=googlegemini&logoColor=10B981" alt="Gemini Interactions API" />
  <img src="https://img.shields.io/badge/Recharts-3-13181F?style=for-the-badge&logo=d3dotjs&logoColor=10B981" alt="Recharts" />
  <img src="https://img.shields.io/badge/Vercel-Ready-13181F?style=for-the-badge&logo=vercel&logoColor=E6EDF3" alt="Vercel Ready" />
</p>

<p align="center">
  <a href="#-overview">Overview</a> •
  <a href="#-visual-feature-tour">Features</a> •
  <a href="#-complete-application-workflow">Workflow</a> •
  <a href="#-system-architecture">Architecture</a> •
  <a href="#-rest-api-reference">API</a> •
  <a href="#-data-model">Data Model</a> •
  <a href="#-security--privacy">Security</a> •
  <a href="#-getting-started">Setup</a> •
  <a href="#-deploying-to-vercel">Vercel</a>
</p>

<br />

<img src="./src/assets/images/readme_hero_banner_1798748319024.jpg" alt="Progress Tracker Interface Showcase" width="100%" />

</div>

---

## ✨ Overview

**Progress Tracker** is an end-to-end, production-grade full-stack application engineered with a graphite-dark (`#0B0E11` / `#13181F`) and emerald (`#10B981`) aesthetic, strict multi-tenant data isolation, and responsive design spanning **320px mobile phones to ultrawide desktop displays**.

### Why It Stands Out

- **Zero Noise on Sign-In** — Every new user starts with a clean, empty workspace (`seeded: false`). No random demo data ever clutters your dashboard.
- **Strict Per-User Isolation** — Every API route verifies a Firebase ID token server-side (`verifyIdToken`), and `firestore.rules` enforces default-deny owner isolation down to the document field level.
- **Dual-Persistence Engine** — Runs with **PostgreSQL + Drizzle ORM** as the primary relational store on Express, and automatically falls back to **Cloud Firestore** on serverless Vercel deployments when `/api/data/*` routes return `404`/`405`.
- **Schedule Anything, Any Day** — Support for **Daily** routines, **Custom** day-of-week schedules, and **`Pick date`** one-time tasks for any past, present, or future calendar date.
- **True End-to-End Exports** — Filter by date range (`7D`, `30D`, `90D`, `This year`, `All time`, or custom `From` / `To`) and download structured **PDF**, multi-sheet **Excel (`.xlsx`)**, **CSV**, or **JSON v1** archives.
- **Stride AI Command Assistant** — Powered by the Gemini Interactions API to execute multi-step actions across the entire app from a single prompt, with a confirmation safety net for destructive commands.

---

## 🎯 Visual Feature Tour

### 1. Today Workspace & Flexible Task Scheduling
Manage daily execution with keyboard-friendly check-ins, live search, status/category filters, pause/resume controls, and custom color-coded skill tags.

| Mode | Behavior | Best For |
| :--- | :--- | :--- |
| **Daily** | Repeats every day of the week | Reading, workouts, hydration, coding practice |
| **Custom** | Pick any combination of `Sun`–`Sat` | Gym splits, study blocks, weekly reviews |
| **Pick date** (`once`) | One-time task scheduled on any past, today, or future date (`YYYY-MM-DD`) with quick **Today** / **Tomorrow** shortcuts | Exams, deadlines, appointments, errands |

> **Legacy compatibility:** Existing `weekdays` tasks load normally and open in the editor pre-selected as **Custom (Mon–Fri)** so nothing is ever lost.

---

### 2. Calendar & Streak Engine
- Full month grid with visual completion intensity indicators and **future task preview dots**.
- Navigate freely across past **and** future dates via the Today date bar or `DatePickerPopover`.
- Click any calendar day to inspect scheduled tasks, **backfill missed check-ins**, or click **Add** to schedule a new task directly on that date.
- Deterministic streak engine (`src/lib/streaks.ts`) computes per-task current/best streaks, 30-day and 16-week completion rates, **perfect-day streaks**, and active-day chains.

---

### 3. Vibrant Analytics & Skill Charts
Switch to **Analytics → Charts** (default tab) for an interactive **Recharts 3** visual dashboard colored to match your category tags, plus **Overview** (16-week contribution heatmap) and **Weekly Summary** views.

| Visualization | Chart Type | Insight Delivered |
| :--- | :--- | :--- |
| **Progress momentum** | `AreaChart` | Daily completion rate trend across the selected window (click any point to inspect that day) |
| **Progress by skill & category** | Colored `BarChart` | Consistency percentage per active category, dynamically matched to your badge colors |
| **Effort distribution** | Donut `PieChart` | Proportion of total check-ins invested across each skill/category |
| **Skill balance radar** | `RadarChart` | Highlights imbalances across categories so you can spot neglected areas quickly |
| **Day-of-week rhythm** | `BarChart` | Compares performance across `Sun`–`Sat` to expose strongest days and dip points |
| **Task streak comparison** | Grouped `BarChart` | Side-by-side **current streak vs. all-time best streak** across your top active tasks |

```mermaid
flowchart LR
  subgraph Data["User Activity State"]
    T["Tasks & Categories"]
    C["Daily Completions Map"]
  end
  subgraph Engine["Deterministic Analytics Engine (src/lib/streaks.ts)"]
    S["Per-Task Streaks & 30d/16w Rates"]
    H["16-Week Heatmap Matrix"]
    W["Weekly Summary Aggregator"]
  end
  subgraph UI["Analytics Suite (Recharts 3)"]
    A1["Progress Momentum (AreaChart)"]
    A2["Skill & Category Consistency (BarChart)"]
    A3["Effort Distribution (Donut PieChart)"]
    A4["Skill Balance (RadarChart)"]
    A5["Day-of-Week Rhythm (BarChart)"]
    A6["Current vs. Best Streaks (BarChart)"]
  end

  T --> S
  C --> S
  S --> H
  S --> W
  S --> A1 & A2 & A3 & A4 & A5 & A6
```

---

### 4. Live Friend Competitions
- Create habit challenges with title, goal description, start date, and optional end date.
- Invite friends by **Gmail address** or share a **join link / competition code** (togglable `allowLinkJoin`).
- Real-time **Cloud Firestore** leaderboard syncing current streak, best streak, today's score, 30-day rate, and optional shared task list (`shareTasks`).
- Creators can manage invites, toggle link joins, end challenges, or delete them.

---

### 5. Stride AI Assistant

<div align="center">
  <img src="./src/assets/images/readme_stride_ai_1798748319311.jpg" alt="Stride AI Command Assistant Drawer" width="100%" />
</div>

<br />

**Stride** is a deeply integrated assistant drawer powered by the **Gemini Interactions API** (`@google/genai`), designed for speed and full-app control:

- **Single-Prompt Multi-Action Execution** — Chain up to **25 ordered actions** in one request (add/edit/pause/resume/delete tasks including `once` + `scheduledDate`, toggle check-ins, manage categories, navigate tabs, apply filters, create/invite/join competitions, trigger backups, or export data).
- **Habit Intelligence** — Dedicated `/api/coach/analyze` endpoint returns structured strengths, friction points, recommendations, and one-click task tweaks.
- **Multimodal & Grounded** — Supports image/vision attachments for context and optional web search grounding with fast-fail fallback when unavailable.
- **Safety Net** — Destructive actions (`delete_task`, `delete_all_data`, `restore_cloud`, `end_competition`, `delete_competition`, etc.) pause behind an explicit in-app **confirmation dialog** before mutating user state.
- **Synced History** — Chat transcripts persist per user across devices (PostgreSQL `coach_messages` or Firestore `users/{uid}/coach/{threadId}`).

---

### 6. Date-Range Multi-Format Exports & Versioned Cloud Vault

<div align="center">
  <img src="./src/assets/images/readme_export_workflow_1798748321371.jpg" alt="Multi-Format Export and Cloud Vault Workflow" width="100%" />
</div>

<br />

Filter your history in the **Data** tab using quick presets (**`7D`**, **`30D`**, **`90D`**, **`This year`**, **`All time`**) or custom **`From` / `To`** dates, toggle paused/archived tasks, preview **live task & completion counts**, and export in four polished formats:

| Format | Output Details | Engine |
| :--- | :--- | :--- |
| **PDF Report (`.pdf`)** | Executive report with KPI summary cards, task breakdown table, category consistency, and daily log | `jspdf` + `jspdf-autotable` |
| **Excel Workbook (`.xlsx`)** | 4 structured sheets: **`Summary`**, **`Tasks & Streaks`**, **`Skills & Categories`**, **`Daily Log`** | `xlsx` |
| **CSV (`.csv`)** | Spreadsheet-ready tabular export scoped to the selected date range | Native generator |
| **JSON Archive (`.json`)** | Full `schemaVersion: 1` snapshot with strict import validation & pre-import safety backups | `src/lib/repository.ts` |

#### Versioned Backups & One-Click Rollback
- Automatic rolling checkpoints on saves (`auto`), manual snapshots (`manual`), and automatic safety copies before risky operations (`pre-rollback`, `pre-reset`, `pre-import`).
- Roll back to any saved version in one click with zero risk of overwriting your current state permanently.

---

### 7. Private Admin Console
- Strictly hidden from regular users and double-gated on both client (`GET /api/admin/me`) and server (`requireAuth` + `requireAdmin`).
- Verifies that the authenticated Firebase token has `email_verified === true` and matches the server-side `ADMIN_EMAIL` environment variable.
- Displays platform totals (users, tasks, backups, chat messages), searchable user directory, and per-user inspection (tasks, categories, backups, recent completion days, chat history).

---

## 🔄 Complete Application Workflow

```mermaid
flowchart TB
  Start(["User Visits App"]) --> Auth["AuthGate<br/>(Google / GitHub / Microsoft / Email)"]
  Auth --> Verified{"Verified Firebase<br/>ID Token?"}
  Verified -- "No" --> Auth
  Verified -- "Yes" --> AdminCheck{"Matches server<br/>ADMIN_EMAIL?"}
  AdminCheck -- "Yes" --> AdminTab["Admin Console Unlocked"]
  AdminCheck -- "No" --> Hydrate["Hydrate User Workspace<br/>(PostgreSQL primary → Firestore fallback)"]

  Hydrate --> Workspace["Clean User-Scoped Workspace<br/>(Empty on first login)"]

  Workspace --> Today["Today View<br/>Daily • Custom • Pick Date tasks"]
  Workspace --> Cal["Calendar View<br/>Past backfill • Future dots • Direct Add"]
  Workspace --> Analytics["Analytics View<br/>Charts • Overview Heatmap • Weekly Summary"]
  Workspace --> Compete["Compete View<br/>Gmail invites • Join code • Live Leaderboard"]
  Workspace --> Data["Data View<br/>Date-range PDF / Excel / CSV / JSON • Backups"]
  Workspace --> Stride["Stride AI Drawer<br/>Multi-action prompts • Habit analysis"]

  Today & Cal & Stride --> Engine["Deterministic Streak Engine<br/>(src/lib/streaks.ts)"]
  Engine --> Analytics
  Engine --> Compete
  Today & Cal & Data & Stride --> Sync["Auto-Save & Versioned Backups<br/>(SQL / Firestore)"]
```

---

## 🏗 System Architecture

### Full-Stack Topology

```mermaid
flowchart LR
  subgraph Client["Browser Client (React 19 + Vite 8 + Tailwind v4)"]
    SPA["SPA Shell & Views<br/>(Today • Calendar • Compete • Analytics • Data • Admin)"]
    Cache["Scoped Local Cache<br/>(src/lib/repository.ts)"]
    Export["Client Export Engine<br/>(jsPDF • SheetJS xlsx • CSV • JSON)"]
    Charts["Recharts 3 Visualizations"]
    FBClient["Firebase Web SDK<br/>(Auth + Firestore)"]
  end

  subgraph Backend["Backend Layer (Dual Runtime)"]
    Express["Express Server (server.ts)<br/>Auth • Data • Backups • Admin • Coach"]
    Vercel["Vercel Serverless Functions<br/>(/api/health • /api/coach/*)"]
    SharedAI["Shared AI Handler<br/>(api/_lib/coachHandler.ts)"]
  end

  subgraph Services["Managed Cloud Services"]
    PG[("PostgreSQL<br/>(Drizzle ORM)")]
    FS[("Cloud Firestore<br/>(Strict Security Rules)")]
    Gemini["Gemini Interactions API<br/>(@google/genai)"]
    FBAdmin["Firebase Admin SDK<br/>(verifyIdToken)"]
  end

  SPA --> Cache
  SPA --> Export
  SPA --> Charts
  SPA -- "Bearer ID Token" --> Express
  SPA -- "Production Vercel API" --> Vercel
  SPA <--> FBClient
  FBClient <--> FS

  Express --> FBAdmin
  Express <--> PG
  Express --> SharedAI
  Vercel --> SharedAI
  SharedAI --> Gemini
```

### Dual-Persistence & Automatic Vercel Fallback

When running on Express (`npm run dev` / `npm start`), user data is stored relationally in **PostgreSQL**. When deployed to **Vercel** (where Express `/api/data/*` endpoints are not mounted), `src/lib/sqlSync.ts` detects HTTP `404`/`405` and raises `SqlUnavailableError`, seamlessly routing hydration, auto-save, manual backups, clear chat, and Stride chat history to **Cloud Firestore**.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant App as React App
  participant SQL as sqlSync.ts
  participant Express as Express API (/api/data/*)
  participant PG as PostgreSQL
  participant Cloud as cloudSync.ts
  participant FS as Cloud Firestore

  User->>App: Sign in / Save Task
  App->>SQL: loadSqlUserState() / saveSqlSnapshot()
  SQL->>Express: HTTP request + Bearer Firebase ID Token
  alt Express + PostgreSQL Available
    Express->>PG: Verify token & read/write scoped user rows
    PG-->>Express: Snapshot + Backups + Coach History
    Express-->>SQL: 200 OK (JSON)
    SQL-->>App: Synced State (SQL mode)
  else Serverless Environment (404 / 405)
    Express-->>SQL: 404 Not Found / 405 Method Not Allowed
    SQL-->>App: throws SqlUnavailableError
    App->>Cloud: Fallback read/write via Firebase SDK
    Cloud->>FS: Owner-validated read/write (firestore.rules)
    FS-->>Cloud: User snapshot / Coach thread
    Cloud-->>App: Synced State (Firestore mode)
  end
```

### Stride AI Single-Prompt Action Pipeline

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant Drawer as CoachDrawer.tsx
  participant API as /api/coach/chat
  participant Gemini as Gemini Interactions API
  participant App as App State Dispatcher
  participant Dialog as ConfirmDialog

  User->>Drawer: "Add DSA on June 15, pause Gym, and open Analytics"
  Drawer->>API: Prompt + compact task/category/view context
  API->>Gemini: ai.interactions.create() with structured schema
  Gemini-->>API: Reply text + ordered actions[] (up to 25)
  API-->>Drawer: Parsed response + action queue + optional sources
  Drawer->>App: Dispatch safe actions sequentially
  alt Destructive action (delete / reset / restore / end competition)
    App->>Dialog: Pause & request explicit user confirmation
    Dialog-->>App: User confirms or cancels
  end
  App-->>Drawer: Per-action results (done / confirm / error)
```

---

## 🔌 REST API Reference

| Method | Endpoint | Auth | Runtime | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Express + Vercel | Service status & `geminiConfigured` flag |
| `POST` | `/api/coach/chat` | Public* | Express + Vercel | Stride AI conversational assistant & multi-action planner |
| `POST` | `/api/coach/analyze` | Public* | Express + Vercel | Structured habit review, friction points & tweaks |
| `POST` | `/api/coach/quick-prompt` | Public* | Express + Vercel | Fast one-shot AI helper prompt |
| `GET` | `/api/data/state` | Firebase Bearer | Express (`PG`) | Hydrate user snapshot, backups, and Stride chat history |
| `PUT` | `/api/data/state` | Firebase Bearer | Express (`PG`) | Save user snapshot with optional rolling auto-backup |
| `GET` | `/api/data/backups` | Firebase Bearer | Express (`PG`) | List saved backup versions for the authenticated user |
| `POST` | `/api/data/backups` | Firebase Bearer | Express (`PG`) | Create a labeled manual snapshot backup |
| `POST` | `/api/data/backups/:id/restore` | Firebase Bearer | Express (`PG`) | Roll back to a backup (creates `pre-rollback` safety copy first) |
| `DELETE` | `/api/data/backups/:id` | Firebase Bearer | Express (`PG`) | Delete a specific backup version owned by the caller |
| `PUT` | `/api/data/coach` | Firebase Bearer | Express (`PG`) | Persist Stride AI chat transcript (max 80 messages) |
| `DELETE` | `/api/data/all` | Firebase Bearer | Express (`PG`) | Wipe all relational records owned by the caller |
| `GET` | `/api/admin/me` | Firebase Bearer | Express | Returns `{ isAdmin: boolean }` verified against `ADMIN_EMAIL` |
| `GET` | `/api/admin/users` | Admin Bearer | Express (`PG`) | Directory of all users + platform aggregate totals |
| `GET` | `/api/admin/users/:userId` | Admin Bearer | Express (`PG`) | Detailed inspection of one user's tasks, backups & history |

> *AI routes keep `GEMINI_API_KEY` strictly on the server via `api/_lib/coachHandler.ts`. On Vercel, `/api/data/*` automatically falls back to authenticated Cloud Firestore.*

---

## 🗄 Data Model

### PostgreSQL Schema (`src/db/schema.ts` — Drizzle ORM)

| Table | Key Columns | Purpose |
| :--- | :--- | :--- |
| `users` | `id`, `uid` (unique), `email` (idx), `display_name`, `photo_url`, timestamps | Authenticated user profiles |
| `user_snapshots` | `user_id` (FK, unique), `owner_uid`, `tasks` (jsonb), `completions` (jsonb), `categories` (jsonb), `seeded`, counts | Active workspace state (1 row per user) |
| `snapshot_backups` | `user_id` (FK), `label`, `trigger`, `tasks` (jsonb), `completions` (jsonb), `categories` (jsonb), counts | Versioned rollback history |
| `coach_messages` | `user_id` (FK), `message_id`, `role`, `text`, `actions` (jsonb), `sources` (jsonb), `used_web_search` | Synced Stride AI conversation log |

### Cloud Firestore Collections (`firestore.rules`)

| Path | Access Policy | Key Limits |
| :--- | :--- | :--- |
| `/users/{userId}` | Verified owner only (`get`, `create`, `update`, `delete`; `list: false`) | Immutable `uid` & `createdAt` |
| `/users/{userId}/backups/{backupId}` | Verified owner only + strict `hasOnly` schema check | Max 200 tasks, 730 completion days |
| `/users/{userId}/coach/{threadId}` | Verified owner only + strict `hasOnly` schema check | Max 80 messages |
| `/competitions/{competitionId}` | Creator, participants, invited emails, or `allowLinkJoin` | Max 25 members, 25 invites |
| `/competitions/{competitionId}/participants/{uid}` | Member/invitee read; self-only stat updates | Max 25 shared tasks, no email PII |

### Client `Task` Schema (`src/types.ts`)

```ts
type TaskFrequency = 'daily' | 'weekdays' | 'custom' | 'once';

interface Task {
  id: string;
  title: string;              // max 80 chars
  category: string;
  categoryColor?: CategoryColorId; // persisted inline for Firestore portability
  frequency: TaskFrequency;
  customDays: number[];       // 0 = Sun ... 6 = Sat (used when frequency === 'custom')
  scheduledDate?: string;     // YYYY-MM-DD (used when frequency === 'once')
  target?: string;            // max 60 chars
  notes?: string;             // max 240 chars
  archived: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}
```

---

## 📁 Project Structure

```text
├── api/
│   ├── _lib/coachHandler.ts     # Shared Gemini Interactions API logic (Express + Vercel)
│   ├── coach/
│   │   ├── analyze.ts           # Vercel serverless: habit analysis
│   │   ├── chat.ts              # Vercel serverless: Stride AI multi-action chat
│   │   └── quick-prompt.ts      # Vercel serverless: fast one-shot prompt
│   └── health.ts                # Vercel serverless: health & config check
├── src/
│   ├── assets/images/           # Brand emblem & README visual assets
│   ├── components/
│   │   ├── AdminView.tsx        # Private admin directory & user inspector
│   │   ├── AnalyticsCharts.tsx  # 6 interactive Recharts 3 dashboards
│   │   ├── AnalyticsView.tsx    # Overview heatmap, Charts & Weekly Summary tabs
│   │   ├── AuthGate.tsx         # Google / GitHub / Microsoft / Email auth screen
│   │   ├── CalendarView.tsx     # Month grid, future dots & direct day task Add
│   │   ├── CoachDrawer.tsx      # Stride AI drawer, vision upload & action logs
│   │   ├── CompeteView.tsx      # Friend challenges, invites & live leaderboard
│   │   ├── DataView.tsx         # Date-range exports & cloud backup manager
│   │   ├── DatePickerPopover.tsx# Unlocked past/present/future date navigator
│   │   ├── TaskModal.tsx        # Create/edit modal (Daily | Custom | Pick date)
│   │   ├── WeeklySummaryView.tsx# Week-over-week progress breakdown
│   │   └── ...                  # Badges, ConfirmDialog, ErrorBoundary, Toasts
│   ├── db/
│   │   ├── drizzle.config.ts    # Drizzle Kit configuration
│   │   ├── index.ts             # PostgreSQL pool & Drizzle client
│   │   ├── schema.ts            # Relational table definitions
│   │   └── dataStore.ts         # Scoped SQL CRUD, backup & admin queries
│   ├── lib/
│   │   ├── categories.ts        # Color-coded skill tag helpers
│   │   ├── cloudSync.ts         # Firestore backup & coach persistence
│   │   ├── competitions.ts      # Real-time Firestore competition engine
│   │   ├── date.ts              # Local YYYY-MM-DD key utilities
│   │   ├── exportUtils.ts       # Date-range PDF, Excel (.xlsx), CSV & JSON exporters
│   │   ├── firebase.ts          # Client Firebase Auth/Firestore + authFetch
│   │   ├── firebase-admin.ts    # Server-side Firebase Admin token verifier
│   │   ├── repository.ts        # Scoped local cache, migrations & import validator
│   │   ├── sqlSync.ts           # PostgreSQL API client + SqlUnavailableError
│   │   ├── streaks.ts           # Deterministic scheduling & streak math
│   │   └── weeklySummary.ts     # Weekly aggregation logic
│   ├── middleware/auth.ts       # requireAuth & requireAdmin Express middleware
│   ├── App.tsx                  # Top-level shell, dual-sync orchestration & routing
│   ├── index.css                # Tailwind v4 imports & theme tokens
│   └── types.ts                 # Shared TypeScript interfaces & limits
├── firestore.rules              # Hardened default-deny Firestore security rules
├── server.ts                    # Express server + Vite dev middleware
├── vercel.json                  # Vite SPA build & /api rewrite config
├── .env.example                 # Environment variable template (no secrets)
└── package.json                 # Dependencies & scripts
```

---

## 🔒 Security & Privacy

- **Zero Hardcoded Secrets** — All private credentials (`GEMINI_API_KEY`, `DATABASE_URL`, `ADMIN_EMAIL`, Firebase Admin credentials) live exclusively in environment variables.
- **Server-Side Token Verification** — Every `/api/data/*` and `/api/admin/*` route requires a valid `Authorization: Bearer <Firebase ID Token>` verified via `firebase-admin`.
- **Verified Admin Gate** — Admin access requires both `token.email_verified === true` and an exact lowercase match against `process.env.ADMIN_EMAIL`.
- **Hardened Firestore Rules** — Global `allow read, write: if false;` default-deny, strict `hasAll` / `hasOnly` field allowlists, immutable owner/timestamp checks, array/string size caps, and zero email PII in competition participant documents.
- **Destructive Action Safeguards** — Risky Stride AI actions and data resets/rollbacks always confirm first and create safety backups (`pre-rollback`, `pre-import`, `pre-reset`).

---

## 🚀 Getting Started

### Prerequisites
- **Node.js 20+** and `npm` (or `bun`)
- A **Firebase** project (Authentication + Cloud Firestore)
- A **Gemini API key** (for Stride AI)
- Optional: **PostgreSQL** database (if running the full relational Express store; otherwise Firestore fallback handles persistence automatically)

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and populate the values for your environment:

| Variable | Required | Scope | Description |
| :--- | :---: | :--- | :--- |
| `GEMINI_API_KEY` | Yes (for AI) | Server | Gemini API key used by `api/_lib/coachHandler.ts` |
| `APP_URL` | Recommended | Server | Hosted base URL for callbacks and links |
| `DATABASE_URL` | Optional | Server | PostgreSQL connection string for Drizzle ORM |
| `ADMIN_EMAIL` | Optional | Server | Verified email address granted access to the Admin Console |

### 3. Configure Firebase Authentication Providers

In the **Firebase Console → Authentication → Sign-in method**, enable the providers you want to support:
- **Email/Password**
- **Google**
- **GitHub** — set the OAuth app **Authorization callback URL** to your Firebase handler:
  ```text
  https://<your-project-id>.firebaseapp.com/__/auth/handler
  ```
- **Microsoft** — use your Azure / Entra ID Application (client) ID UUID and client secret, with the same Firebase callback URL above.

> **Authorized domains:** Under **Authentication → Settings → Authorized domains**, add `localhost`, your Cloud Run/AI Studio preview domain, and your production Vercel domain.

### 4. Push PostgreSQL Schema (Optional)

If you configured `DATABASE_URL`:

```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

### 5. Deploy Firestore Security Rules

```bash
firebase deploy --only firestore:rules
```

### 6. Start the Development Server

```bash
npm run dev
```

The Express server mounts Vite middleware and serves the app on **port `3000`** (`http://localhost:3000`).

---

## ▲ Deploying to Vercel

This repository is pre-configured with `vercel.json` and serverless AI functions under `/api/`:

1. **Import your GitHub repo** into Vercel (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
2. **Add Environment Variables** in Vercel Project Settings:
   - `GEMINI_API_KEY` — enables `/api/coach/*` serverless endpoints.
   - `APP_URL` — your production Vercel URL.
3. **Add your Vercel domain** to **Firebase Console → Authentication → Settings → Authorized domains**.
4. **Deploy!** In serverless Vercel mode, `/api/data/*` automatically triggers the built-in `SqlUnavailableError` fallback so every user's tasks, completions, backups, competitions, and Stride AI history sync securely through **Cloud Firestore**.

> Check `https://<your-domain>/api/health` after deploying to confirm `"geminiConfigured": true`.

---

## 📜 Available Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts Express + Vite middleware dev server (`tsx server.ts`) on port `3000` |
| `npm run build` | Builds the production SPA bundle into `dist/` (`vite build`) |
| `npm start` | Runs the production Express server (`tsx server.ts`) |
| `npm run preview` | Previews the built `dist/` bundle locally via Vite |
| `npm run lint` | Runs strict TypeScript type-checking (`tsc --noEmit`) |
| `npm run clean` | Removes build artifacts (`rm -rf dist server.js`) |

---

## 🎨 Design System

| Token | Hex | Usage |
| :--- | :--- | :--- |
| **Canvas** | `#0B0E11` | Global graphite-dark background |
| **Surface** | `#13181F` | Cards, panels, modals, drawers |
| **Border** | `#262D38` | Crisp hairline dividers and containers |
| **Primary Accent** | `#10B981` | Emerald highlights, streaks, active states |
| **Accent Soft** | `#6EE7B7` | Monospace readouts and subtle metrics |
| **Text Primary** | `#E6EDF3` | High-contrast headings and labels |
| **Text Secondary** | `#8B949E` | Supporting captions and metadata |

---

<div align="center">

**Built with precision for people who measure what matters.**

*React 19 • TypeScript • Tailwind CSS v4 • Express • PostgreSQL • Firebase • Recharts • Gemini*

</div>
