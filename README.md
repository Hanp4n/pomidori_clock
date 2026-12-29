# Pomidori Clock

An offline-first Pomodoro task tracker with focus metrics and co-study rooms, built with **Tauri v2**, **React 19**, **TypeScript**, and **Vite**, targeting **desktop** (Windows, macOS, Linux) and **Android**. Tasks, categories, settings, focus sessions and timer state are stored in local SQLite and synced to **Supabase (Postgres)** whenever the device is online.

## Features

- **Pomodoro timer** — focus / short break / long break cycles with configurable durations, auto-start options, restart/skip controls, a finish sound, and native OS notifications when a phase ends (`src/components/dashboard/PomodoroCard.tsx`).
- **Task management** — create, edit, complete, and soft-delete tasks with estimated/completed pomodoro counts and category tags; filter by tag and clear completed tasks (`src/context/task/`, `src/components/dashboard/TasksPanel.tsx`).
- **Timer configuration** — per-user focus/break durations, long-break interval, auto-start toggles, sound, and restart-on-task-switch (`src/context/pomodoro-config/`, `src/components/dashboard/PomodoroSettingsForm.tsx`).
- **Workload estimate** — sessions left, projected finishing hour and total length from unfinished tasks and the current config (`src/components/dashboard/MetricsStrip.tsx`).
- **Focus metrics** — weekly/monthly history of focus sessions stacked by category, in minutes or hours, with optional interrupted-session and idle-day toggles, plus a PDF report export (`src/components/metrics/`).
- **Cross-device timer state** — the running timer (mode, remaining time, active task) persists in `localStorage` and syncs through the `TimerState` table, so another device resumes from the same snapshot (`src/components/dashboard/timer-snapshot.ts`).
- **Offline-first storage** — the syncable tables are mirrored in a local SQLite database (`pomidori_clock_local.db`) via `@tauri-apps/plugin-sql`.
- **Bi-directional sync** with Supabase:
  - Pulls on a 5-minute interval and in real time via `postgres_changes` subscriptions.
  - Pushes local changes (2-second debounce) when writes are signaled through a local change bus, and runs a full pull + push when connectivity returns (`src/context/sync/`).
- **Auth** — Supabase Auth (email + password), guest mode, and offline sign-in with accounts already stored on the device. On desktop, sessions persist in the **OS keychain** via `tauri-plugin-keyring`; on Android the Supabase session is used. A reconnect dialog appears when tokens expire (`src/context/auth/`).
- **Connectivity detection** — `@silvermine/tauri-plugin-connectivity`, polled every 5 seconds and refreshed on browser online/offline events, keeps the app usable offline and triggers a sync when the connection returns (`src/context/connectivity/`).
- **Social & co-study** — friends with live timer/task status, friend requests, a notification bell, and co-study rooms where all participants share one clock (`src/context/social/`, `src/components/social/`).

## Tech stack

| Layer        | Technology |
| ------------ | ---------- |
| Shell        | Tauri v2 (Rust) — desktop + Android |
| UI           | React 19 + TypeScript + Vite, Tailwind CSS v4, shadcn/ui (Radix UI) |
| Local DB     | SQLite via `@tauri-apps/plugin-sql` |
| Cloud DB     | Supabase (Postgres, `pomidori_clock` schema, Realtime, Auth) |
| Routing      | `react-router-dom` (HashRouter) |
| Charts       | `recharts` |
| PDF export   | `@react-pdf/renderer` (lazy-loaded) |
| Dates        | `date-fns` |
| Icons        | `lucide-react`, `@tabler/icons-react` |
| Notifications| `@tauri-apps/plugin-notification` + `@tauri-apps/plugin-shell` |

## Project structure

