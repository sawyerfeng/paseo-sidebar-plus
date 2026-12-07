# Sidebar Plus for Paseo

An enhanced custom sidebar view for Paseo with colorful provider icons for open conversations (Claude, Antigravity, OpenAI Codex, Gemini, GitHub Copilot, OpenCode, DeepSeek, Pi, Muse, Cursor) and terminals, a live running section, search, and quick workspace actions. Leaves Paseo's default sidebar completely untouched.

![Sidebar Plus display settings in English](assets/settings-en.png)

[Sidebar preview in Simplified Chinese](assets/screenshot.png)

## Features

- **Dedicated clickable session icon row** below each workspace's host name and Git branch
- **Top Running section** for active turns, background work, and permission-waiting agents
- **Sticky search** across workspaces, projects, and branches + one-click collapse/expand all projects
- **Expandable workspace drawer** showing every conversation title and terminal (with one-click terminal close)
- **Unread finished indicator** on workspace cards that clears as soon as you open the workspace
- **Quick pin/unpin**, per-project pagination, automatic empty-project hiding, and relative activity timestamps
- **Device-local settings** under **Settings → Plugins → Sidebar Plus**

Sidebar Plus follows Paseo’s display language. The interface is available in English and Simplified Chinese, with English as the fallback.

## Installation

### From GitHub

```bash
paseo plugin add git:sawyerfeng/paseo-sidebar-plus
```

### Local development

```bash
npm install
npm run typecheck
paseo plugin install /absolute/path/to/paseo-sidebar-plus
paseo plugin reload sidebar-plus
```

After installing, open **Settings → Sidebar → Sidebar view** and select **Sidebar Plus**.

## Requirements

- Paseo `>=0.18.0`

## License

MIT
