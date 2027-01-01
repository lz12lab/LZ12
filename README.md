# LZ12

[简体中文](README.zh-CN.md) · [Linux installer](install.sh) · [MIT](LICENSE) · [Releases](https://github.com/lz12lab/LZ12/releases)

LZ12 is a self-hosted web workspace for **Codex CLI, Claude Code, Google Antigravity and Muse AI**. Start a task in one assistant, review what will be shared, and let another continue in the same folder and chat. The built-in vault lets you grant one credential action to a project chat and review its use in an audit log.

English is the default. Choose **Settings → Language → 简体中文** for Chinese. The preference stays in this browser.

## Quick start on Linux

Run as a regular user on a personal Linux machine. The installer targets Debian and Ubuntu on x86-64 and ARM64.

```bash
curl -fsSL https://raw.githubusercontent.com/lz12lab/LZ12/v1.10.0/install.sh | bash
```

To inspect the installer first, [read the script](install.sh) or download and run it separately.

```bash
curl -fsSLo install.sh https://raw.githubusercontent.com/lz12lab/LZ12/v1.10.0/install.sh
less install.sh
bash install.sh
```

The installer asks two things at the start, then runs on its own:

- **Where will you open LZ12 from?** This computer only, your home network, or anywhere through Tailscale.
- **A panel password.** Required for the home network and Tailscale, optional for this computer only.

1. Open the address printed at the end (with a QR code for phones). On this computer it is **[http://127.0.0.1:3002](http://127.0.0.1:3002)**. If user systemd is unavailable, run `~/.local/bin/lz12` in a terminal first.
2. Sign into the CLI you want to use. In the LZ12 terminal run `codex login`, `claude auth login` or `agy login --no-browser`. For a remote Codex host, use `codex login --device-auth` if available. Check **Settings → Assistant accounts** after sign-in. If the Codex model list is empty, run `codex` once in the terminal, then refresh.
3. Open a trusted project folder under your home directory. Select an assistant, model and permission level before sending your first request.

The installer checks prerequisites, installs a checksum-verified private Node.js 24 runtime under `~/.local/share/lz12/node`, builds from the lockfile, installs missing CLIs and sets up Google Chrome Stable and its desktop dependencies on Debian/Ubuntu. It may request sudo for missing system packages. If an optional component (an assistant CLI or Chrome) fails to install, LZ12 is still installed and the installer lists what is missing.

**Troubleshooting.** Run `~/.local/bin/lz12-doctor`. It checks the service, sign-in, network entries and assistants and says how to fix each problem. The install log is `~/.local/state/lz12/install.log`. Running the install command again is safe and keeps your data.

Sign in to AI providers separately. For a minimal installation, set `LZ12_INSTALL_BROWSER=0` to skip browser setup.

### Google Chrome and server usage

[![Chrome beside an Atlas project, with CPU, RAM and disk meters at lower left](docs/images/browser.png)](docs/images/browser.png)

Open the globe in the toolbar. Choose **Manual** before signing in. You can type directly in Chrome, paste text and scroll. Manual mode pauses LZ12 browser tools across chats in the project and stays selected after reopening. Close sensitive tabs before confirming **AI control**. Switching restarts Chrome and can discard unsaved form data. Refresh the LZ12 page after upgrading.

Each project folder gets a separate Chrome profile under `~/.local/state/lz12/chrome/`. Persistent cookies can survive restarts. Sites may still require a new sign-in. Old temporary Chromium sessions are not imported. **Treat these profiles like credentials.** Keep them out of repositories and shared backups. AI control can use signed-in sites. Manual mode does not isolate the profile from shell commands running as the same OS user.

The installer reuses Google Chrome Stable when present. Otherwise it verifies Google's signed package metadata and the package checksum before installation. Manual mode uses a private Xvfb display with Openbox, xdotool, xclip and Pillow. AI control uses Playwright with Chrome and can run headless. No extra remote desktop port is needed.

The sidebar shows recent CPU usage, memory in use and disk usage on the filesystem containing the server account's home folder. Hover for available and total memory or disk space. The meters refresh about every four seconds while the page is visible. Amber starts at 75%, red at 90%. A dash means no current reading.

### Agent rooms

Open **Agent teams → New room**. Name the room, choose its working folder, and add assistants. Start with read-only access. A member with edit access writes directly to that folder. You can invite or remove members during a discussion, then archive, restore or delete the room.

[![A fictional trail app review with four agents and Team sync](docs/images/teams.png)](docs/images/teams.png)

- Use **Open discussion** to let members respond in parallel, follow up or stay silent. Type `@` to direct a question. You can also choose a speaking order or one member when sync is off.
- **Team sync** is off by default and saved separately per room. With Muse AI in the room, new messages sync with the corresponding Muse app conversation. Phone messages can start a new discussion and invoke members with **their existing permissions**, including file edits. Only enable this for a trusted device and folder. Other providers participate through LZ12, without mirroring to their standalone apps.
- **Stop** ends local work and disables sync. Closing the page leaves the room running. Requests already sent to providers may still complete. Keep the call and time limits on to bound usage.
- Save sensitive material outside shared folders. Participants receive recent messages and summaries. Room history and generated memory files live under `LZ12/Rooms/<room-id>/` in the project. Private runtime state lives under `~/.local/state/lz12/teams/`.

### Context and handoffs

Claude Code, Codex and Antigravity manage and compact their own context in ordinary chats; LZ12 keeps their native session and shows the usage the model reports, when available.

Agent rooms, third-party models and Muse AI still use LZ12's compaction at 70% of the reported context window or an estimated local budget (≈). Click the context meter or type `/compact` when idle, and toggle automatic compaction per chat or room. LZ12 extracts goals, decisions, progress and possible tasks locally, then combines the summary with recent messages. No extra model call is needed. Check important details against the full history. Handoff previews include a summary of long chats unless you clear context. Review the preview before changing providers.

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

Choose during installation, or change later in **Settings → Sign-in and security → Network access**. Upgrades keep the current choice. Without a terminal, set `LZ12_ACCESS=local`; remote choices need a password to exist first.

- **This computer only.** Listens on `127.0.0.1`. Use an SSH tunnel from elsewhere.
- **Home network.** Also listens on the private LAN address and accepts the same subnet. This is plain HTTP: others on that network could capture your password and data. Use it only on a network you trust.
- **Tailscale.** The installer installs Tailscale if needed, shows a QR code to sign in, and waits for your phone or computer to join. **Every untagged device signed in to your Tailscale account can reach the panel**; devices shared with you or owned by others cannot. Traffic is encrypted by Tailscale. The host needs a standard `tailscale0` interface and must not be a tagged node.

### Password and two-step verification

Remote entries stay closed until a password is set. Set or reset it on the host with `~/.local/bin/lz12-passwd` (`unlock`, `off2fa`, `disable`, `status`). Only a scrypt hash is stored. Five wrong attempts from one address lock it for 15 minutes, doubling up to 24 hours; 20 failures within an hour pause all new sign-ins for an hour. Two-step verification with an authenticator app is optional and turned on in Settings.

Anyone who can sign in can use the host shell and files. Do not publish the panel to the internet, through Funnel or through a reverse proxy.

The vault, Muse pairing and OAuth callbacks stay on loopback. Use the tunnel below and open the loopback workspace for those flows.

### SSH tunnel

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

## Adding to a running turn

While Claude, Codex or Antigravity is working, press Enter or select **Add now** to send more instructions into the current turn. The assistant reads them without stopping, usually after its current step. Press Ctrl+Enter (Command+Enter on macOS) or select **Queue** to send after the turn ends. Muse AI only queues. A message that changes plan mode is queued too. Attachments, credential references and container access wait until the turn ends.

## Third-party models

Add an OpenAI-compatible endpoint (DeepSeek, Qwen, Kimi and others) under **Settings → Custom models**. Enter a provider name, base URL and API key, then type the model IDs or fetch them from the endpoint. LZ12 also reads the endpoint's model list every 10 minutes and adds new chat models (filtered by name, without image input). Each provider appears in the assistant list and works in chats, handoffs, agent rooms, teams and code review. For reviews the server collects the Git changes and the model stays read-only. Image input is enabled per model.

These models run through [OpenCode](https://opencode.ai), installed with LZ12. Settings and keys are stored unencrypted in `~/.local/state/lz12/custom-models.json`, readable only by your system account, and written to a temporary config file while a task runs. Messages, attachments and file contents read by tools are sent to the endpoint you configure. Docker access grants do not support third-party models yet.

## Remaining usage

The composer shows remaining limits and reset times for Claude Code, Codex and Antigravity, and the account balance for DeepSeek's official endpoint. Checking usage does not spend model tokens. It refreshes every minute while the page is open.

## Working across assistants

Choose the other assistant in the composer after the current task and queue finish. Preview and edit the handoff before sending. Switching alone sends nothing.

| Mode | What the next assistant receives |
| --- | --- |
| Default | Recent conversation, recorded file names and available plan progress |
| Compact | Short excerpts from the last two messages, file names and progress |
| Full handoff | All stored chat entries, plans, recorded tool inputs, outputs and edits, up to 200,000 characters |
| Clear context | No additional chat transcript |

Each assistant keeps its own native session. Returning to an assistant can restore its previous context. Coding assistants receive project memory and the current request. Muse AI receives the selected handoff and request. Attachments from previous turns are referenced by path in full handoffs. Review logs for secrets and check your model's context limit.

## Skill store

Open **Skill store** to browse skills and MCP connectors from [lz12lab/store](https://github.com/lz12lab/store), filter by category, and install a skill for Claude, Codex or Antigravity. You can also import a skill folder or zip from this computer. Review the files and warnings before installing: a skill can direct an assistant to run commands. Set `LZ12_STORE` to another `owner/repo` or a local directory to use your own catalog.

The browser tools include `browser_upload`, which attaches a non-hidden file from the current project (up to 50 MB) to a web page after you confirm it in LZ12.

## Docker Manager

Open **Docker Manager** in the sidebar. Choose the local engine or an SSH or Unix socket context configured in the Docker CLI. The default installer reuses an available Docker installation. The rest of LZ12 also works without Docker.

![Docker Manager with synthetic demo services](docs/images/docker.png)

- Check container health, CPU, memory and logs. Open a terminal, edit files, restart a service or commit an image. Recreating a container discards writable-layer changes. Use a Dockerfile or a volume for lasting changes.
- Manage images, registries, networks and volumes. Validate Compose files before deploying. Configuration rollback cannot restore database contents. Volume restores overwrite matching files.
- Work with PostgreSQL, MySQL/MariaDB, SQLite and MongoDB using the clients, backup tools and permissions available inside the container. Redis has an overview. Make an independent backup and test recovery before editing data. Terminal commands have no automatic backup.

### Delegate a container to an assistant

Open a container, choose **Ask AI → Ask each time → Add to chat**, review the draft and send it. In regular Codex, Claude Code and Antigravity chats, the `docker_manage` grant covers the selected engine and container for one turn.

![Per-container AI permissions with synthetic data](docs/images/docker-ai.png)

**Read only** covers status, resource usage, recent logs and database schema. **Ask each time** prompts before other actions. **Can edit** allows file reads, writes, permission changes, backups and database commands. **Full access** adds arbitrary container commands, lifecycle actions and image commits.

> Grants apply only to this tool. Processes with host shell or Docker socket access may still operate the engine directly. Database commands can carry administrator privileges, mounts may expose host files, and logs or query results may reach your model provider. Keep the workspace and Docker API off the public internet. The audit log at `~/.local/state/lz12/docker/audit.jsonl` omits raw commands and SQL. Protect the plaintext backups and Compose files stored per context under the same directory.

### Optional rootless engine

Use the following command as a regular user to install a user-level engine.

```bash
curl -fsSLo install.sh https://raw.githubusercontent.com/lz12lab/LZ12/v1.10.0/install.sh
LZ12_INSTALL_DOCKER=rootless bash install.sh
```

This option targets systemd-based Debian and Ubuntu on amd64 and arm64. It needs sudo for dependencies and user lingering, plus at least 65,536 subordinate IDs each in `/etc/subuid` and `/etc/subgid`. The installer verifies the Docker repository signature and package hashes, installs the engine under `~/.local/share/lz12/docker/` and adds missing Compose and Buildx plugins. It does not add you to the docker group or expose a Docker TCP port. LZ12 upgrades reuse the engine. Maintain its version separately.

```bash
systemctl --user status lz12-docker
~/.local/share/lz12/docker/bin/docker -H "unix:///run/user/$(id -u)/docker.sock" ps
```

## Workspace tools

- **Project files** — create, edit, move, upload and download files. Restore trash items or permanently delete a selection.
- **Resumable uploads** — chat attachments (up to 2 GB per file) and file manager uploads (no size limit) show progress and resume after a disconnect. After reloading the page, choose the same file again to continue. Images over 5 MB are given to assistants by path.
- **Project names** — rename a project from its sidebar menu. Only the name shown in LZ12 changes; the folder stays the same.
- **Development** — inspect Git changes, review code, manage branches and worktrees, and open an interactive terminal.
- **Browser** — switch between manual and AI control, navigate tabs, type, scroll and take screenshots.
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
| `LZ12_ACCESS` | Ask | `local`, `lan` or `tailscale` |
| `LZ12_PORT` | `3002` | Pick a free loopback port |
| `LZ12_SERVICE` | `1` | Set to `0` for foreground launch only |
| `LZ12_INSTALL_DOCKER` | `auto` | `auto` or `0` skip engine installation. Use `rootless` or `1` to install a user service |
| `LZ12_INSTALL_CLI` | `1` | Set to `0` to manage all three CLIs yourself |
| `LZ12_INSTALL_MUSE` | `0` | Set to `1` to install the optional Muse AI pairing service |
| `LZ12_INSTALL_BROWSER` | `1` | Set to `0` to skip Chrome and its desktop packages |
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

The tests use temporary projects, simulated CLI responses and mock providers. They do not require personal tokens. For the integrated browser tests, install Google Chrome Stable and run `node chrome-test.mjs`. On Linux with the desktop packages installed, use `TEST_DESKTOP=1 xvfb-run -a node chrome-test.mjs` to also check manual input, cookie persistence and browser tool suspension. The UI regression suite checks both languages. Keep ports 19286 and 34129 free while testing.

LZ12 is an independent project. It is unaffiliated with OpenAI, Anthropic, Google and GitHub.

## License

LZ12 is licensed under the [MIT License](LICENSE). Third-party software and services remain subject to their own licenses and terms.
