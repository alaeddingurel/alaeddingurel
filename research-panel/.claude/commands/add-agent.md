---
description: Add a new built-in research agent end to end
argument-hint: <role, e.g. "statistician who checks significance and effect sizes">
---
Add a new built-in agent for: $ARGUMENTS

Follow the "New agent" recipe in CLAUDE.md: roster entry (key, name, role, description, report_kind, color,
sprite with an accessory, allowed_tools, a role prompt ending in a "Deliverable (final message, Markdown)"
outline), quick tasks in LaunchDialog.tsx, a mock behaviour in runner/mock.py, and optionally a slash
command in workspace.COMMANDS. Then run /verify and add an entry to UPDATES.md.
