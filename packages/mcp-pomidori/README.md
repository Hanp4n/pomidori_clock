# pomidori-mcp

MCP server that lets OpenCode read and create tasks in the [Pomidori Clock](https://github.com/Hanp4n/pomidori_clock) desktop app.

It talks directly to the app's local SQLite database, so the app must have been launched and signed in (or used as guest) at least once on the same machine. Tasks created through it are marked unsynced and are pushed to Supabase by the app on its next sync/restart.

## Requirements

- Node.js 24 or newer
- Pomidori Clock desktop app installed and opened at least once

## Setup

Add the server to your OpenCode config (`opencode.json`):

```json
{
  "mcp": {
    "pomidori": {
      "type": "local",
      "command": ["npx", "-y", "pomidori-mcp"],
      "enabled": true
    }
  }
}
```

## Tools

- `list_tasks` — open tasks (or all, with `include_completed: true`) with categories and pomodoro estimates
- `list_categories` — existing category tags
- `create_tasks` — create one or more tasks with title, optional description, estimated pomodoros, and categories; unknown category names are created automatically

## Database path

By default the server reads the app's database from the standard Tauri config directory:

- Linux: `$XDG_CONFIG_HOME/com.pomidori-clock.dev/pomidori_clock_local.db` (or `~/.config/...`)
- macOS: `~/Library/Application Support/com.pomidori-clock.dev/pomidori_clock_local.db`
- Windows: `%APPDATA%\com.pomidori-clock.dev\pomidori_clock_local.db`

Set `POMIDORI_DB` to override the path.

## Example prompt

> Read this meeting transcript, extract the development tasks, and add them to Pomidori Clock with sensible pomodoro estimates and categories.

## Notes

- Tasks are written under whichever account is active in the app locally. Guest tasks never sync to the cloud.
- Desktop only; the Android app's database is not reachable from this server.
