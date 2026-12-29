---
name: Version Release
description: Prepare, bump, tag or publish a new Pomidori Clock release or version (e.g. "release v1.0.4", "bump the version", "tag and push"). Use before any new version so every version file points to the new version first.
---

# Pomidori Clock version & release workflow

Use this whenever the user asks for a new version, a version bump, a tag, a
release, or to push a release. The order matters: **update all version files
before tagging, building or pushing anything**.

## 1. Choose the version

- Use strict SemVer without a leading `v` in files (e.g. `1.0.4`); the git tag
  is `v1.0.4`.
- If the user did not specify the version, propose one (patch for fixes, minor
  for features) and confirm before changing files.
- Never reuse a version that is already published or tagged. If the requested
  version is already tagged/published, bump to the next one instead.

## 2. Bump every version file in one step

```sh
npm run version:bump -- <X.Y.Z>
```

`scripts/bump-version.mjs` updates:

- `package.json` (`version`)
- `package-lock.json` (root and `packages[""].version`)
- `src-tauri/tauri.conf.json` (`version`)
- `src-tauri/Cargo.toml` (`[package] version` only)
- `src-tauri/Cargo.lock` (`app` package version)

Never hand-edit just one of these. If the project gains another file that
stores the app version, add it to `scripts/bump-version.mjs` first.

## 3. Verify the bump

```sh
git diff --stat
grep -n '"version"' package.json src-tauri/tauri.conf.json
sed -n '1,4p' src-tauri/Cargo.toml
```

Confirm all of them show `<X.Y.Z>`. Then run the project verification order
from `AGENTS.md`:

1. `npm run lint`
2. `npm run build`
3. `npx vitest run` (or `npm test`)

## 4. Commit, tag and push

```sh
git add -A
git commit -m "chore(release): v<X.Y.Z>"
git tag -a v<X.Y.Z> -m "Pomidori Clock v<X.Y.Z>"
git push origin master v<X.Y.Z>
```

- The tag name must be `v<X.Y.Z>` and match `package.json`,
  `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`; the workflow's
  release job runs a guard step that fails on any mismatch.
- If `git push` fails with `could not read Username`, ask the user to set up
  push credentials (SSH key or `gh auth login` + `gh auth setup-git`); do not
  ask for their password or token in chat.
- After pushing, the `Build app` workflow builds desktop + Android bundles and
  the release job publishes the GitHub Release.

## 5. Release pipeline facts to check / remind

- Workflow: `.github/workflows/build.yml`. Desktop jobs sign updater artifacts
  with `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
  repository secrets. If those secrets are missing, updater signing fails —
  remind the user rather than disabling signing.
- The release job generates `latest.json` with
  `scripts/generate-latest-json.mjs` and uploads it, the `.sig` files, the
  macOS `.app.tar.gz`, and all installers to the GitHub Release. Do not commit
  generated installers or `latest.json`.
- In-app updates are desktop-only. Android users install APKs manually.
- The first updater-enabled release was v1.0.3; users on v1.0.2 or older must
  install v1.0.3+ manually once.
- Never print or commit the private signing key (`~/.tauri/pomidori_clock.key`).
