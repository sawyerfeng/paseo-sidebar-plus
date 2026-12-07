# Sidebar Plus

Adds an enhanced custom sidebar view for Paseo with colorful provider icons for open conversations and terminals, a live running section, search, and quick workspace controls, without modifying Paseo's default sidebar.

## How it works

The plugin registers a client-only **Sidebar Plus** view (selected under Settings > Sidebar > Sidebar view):

- Sticky search bar across workspace titles, project names, and Git branches, paired with a one-click collapse/expand all projects control.
- Top running section listing conversations that are actively running, executing background work, or waiting for approval, with direct navigation.
- Project sections separated by dividers, sorted by most recent workspace activity by default (or alphabetically by project name), with running counts, automatic hiding of empty projects, and configurable per-project workspace pagination.
- Workspace cards showing status indicators, host names, Git branches, relative activity times, an unread finished indicator that clears once opened, quick pin/unpin controls, a dedicated clickable row of brand-colored provider and terminal icons below the host name, and an expandable drawer listing individual conversation titles and terminals (with one-click terminal close).

Built-in provider icons cover Claude, Antigravity, Codex (OpenAI), Gemini, GitHub Copilot, OpenCode, DeepSeek, Pi / Oh My Pi, Muse, and Cursor, with a fallback icon for other providers.

## Setup

Requires Paseo 0.18.0 or later on desktop, web, iOS, or Android. No daemon subprocess, accounts, tokens, or external tools are required.

After installing, open Settings > Sidebar > Sidebar view and select **Sidebar Plus**. Display options are configured under Settings > Plugins > Sidebar Plus and stored locally on each device. The interface follows Paseo’s display language and supports English and Simplified Chinese, with English as the fallback.

## Capabilities, data access, and limitations

- Reads client-cached project, workspace, agent, and terminal state from connected Paseo hosts only.
- Uses Paseo client APIs to open workspaces, agents, and terminals, toggle workspace pinning, and close terminals when explicitly triggered by the user.
- Makes no external network requests, downloads no software, and sends no data outside Paseo.
- Terminal counts require a host that supports Paseo's terminal collection API; on older hosts, conversation icons continue to render normally.
- Leaves Paseo's default sidebar untouched; switch back to Default view at any time under Settings > Sidebar > Sidebar view.