```
src/
├── components/
│   ├── auth/            # ReconnectDialog
│   ├── dashboard/       # PomodoroCard, TasksPanel, MetricsStrip, PomodoroSettingsForm, AppNavbar, timer-snapshot
│   ├── metrics/         # MetricsView, MetricsReport (PDF), aggregation helpers + tests
│   ├── notifications/   # NotificationsBell
│   ├── social/          # friends, requests, co-study room and participant UI
│   ├── tasks/           # TagSelector
│   └── ui/              # shadcn/ui primitives
├── context/
│   ├── auth/            # Supabase auth, keychain session, guest/offline login
│   ├── connectivity/    # online/offline detection
│   ├── db/              # local DB provider & hooks
│   ├── pomodoro-config/ # timer configuration provider & hooks
│   ├── social/          # friends, requests, co-study rooms
│   ├── sync/            # sync bus, mappers, diff and pull/push logic
│   └── task/            # task CRUD provider & hooks
├── db/
│   ├── migrations/sqlite/            # local schema migrations
│   ├── local-agnostic-operations.ts  # SQL builders per table/operation
│   ├── schema.sqlite.ts             # local row types
│   ├── schema.postgres.ts           # remote row types + remote-only tables/views
│   ├── db.ts                        # Tauri SQLite connection
│   └── supabase.ts                  # Supabase client
├── hooks/               # use-toast
├── lib/                 # platform detection, native notifications, cn()
└── pages/
    ├── Dashboard.tsx    # main app screen (pomodoro / metrics / social sections)
    └── auth/            # Login, Register, OfflineLogin
supabase/
├── config.toml          # local Supabase CLI configuration
└── migrations/          # remote schema, RLS and realtime SQL (applied manually)
scripts/                 # uninstall helpers for the Linux AppImage and macOS DMG
```

### Sync design

Local rows are keyed by **client-generated UUIDs** (reused on push, no id remapping). Each syncable table carries bookkeeping columns:

- `is_synced` — `0` after any local write; only the sync worker sets it back to `1` once Supabase confirms the exact row.
- `updated_at` — last local modification time, used to detect rows changed during a push.
- `deleted_at` — soft-delete marker so deletions made offline still propagate.

`SyncCursor` stores the last `updated_at` pulled per table, so a pull only downloads newer rows (paged, 1000 at a time). A push first downloads only the remote versions of the pending ids, then applies a last-write-wins diff; a row is marked synced only if it is unchanged since the uploaded snapshot.

Synced tables: `Task`, `Category`, `TaskCategory`, `PomodoroConfig`, `PomodoroSession`, `TimerState`. `User`, `AppState` and `SyncCursor` are local-only. `Friend`, `Request` and `CoStudySession` (plus the `UserDirectory` and `FriendActiveTask` views) exist only on the remote schema: they require a live connection and are not mirrored locally.

## Use from OpenCode (MCP)

