# AGENTS.md

## Commands
- **Dev Server**: `npm run dev` (Vite dev server)
- **Build**: `npm run build` (Runs `tsc -b && vite build`)
- **Lint**: `npm run lint` (ESLint)
- **Tests**: `npm test` or `npx vitest` (Vitest)
- **Run Single Test**: `npx vitest run <test-file>`
- **Tauri Dev / Build**: `npx tauri dev` / `npx tauri build`
- **Android Dev Build**: `npm run tauri android dev` (requires Android SDK/NDK + device/emulator)

## Architecture & Boundaries
- **Stack**: React 19 + TypeScript + Vite + Tailwind CSS v4 (`@tailwindcss/vite`) + Tauri v2 (`src-tauri`) + Supabase / local SQLite sync (`src/db`).
- **Path Aliases**: `@/*` maps to `./src/*` (`tsconfig.json` & `vite.config.ts`).
- **UI Components**: shadcn UI primitives in `src/components/ui/`.
- **Database & Sync**: Agnostic local operations, SQLite migrations in `src/db/migrations/sqlite/`, and Supabase synchronization (`src/db/supabase.ts`, `src/context/sync/`).

## Verification Order
1. `npm run lint`
2. `npm run build` (typechecks + bundles)
3. `npm test`

## Releases & Versioning (mandatory)
- Before tagging, pushing or building any new release, every version file must point to the new version **first**. Never bump just one file or tag ahead of the code.
- Always bump with `npm run version:bump -- <X.Y.Z>` (updates `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`). Do not edit these by hand; if a new version-bearing file is added to the project, update `scripts/bump-version.mjs` too.
- The git tag must be `v<X.Y.Z>` and match the version in all files above — the release job fails if the tag, `package.json`, `tauri.conf.json` or `Cargo.toml` versions disagree.
- Run lint/build/tests, commit the bump (`chore(release): vX.Y.Z`), then tag and push `master` and the tag together.
- Follow the `version-release` skill for the full release checklist (updater signing secrets, first-install notes, `latest.json`).
