# LZ12

[简体中文](README.zh-CN.md) · [Linux installer](install.sh) · [MIT](LICENSE) · [Releases](https://github.com/lz12lab/LZ12/releases)

LZ12 is a self-hosted web workspace for **Codex CLI, Claude Code, Google Antigravity and Muse AI**. Start a task in one assistant, review what will be shared, and let another continue in the same folder and chat. The built-in vault lets you grant one credential action to a project chat and review its use in an audit log.

English is the default. Choose **Settings → Language → 简体中文** for Chinese. The preference stays in this browser.

## Quick start on Linux

Run as a regular user on a personal Linux machine. The installer targets Debian and Ubuntu on x86-64 and ARM64.

```bash
curl -fsSL https://raw.githubusercontent.com/lz12lab/LZ12/v1.4.0/install.sh | bash
```

To inspect the installer first, [read the script](install.sh) or download and run it separately.

```bash
curl -fsSLo install.sh https://raw.githubusercontent.com/lz12lab/LZ12/v1.4.0/install.sh
less install.sh
bash install.sh
```

1. Open **[http://127.0.0.1:3002](http://127.0.0.1:3002)**. If user systemd is unavailable, run `~/.local/bin/lz12` in a terminal first.
2. Sign into the CLI you want to use. In the LZ12 terminal run `codex login`, `claude auth login` or `agy login --no-browser`. For a remote Codex host, use `codex login --device-auth` if available. Check **Settings → Assistant accounts** after sign-in. If the Codex model list is empty, run `codex` once in the terminal, then refresh.
3. Open a trusted project folder under your home directory. Select an assistant, model and permission level before sending your first request.

The installer checks prerequisites, installs a checksum-verified private Node.js 24 runtime under `~/.local/share/lz12/node`, builds from the lockfile, installs missing CLIs and downloads Playwright Chromium. It may request sudo for missing system packages. It never signs into your accounts. On a server it uses Xvfb when available, otherwise Chromium can run headless.

### Agent rooms

Open **Agent teams → New room**. Name the room, choose its working folder, and add assistants. Start with read-only access. A member with edit access writes directly to that folder. You can invite or remove members during a discussion, then archive, restore or delete the room.

[![A fictional trail app review with four agents and Team sync](docs/images/teams.png)](docs/images/teams.png)

- Use **Open discussion** to let members respond in parallel, follow up or stay silent. Type `@` to direct a question. You can also choose a speaking order or one member when sync is off.
- **Team sync** is off by default and saved separately per room. With Muse AI in the room, new messages sync with the corresponding Muse app conversation. Phone messages can start a new discussion and invoke members with **their existing permissions**, including file edits. Only enable this for a trusted device and folder. Other providers participate through LZ12, without mirroring to their standalone apps.
- **Stop** ends local work and disables sync. Closing the page leaves the room running. Requests already sent to providers may still complete. Keep the call and time limits on to bound usage.
- Save sensitive material outside shared folders. Participants receive recent messages and summaries. Room history and generated memory files live under `LZ12/Rooms/<room-id>/` in the project. Private runtime state lives under `~/.local/state/lz12/teams/`.

### Context and handoffs

Ordinary chats and rooms automatically compact at 70% of the reported context window or an estimated local budget (≈). Click the context meter or type `/compact` when idle. Toggle automatic compaction separately for each chat or room.

LZ12 extracts goals, decisions, progress and possible tasks locally, then combines the summary with recent messages. No extra model call is needed. Check important details against the full history. Handoff previews include the summary unless you clear context. Review the preview before changing providers.

### Muse AI (optional)

The [Muse Gadget SDK](https://github.com/meta/muse-gadget-sdk) connects a nearby phone to a separate Linux bridge. Muse participates in chat and can exchange images. It receives selected handoffs and group context, without direct project, terminal, connector or vault access. A linked phone can still ask other members to act.

On a dedicated Debian or Ubuntu system with systemd, Python 3.10+, Bluetooth LE and sudo, run the downloaded installer with `LZ12_INSTALL_MUSE=1 bash install.sh`. This installs the pinned SDK, a service account, a local socket, a privileged Bluetooth pairing helper and a web UI on loopback port 3004. It requires the default workspace port 3002. Sign out and back in or reboot to refresh group membership. For remote use, add `-L 3004:127.0.0.1:3004` to the SSH tunnel.

In **Settings → Muse AI**, enter the SDK token only on the pairing page. Follow the phone prompts. Pairing may temporarily enable Bluetooth. Removing the local pairing does not erase cloud history. Remove the device and revoke its token in Muse as well.

### Google Antigravity

With Antigravity selected, type `/usage` or choose it in account settings to check remaining quota and reset times. LZ12 queries the CLI directly without sending a chat message.

[![Switch assistants in the same chat](docs/images/assistants.png)](docs/images/assistants.png)

Choose **Settings → Antigravity → Sign in** or run `agy login --no-browser` in the terminal. Complete Google authorization and paste the code only into that terminal. Refresh account status. Choose **Antigravity** in the composer to start or hand off a chat. LZ12 uses the official CLI's ACP server for streamed messages, session resume, model settings, permission requests and session-scoped MCP tools. Available models and thinking levels depend on the account. Antigravity's own permission rules apply. Plan mode is not an OS sandbox.

The installer downloads Antigravity CLI 1.6.3 for Linux x64 or ARM64 if missing and verifies SHA-512. Set `LZ12_INSTALL_AGY=0` to skip this download. See [Google's ACP guide](https://antigravity.google/docs/ide/extensions/acp/).

### Remote access

**Keep LZ12 on loopback.** This is a single-user application with a host shell, file access and no application login. Anyone with access to its HTTP endpoint can act as the service account. Avoid shared hosts, public port forwarding and unauthenticated proxies.

From your computer, replace the SSH destination below with your own.

```bash
ssh -N -L 3002:127.0.0.1:3002 -L 3003:127.0.0.1:3003 user@server
```

Open the same loopback URL locally. For Google OAuth, add `-L 34129:127.0.0.1:34129` to the tunnel. The SSH view inside LZ12 opens a shell on the machine running the service. Its optional OpenSSH mode requires a local SSH server with an Ed25519 host key.

## Screenshots

These screenshots use a fictional demo project. Select an image for the full resolution.

| Workspace | Assistant handoff |
| --- | --- |
| [![Workspace](docs/images/workspace.png)](docs/images/workspace.png) | [![Assistant handoff](docs/images/handoff.png)](docs/images/handoff.png) |

| Credential vault | Choose a credential in chat |
| --- | --- |
| [![Credential vault](docs/images/vault.png)](docs/images/vault.png) | [![Choose a credential in chat](docs/images/credential-picker.png)](docs/images/credential-picker.png) |

| File manager | Connectors |
| --- | --- |
| [![File manager](docs/images/files.png)](docs/images/files.png) | [![Connectors](docs/images/connectors.png)](docs/images/connectors.png) |

## Working across assistants

Choose the other assistant in the composer after the current task and queue finish. Preview and edit the handoff before sending. Switching alone sends nothing.

| Mode | What the next assistant receives |
| --- | --- |
| Default | Recent conversation, recorded file names and available plan progress |
| Compact | Short excerpts from the last two messages, file names and progress |
| Full handoff | All stored chat entries, plans, recorded tool inputs, outputs and edits, up to 200,000 characters |
| Clear context | No additional chat transcript |

Each assistant keeps its own native session. Returning to an assistant can restore its previous context. Coding assistants receive project memory and the current request. Muse AI receives the selected handoff and request. Attachments from previous turns are referenced by path in full handoffs. Review logs for secrets and check your model's context limit.

## Workspace tools

- **Project files** — create, edit, move, upload and download files. Restore trash items or permanently delete a selection.
- **Development** — inspect Git changes, review code, manage branches and worktrees, and open an interactive terminal.
- **Browser** — navigate a shared Chromium session, scroll, type directly and capture screenshots.
- **Automation** — browse locally available skills and cached plugins, save sites and schedule tasks while LZ12 is running.
- **Chat management** — pin, search, branch, archive or delete chats. Clear shared memory for all listed projects from Settings after reviewing the affected paths.

## Connectors

Open **Connectors**, choose a provider, then set the scope and permissions. Connections default to the current project and read-only access. Use `@` in the composer to mention an enabled connector. Tool results can become part of your chat.

| Provider | Setup |
| --- | --- |
| GitHub | Supply a narrowly scoped personal access token for the [official GitHub MCP server](https://github.com/github/github-mcp-server). |
| Gmail, Google Drive, Google Calendar | Enable the corresponding API in Google Cloud. Use [desktop OAuth credentials](https://developers.google.com/identity/protocols/oauth2/native-app) or a temporary access token. |
| Custom MCP | Enter a trusted HTTPS Streamable HTTP endpoint. Optional bearer token or X-API-Key. |

Write operations require approval. Custom MCP tools always ask for approval and rely on server annotations for read-only filtering. Review permissions at the provider too. Removing local credentials does not revoke tokens remotely.

## Credential vault

1. Open **Vault** in the sidebar. Set a master password and export an encrypted backup. Losing the password means losing access. A new entry needs just a name and a secret. It starts private.
2. To share an action, choose the allowed projects, target and operations. Require approval or enable automatic use. Pick from 17 preset SSH checks or an HTTPS status check against a fixed target. Verify the SSH host fingerprint through a trusted channel on first use.
3. In the composer, select **+ → Select credential** and choose an alias and action. Access lasts one turn by default. You can extend it to the current project, chat and assistant. Locking the vault revokes grants. Open **Audit log** to review grants, denials and outcomes.

**Trust boundary.** Tools request an alias and action. The browser uses Argon2id and AES-GCM to encrypt the vault. Decrypted secrets remain in browser memory while unlocked. The service briefly handles the selected credential during execution. The public build runs a separate process on a separate port under the same OS account. This provides no hardware isolation. Full access allows arbitrary SSH commands that can modify files or send data elsewhere. Prefer preset checks. Using the SSH password for sudo requires separate authorization.

Vault results mask the selected secret and common encodings including Base64, URL encoding and hex. This cannot cover every transformation, ordinary terminal output or outbound traffic. Connectors use separate storage. The encrypted file lives at `~/.local/state/lz12/vault/vault.json`. Adjacent `audit.jsonl` files store plaintext metadata including timestamps, assistant, project path, chat ID, alias, operation, target and outcome. Keep these files private and avoid sensitive aliases.

The vault listens on `127.0.0.1:3003` by default, one port above the workspace. Forward both ports as shown above for remote use. Set `LZ12_VAULT_PORT` at launch to change the port or `LZ12_VAULT=0` to disable the vault.

## Data and privacy

| Location | Contents |
| --- | --- |
| `~/Documents/LZ12` | Initial workspace |
| `<project>/MEMORY.md` | Shared, editable project memory |
| `<project>/LZ12/` | Chats, session JSON, attachments, screenshots and project metadata |
| `~/.local/state/lz12/` | Project index, trash, connector vault and local key |
| `~/.local/share/lz12/` | Installer-managed app, optional runtime and CLI binaries |

Opening a project can create these files. Check Git status before publishing any project, especially its root memory file. Native CLI sessions remain in their own stores. Chat deletion preserves edited exports, attachments and native CLI history. Clearing memory resets project memory and local summaries while preserving history.

Connector credentials are encrypted at rest. The key is stored under the same OS account, so protect the entire account and its backups. A full-access agent or shell can read that account's files. Requests, attachments and tool results can reach the selected AI provider or connected service. Use a separate OS account for sensitive work.

## Installation options

Set these variables when running the downloaded installer with Bash.

| Variable | Default | Use |
| --- | --- | --- |
| `LZ12_PORT` | `3002` | Pick a free loopback port |
| `LZ12_SERVICE` | `1` | Set to `0` for foreground launch only |
| `LZ12_INSTALL_CLI` | `1` | Set to `0` to manage all three CLIs yourself |
| `LZ12_INSTALL_MUSE` | `0` | Set to `1` to install the optional Muse AI pairing service |
| `LZ12_INSTALL_BROWSER` | `1` | Set to `0` to skip Chromium |
| `LZ12_SOURCE_DIR` | Release tag | Install from a trusted local checkout |

For the user service, use `systemctl --user status lz12` and `journalctl --user -u lz12`. On systemd hosts the default installer enables lingering with `loginctl enable-linger` and may request sudo. This starts the user manager at boot and keeps **all enabled services for this account** running after logout. The home directory must be available at boot. Check `loginctl show-user "$USER" -p Linger` for `Linger=yes`. Use `LZ12_SERVICE=0` on a fresh install to skip this setup. To stop automatic startup, run `systemctl --user disable --now lz12`. Reinstallation keeps the previous app under the installation directory. Back up project and state files separately before upgrades.

## Development

Use Node.js 24+, npm, Python 3, Bash and Git. Install the CLIs separately for real assistant sessions.

```bash
npm ci --ignore-scripts
npm test
npx playwright install chromium
npm run regression
npm start
```

The tests use temporary projects, simulated CLI responses and mock providers. They do not require personal tokens. The UI regression suite checks both languages. Keep ports 19286 and 34129 free while testing.

LZ12 is an independent project. It is unaffiliated with OpenAI, Anthropic, Google and GitHub.

## License

LZ12 is licensed under the [MIT License](LICENSE). Third-party software and services remain subject to their own licenses and terms.