You can manage Pomidori Clock tasks from [OpenCode](https://opencode.ai) via the published [`pomidori-mcp`](packages/mcp-pomidori/README.md) server. No clone or build needed — install the desktop app, add the snippet from that README to your OpenCode config, and ask OpenCode to list or create tasks.

## Getting started

### Prerequisites

- Node.js (CI uses Node 22)
- Rust toolchain (for Tauri)
- A Supabase project with the `pomidori_clock` schema
- For Android builds: Android SDK/NDK and Java 17
- On Linux, Tauri's GTK/WebKit development packages (see the list in `.github/workflows/build.yml`)

### Environment variables

Create a `.env.local` at the project root:

```
VITE_SUPABASE_URL=<your-supabase-project-url>
VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
```

### Supabase setup

Create the `pomidori_clock` schema and apply the SQL files in `supabase/migrations/` in order through the Supabase SQL Editor. They are written to be idempotent and include the RLS policies, views, functions and Realtime publication setup the app expects.

### Commands

| Command                  | Description                              |
| ------------------------ | ---------------------------------------- |
| `npm run dev`            | Start the Vite dev server                |
| `npm run build`          | Typecheck (`tsc -b`) + build with Vite   |
| `npm run lint`           | Run ESLint                               |
| `npm test`               | Run Vitest in watch mode                 |
| `npx vitest run`         | Run the test suite once                  |
| `npx vitest run <file>`   | Run a single test file                   |
| `npm run preview`        | Preview the production build             |
| `npm run tauri dev`      | Run the desktop app in dev mode          |
| `npm run tauri build`    | Build the desktop app bundles            |
| `npm run version:bump -- <version>` | Sync the app version across npm, Tauri and Cargo |
| `npm run tauri android init` | Initialize the Android project       |
| `npm run tauri android dev`  | Run the Android app in dev mode      |
| `npm run tauri android build` | Build the Android APK              |

## Releases

Pushing a `v*` tag (or running the workflow manually) triggers [.github/workflows/build.yml](.github/workflows/build.yml), which builds NSIS (Windows), DMG (macOS), AppImage/deb/rpm (Linux) and an Android APK, then publishes them to a GitHub Release. Uninstall helper scripts live in `scripts/` (`uninstall-linux.sh` for the AppImage, `uninstall-macos.sh` for the DMG).

### In-app updates (desktop)

Pomidori Clock on Windows, macOS and Linux updates itself through [`tauri-plugin-updater`](https://v2.tauri.app/plugin/updater/). It checks the `latest.json` asset of the latest GitHub Release shortly after launch, every six hours, and whenever **Configuration → Check for updates** is used. When a newer release exists, an **Update vX.Y.Z** button appears in the navbar; it downloads the bundle that matches the installed package type, verifies its signature, installs it and offers to restart. If a pomodoro is running it is paused first. Automatic checks fail silently when offline; manual checks show the error.

Android is not supported by the updater plugin, so Android users keep installing new APKs from the GitHub Release manually.

Releases are signed with a minisign key that is separate from OS code signing. Generate a keypair once with `npm run tauri signer generate -- -w ~/.tauri/pomidori_clock.key`: the public key (`~/.tauri/pomidori_clock.key.pub`) goes into `src-tauri/tauri.conf.json`, while the private key and its password (if any) must be stored as the `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` repository secrets (Settings → Secrets and variables → Actions) so the workflow can sign updater artifacts. Never commit the private key. Losing it means already-installed apps can no longer receive updates.

Users on v1.0.2 or older do not have the updater yet and must install v1.0.3 (or newer) manually once. In-app updates work from that version on.

The release job runs `scripts/generate-latest-json.mjs`, which builds `latest.json` from the collected `.sig` files. It writes bundle-specific platform keys (`windows-x86_64-nsis`, `linux-x86_64-appimage`/`-deb`/`-rpm`, `darwin-aarch64-app`) plus the generic fallbacks the updater uses when no bundle-specific key matches. The job also fails early if the tag, `package.json`, `tauri.conf.json` and `Cargo.toml` versions disagree.

### Publishing a new version

1. Bump every version file at once:
   ```sh
   npm run version:bump -- 1.0.4
   ```
2. Commit the bump and push the matching tag:
   ```sh
   git commit -am "chore(release): v1.0.4"
   git tag v1.0.4
   git push origin master v1.0.4
   ```
3. Wait for the **Build app** workflow. The release job publishes the installers, their `.sig` files, the macOS `.app.tar.gz` and `latest.json`. Installed apps show the update button on their next check.

To try a signed build locally, set `TAURI_SIGNING_PRIVATE_KEY` to the contents of the private key file and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if one was set, then run the usual `npm run tauri build` command.

## Install on macOS

The macOS build is not signed with an Apple Developer ID or notarized, so Gatekeeper quarantines it on download and refuses to open it until the quarantine flag is removed. This is expected for an unsigned build, not a sign of a corrupted download.

1. Download `Pomidori.Clock_<version>_aarch64.dmg` from the [latest release](https://github.com/Hanp4n/pomidori_clock/releases/latest) (releases are built on Apple Silicon, so only the `aarch64` DMG is published).
2. Open the DMG and drag **Pomidori Clock** into **Applications**.
3. Open Terminal and remove the `com.apple.quarantine` attribute from the installed app:

   ```sh
   xattr -dr com.apple.quarantine "/Applications/Pomidori Clock.app"
   ```

   `-d` deletes the attribute and `-r` applies it recursively to the whole bundle. If Terminal reports that you do not have permission, run the same command with `sudo` in front.
4. Open **Pomidori Clock** from Applications.

If you tried to open the app before step 3, macOS shows *“Pomidori Clock” is damaged and can’t be opened* (or *“Apple cannot check it for malicious software”*). Dismiss the dialog, run step 3, and open the app again.

To skip Terminal, try opening the app once, then go to **System Settings → Privacy & Security**, scroll to the **Security** section and click **Open Anyway**. On macOS 15 (Sequoia) and later this is the only GUI route — right-click → **Open** no longer bypasses Gatekeeper.

In-app updates replace the installed app bundle directly rather than downloading through a browser, so they normally avoid the quarantine flag. Until the app is signed with a Developer ID and notarized, this path is best-effort: if an updated build does not open, repeat the `xattr` command above or install the latest DMG manually.

## License

No license has been declared yet.
