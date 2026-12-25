# pomidori-mcp

Use Pomidori Clock from OpenCode. This MCP server lets OpenCode read and create tasks in the [Pomidori Clock](https://github.com/Hanp4n/pomidori_clock) desktop app.

You only need the app, OpenCode, and Node.js. You do **not** need to clone this repo or run any project commands — `npx` downloads the published server automatically.

## What you need

- [Pomidori Clock](https://github.com/Hanp4n/pomidori_clock/releases) desktop app installed and opened at least once (signed in or used as guest), so its local database exists
- Node.js 24 or newer (`node -v` to check; includes `npx`)
- OpenCode

## Setup (once)

Run this in any terminal:

```sh
opencode mcp add pomidori --global -- npx -y pomidori-mcp
```

That writes the server to your global OpenCode config, so it works in every project.

Prefer editing by hand? Add the `pomidori` server under `mcp.servers` in your global OpenCode config (keep any other settings you already have):

```jsonc
{
  "mcp": {
    "servers": {
      "pomidori": {
        "type": "local",
        "command": ["npx", "-y", "pomidori-mcp"]
      }
    }
  }
}
```

Then check the connection with `opencode mcp list` (or run `/mcps` inside OpenCode) and restart any open OpenCode session. The Pomidori tools are now available everywhere.

Don't copy the `opencode.json` from the project repo — that one points at a local checkout and is only for contributors.

## Use it

Just ask OpenCode in plain language. Examples:

- "What are my open tasks in Pomidori Clock?"
- "Read this meeting transcript, extract the tasks, and add them to Pomidori Clock with pomodoro estimates and categories."
- "Add a task called 'Prepare release notes' with 2 pomodoros and the Release category."

Tasks created through OpenCode are written into the app's local database and appear in the app. They are pushed to Supabase on the app's next sync or restart if you're signed in to an account.

### Tools

- `list_tasks` — open tasks (or all, with `include_completed: true`) with categories and pomodoro estimates
- `list_categories` — existing category tags
- `create_tasks` — create one or more tasks with title, optional description, estimated pomodoros, and categories; unknown category names are created automatically

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Local database not found at ...` | Open Pomidori Clock at least once on this machine (sign in or continue as guest). |
| `No active user in Pomidori Clock` | Open the app and sign in or choose guest mode, then try again. |
| Pomidori tools don't appear in OpenCode | Check `node -v` is 24+, run `opencode mcp list` to see the server state, restart OpenCode. |
| New tasks not visible in the app | Switch back to the app or reopen it; written tasks load on focus/sync. |
| Server errors on startup | Run `npx -y pomidori-mcp` in a terminal to see the exact error. |

## Database path (advanced)

By default the server reads the app's local database:

- Linux: `$XDG_CONFIG_HOME/com.pomidori-clock.dev/pomidori_clock_local.db` (or `~/.config/...`)
- macOS: `~/Library/Application Support/com.pomidori-clock.dev/pomidori_clock_local.db`
- Windows: `%APPDATA%\com.pomidori-clock.dev\pomidori_clock_local.db`

If the app stores its data elsewhere, point the server at it by passing `POMIDORI_DB` with the CLI:

```sh
opencode mcp add pomidori --global --env POMIDORI_DB=/path/to/pomidori_clock_local.db -- npx -y pomidori-mcp
```

Or in config:

```jsonc
{
  "mcp": {
    "servers": {
      "pomidori": {
        "type": "local",
        "command": ["npx", "-y", "pomidori-mcp"],
        "environment": { "POMIDORI_DB": "/path/to/pomidori_clock_local.db" }
      }
    }
  }
}
```

## Limitations

- Desktop app only; the Android app's database is not reachable from this server.
- Tasks are written under whichever account is active in the app locally. Guest tasks never sync to the cloud.
