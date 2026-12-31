# LZ12

[English](README.md) · [Linux 安装脚本](install.sh) · [MIT](LICENSE) · [发布版本](https://github.com/lz12lab/LZ12/releases)

LZ12 是一款自托管的 Web 工作台，把 Codex CLI、Claude Code、Google Antigravity 和 Muse AI 放在同一个界面里。你可以在同一个项目、同一条聊天中切换助手，预览和编辑即将交接的内容。 内置密钥仓库支持按项目、会话和操作授权，并记录调用结果。

首次启动显示英文。点击 **Settings → Language → 简体中文** 即可切换，浏览器会保存选择。切换时页面会刷新，请先保存草稿。

## Linux 一键安装

使用普通用户运行，支持 Debian 和 Ubuntu 的 x86-64、ARM64 环境。请勿使用 root 身份运行。

```bash
curl -fsSL https://raw.githubusercontent.com/lz12lab/LZ12/v1.9.0/install.sh | bash
```

也可以先[查看脚本](install.sh)，再下载执行。

```bash
curl -fsSLo install.sh https://raw.githubusercontent.com/lz12lab/LZ12/v1.9.0/install.sh
less install.sh
bash install.sh
```

脚本会检查基础依赖，将校验过的 Node.js 24 独立安装在 `~/.local/share/lz12/node`，按需安装缺少的 CLI 和 官方 Google Chrome 稳定版及桌面依赖，构建应用，并在用户级 systemd 可用时启动服务。缺少系统软件包时可能需要 sudo。没有 systemd 时，运行 `~/.local/bin/lz12` 启动。

1. 选择访问方式（见[远程使用](#远程使用)）。仅本机模式请在安装机器打开 [http://127.0.0.1:3002](http://127.0.0.1:3002)。
2. 打开终端，按需运行 `codex login`、`claude auth login` 或 `agy login --no-browser`。远程主机上的 Codex 可尝试 `codex login --device-auth`。完成后在设置里刷新账号状态。如果 Codex 模型列表为空，在终端运行一次 `codex` 后刷新。
3. 打开个人目录下的可信文件夹，选择助手、模型和权限等级，开始对话。

### 智能体群聊

打开 **智能体团队 → 新建房间**，填写名称，选择工作文件夹和成员。建议先用只读权限。可编辑成员的修改会直接写入该文件夹。讨论中可以邀请或移出成员，房间支持归档、恢复和删除。

[![四位智能体协作评审虚构的徒步应用](docs/images/teams-zh.png)](docs/images/teams-zh.png)

- **自由发言**允许成员同时回复、互相补充或保持沉默。输入 @ 可以点名。关闭联动后还可以选择依次发言或指定成员。
- **全员联动**默认关闭，每个房间独立保存开关。有 Muse AI 的房间会与手机端对应会话同步新消息。手机消息可以唤醒已结束的讨论，并按成员已有权限调用它们，包括修改文件。只在信任的设备和文件夹中启用。其他服务商通过 LZ12 参与，不会同步到各自的独立 App。
- **停止**会终止本地任务并关闭联动。离开页面不会停止讨论，已经发给服务商的请求仍可能完成。建议保留发言次数与超时保护，避免额外消耗。
- 参与者会收到近期消息和摘要。完整记录与自动生成的记忆文件在项目的 `LZ12/Rooms/<房间编号>/` 下，运行状态在 `~/.local/state/lz12/teams/` 下。请勿在共享范围内存放敏感资料。

### 上下文压缩和交接

Claude Code、Codex 和 Antigravity 的普通对话由它们自己管理和压缩上下文；LZ12 保留原生会话，并在拿得到数据时显示模型报告的用量。

群聊、第三方模型和 Muse AI 仍使用 LZ12 的压缩：模型报告的上下文用量或本地估算预算（≈）达到 70% 时触发。空闲时点击上下文用量或输入 `/compact` 即可手动压缩，每个对话和房间都能独立关闭自动压缩。LZ12 在本地增量提取目标、决定、进度和待办线索，配合近期消息使用，不额外调用模型。重要细节请对照完整记录核实。切换助手时，较长的对话会在交接预览中附上摘要，选择清空上下文可不传递历史。

### Muse AI（可选）

通过 [Muse Gadget SDK](https://github.com/meta/muse-gadget-sdk) 将手机与独立的 Linux 桥接服务配对。Muse 支持聊天、图片收发、经确认的交接和群聊上下文。它不能直接读写项目、调用终端、连接器或密钥仓库。开启联动后，手机仍可以请求其他成员按已有权限执行操作。

在支持 systemd、Python 3.10 及以上版本、低功耗蓝牙和 sudo 的独立 Debian 或 Ubuntu 主机上，下载脚本后运行 `LZ12_INSTALL_MUSE=1 bash install.sh`。此选项会安装固定版本的 SDK、独立服务账号、本地套接字、具有系统权限的蓝牙配对辅助服务和仅监听本机 3004 端口的配对页面。工作台需使用默认端口 3002。重新登录系统或重启后，用户组权限生效。远程使用时，在 SSH 隧道中增加 `-L 3004:127.0.0.1:3004`。

打开 **设置 → Muse AI**，只在配对页输入 SDK 令牌，并按提示在手机确认。配对期间可能临时启用蓝牙。解除本地配对不会清除云端历史，还需在 Muse 端移除设备并撤销令牌。

### Google Antigravity

切换至 Antigravity 后，在输入框输入 `/usage` 或在账号设置中点击该命令，即可查询剩余额度与重置时间。查询直接调用 CLI，不会发送为聊天消息。

[![在同一聊天中切换助手](docs/images/assistants.png)](docs/images/assistants.png)

在**设置 → Antigravity → 登录**中打开授权终端，或手动执行 `agy login --no-browser`。完成 Google 授权后，验证码只粘贴到该终端。刷新登录状态，在输入框选择 **Antigravity** 新建对话或交接。LZ12 通过官方 CLI 的 ACP 接口处理流式消息、续接、模型设置、审批和会话级 MCP 工具。模型与思考等级取决于账号。Antigravity 自身的权限规则仍然生效，计划模式不提供系统级沙箱。

安装脚本会在缺少 agy 时下载适用于 Linux x64 或 ARM64 的 Antigravity CLI 1.6.3 并验证 SHA-512。可设置 `LZ12_INSTALL_AGY=0` 跳过。参见 [Google ACP 文档](https://antigravity.google/docs/ide/extensions/acp/)。

### 远程使用

**安装时选择访问方式。** 首次安装回车默认仅本机访问。升级默认沿用原模式和设备授权。无交互终端时可设置 `LZ12_ACCESS=local`、`ssh` 或 `tailscale`。前两项仅监听本机回环地址，SSH 模式会打印隧道命令，保留现有 SSH 配置。

### Tailscale

1. 先让手机或电脑加入自己的 Tailscale 网络。服务器安装时选 **3**。若未安装 Tailscale，脚本会调用[官方 Linux 安装程序](https://tailscale.com/install.sh)，启用新服务的开机自启，首次登录时关闭接收 DNS 配置和子网路由。已在线的节点直接复用，已暂停的节点和原有自启设置保持不变。
2. 首次登录请打开终端中的私密链接或扫描二维码，按需在管理后台批准设备。然后从列表选择允许访问的**客户端** IPv4，多个地址用英文逗号分隔。请确保 Tailscale 访问策略允许访问工作台端口，安装器不会修改策略。
3. 在授权设备上打开终端显示的 `http://<服务器的 Tailscale IP>:3002/`。使用数字 IPv4 地址，传输由 Tailscale 加密。服务器需要标准 Linux `tailscale0` 网卡。

**请只授权个人设备。** LZ12 没有独立的网页登录认证，能使用授权设备的人也能操作主机终端和文件。避免共享主机、公开转发、Funnel 或未认证的反向代理。额外监听端口约每 15 秒根据本机 Tailscale 状态核对服务器节点 ID、客户端 IP 与节点 ID。校验失败时暂停远程访问，保留本机入口。断开连接不会取消运行中的任务。

重新运行下载的脚本并指定客户端 IP，可替换整个授权列表。改选 **1** 可关闭远程入口，Tailscale 仍保留并维持连接。手动启动的工作台需重启才能生效。以下命令按需二选一，示例地址请替换成自己的设备地址。

```bash
LZ12_ACCESS=tailscale LZ12_TS_PEERS='100.100.10.2,100.100.10.3' bash install.sh
LZ12_ACCESS=local bash install.sh
```

密钥仓库、Muse 配对和 OAuth 回调仍保留在本机。使用这些功能时请通过下面的隧道打开回环地址上的工作台。

### SSH 隧道

在自己的电脑上建立 SSH 隧道，将下方目标替换为实际账号和服务器。

```bash
ssh -N -L 3002:127.0.0.1:3002 -L 3003:127.0.0.1:3003 user@server
```

然后在本机打开同一个回环地址。Google OAuth 还需要添加 `-L 34129:127.0.0.1:34129`。应用里的 SSH 入口默认打开运行 LZ12 的主机终端，可选 OpenSSH 模式需要本机 SSH 服务和 Ed25519 主机密钥。

## 界面截图

### 官方 Chrome 与服务器资源监控

[![项目右侧的 Chrome 和左下角的 CPU、内存、磁盘用量](docs/images/browser-zh.png)](docs/images/browser-zh.png)

点击工具栏的地球图标，登录前先选**人工**。在 Chrome 里可以直接输入、粘贴和滚动。人工模式会暂停该项目所有对话的 LZ12 浏览器工具，重新打开后仍保持人工模式。切回 **AI 控制**前请关闭敏感页面并确认授权。切换时 Chrome 会重启，未提交的表单可能丢失。升级后请刷新 LZ12 页面。

每个项目目录都有独立的 Chrome 配置，保存在 `~/.local/state/lz12/chrome/`。持久 Cookie 可以跨重启保留，网站仍可能要求重新登录。旧版 Chromium 的临时登录状态不会迁移。**请像保管密码一样保护这些文件**，避免提交到仓库或放进共享备份。AI 控制可以操作已登录的网站。人工模式无法阻止同一系统账号下的终端命令访问配置文件。

Debian 和 Ubuntu 安装脚本优先复用已安装的官方 Chrome 稳定版。首次安装会验证 Google 的软件包索引签名和下载包校验值。人工模式使用独立的 Xvfb 显示环境、Openbox、xdotool、xclip 和 Pillow，无需额外开放远程桌面端口。AI 模式由 Playwright 控制 Chrome，也可无头运行。设置 `LZ12_INSTALL_BROWSER=0` 可跳过浏览器和桌面依赖安装。

侧边栏左下角显示服务器近期 CPU 使用率、内存占用率和主目录所在分区的磁盘使用率。鼠标悬停可查看内存和磁盘的可用量与总量。页面可见时约每 4 秒刷新一次，达到 75% 显示橙色，达到 90% 显示红色，暂无数据时显示横线。


以下截图使用虚构的演示项目。点击图片查看原图。

| 聊天工作台 | 跨助手交接 |
| --- | --- |
| [![聊天工作台](docs/images/workspace.png)](docs/images/workspace.png) | [![跨助手交接](docs/images/handoff.png)](docs/images/handoff.png) |

| 密钥仓库 | 在对话中选择凭据 |
| --- | --- |
| [![密钥仓库](docs/images/vault.png)](docs/images/vault.png) | [![在对话中选择凭据](docs/images/credential-picker.png)](docs/images/credential-picker.png) |

| 文件管理器 | 连接器 |
| --- | --- |
| [![文件管理器](docs/images/files.png)](docs/images/files.png) | [![连接器](docs/images/connectors.png)](docs/images/connectors.png) |

## 运行中插话

Claude、Codex 或 Antigravity 运行时，按 Enter 或点“插话”，可把补充内容发进当前任务。助手不会中断，通常在当前步骤结束后读到。按 Ctrl+Enter（macOS 为 Command+Enter）或点“排队”，则在本轮结束后发送。Muse AI 只能排队。切换了计划模式的消息也会排队。附件、密钥引用和容器授权需等本轮结束。

## 第三方模型

在**设置 → 自定义模型**中添加 OpenAI 兼容接口（例如 DeepSeek、Qwen、Kimi）：填写服务商名称、接口地址和 API Key，再手动填写或从接口获取模型名。LZ12 还会每 10 分钟读取一次接口的模型列表，自动加入新的对话模型（按名称过滤，默认不支持图片）。服务商会直接显示在助手列表中，支持普通对话、交接、群聊、团队和代码审查。代码审查时由服务器收集 Git 改动，模型保持只读。图片需要在设置里按模型勾选开启。

模型由安装时附带的 [OpenCode](https://opencode.ai) 驱动。配置和密钥以明文保存在 `~/.local/state/lz12/custom-models.json`（仅当前系统账号可读），运行任务时会写入临时配置文件。消息、附件和工具读取的内容会发送给你填写的接口。Docker 授权暂不支持第三方模型。

## 剩余额度

输入框下方显示当前助手的剩余额度和重置时间：Claude Code、Codex、Antigravity，以及使用官方接口的 DeepSeek（显示账户余额）。查询不消耗模型额度。页面打开时每分钟刷新一次。

## 跨助手交接

等待正在运行的任务和队列结束，在输入框切换助手。发送下一条消息前，可以检查和编辑交接内容。

| 模式 | 交接范围 |
| --- | --- |
| 默认交接 | 最近对话、记录到的改动文件名和计划进度 |
| 精简交接 | 最近两条消息的节选、文件名和进度 |
| 完全交接 | 整条聊天中已保存的消息、计划、工具输入输出和改动记录，最多 20 万字符 |
| 清空上下文 | 不额外附加历史聊天 |

每个助手有独立的原生会话，切回时可以恢复之前的上下文。代码助手会使用项目记忆和本轮消息。Muse AI 只接收选定的交接内容和本轮消息。完全交接通过文件路径引用历史附件。发送前请检查敏感信息和模型容量。

## 技能商店

打开**技能商店**，可浏览 [lz12lab/store](https://github.com/lz12lab/store) 里的技能和 MCP 连接器，按分类筛选，把技能装给 Claude、Codex 或 Antigravity；也可以从本机导入技能文件夹或 zip。安装前请查看文件和提示：技能可能指挥助手执行命令。设置 `LZ12_STORE` 为其他 `owner/repo` 或本机目录，可使用自己的目录。

浏览器工具新增 `browser_upload`：经你在面板里确认后，把当前项目内的非隐藏文件（50 MB 以内）传到网页。

## Docker 管理器

从侧边栏打开 **Docker 管理器**，选择本机引擎或 Docker CLI 已配置的 SSH、Unix 套接字上下文。默认安装会复用已有 Docker，未安装 Docker 也可使用其他工作区功能。

![Docker 管理器，使用虚构的示例数据](docs/images/docker-zh.png)

- 查看容器状态、CPU、内存和日志，打开终端，编辑文件，启停容器或保存为镜像。重建容器会丢失可写层的改动，长期变更请写入 Dockerfile 或持久卷。
- 管理镜像、网络、卷和镜像仓库。先验证 Compose 配置再部署，回滚配置无法还原数据库。恢复卷会覆盖同名文件。
- 在数据库页操作 PostgreSQL、MySQL/MariaDB、SQLite 和 MongoDB。容器内需要相应的客户端、备份工具和访问权限。Redis 支持查看概况。修改前请独立备份并验证恢复，终端命令没有自动备份。

### 让 AI 协助管理

打开容器 → **交给 AI** → **每次确认** → **带入对话**，检查草稿再发送。普通 Codex、Claude Code 和 Antigravity 对话中的 `docker_manage` 授权限于所选引擎、容器和本轮请求。

![按容器授权，示例数据](docs/images/docker-ai-zh.png)

**只读**允许查看状态、资源、近期日志和数据库结构。**每次确认**会对其他操作询问授权。**可编辑**允许读写文件、修改权限、备份和执行数据库命令。**完全许可**还可执行任意容器命令、启停容器和提交镜像。

> 授权只约束此工具。拥有主机终端或 Docker 套接字权限的进程仍能直接操作引擎。数据库命令可能具有管理员权限，挂载目录可能暴露主机文件，日志和查询结果可能传给模型服务商。请限制访问，避免将工作区或 Docker API 暴露到公网。审计记录位于 `~/.local/state/lz12/docker/audit.jsonl`，不记录命令和 SQL 正文。请保护同目录下各上下文的明文备份和 Compose 配置。

### 可选安装无 root Docker

`LZ12_INSTALL_DOCKER=auto`（默认）或 `0` 跳过引擎安装。如需新装用户级引擎，使用普通账号执行以下命令。

```bash
curl -fsSLo install.sh https://raw.githubusercontent.com/lz12lab/LZ12/v1.9.0/install.sh
LZ12_INSTALL_DOCKER=rootless bash install.sh
```

适用于使用 systemd 的 Debian/Ubuntu（amd64、arm64）。需要 sudo 安装依赖和启用用户服务常驻，当前账号在 `/etc/subuid` 和 `/etc/subgid` 中各需至少 65,536 个从属 ID。脚本校验 Docker 仓库签名和包摘要，将引擎安装到 `~/.local/share/lz12/docker/`，并补装缺少的 Compose 和 Buildx 插件。无需加入 docker 组，也不开放 Docker TCP 端口。后续升级 LZ12 会复用引擎，Docker 版本需单独维护。

```bash
systemctl --user status lz12-docker
~/.local/share/lz12/docker/bin/docker -H "unix:///run/user/$(id -u)/docker.sock" ps
```

## 主要功能

- **文件管理器**支持新建、编辑、移动、上传、下载、恢复、选择永久删除和清空回收站。
- **断点续传**：聊天附件（单个 2 GB 以内）和文件管理器上传（不限大小）显示进度，断网后自动续传。刷新页面后重新选同一个文件即可接着传。超过 5 MB 的图片只把路径交给助手。
- **项目改名**：在侧边栏的项目菜单里修改名称。只改面板里的显示名称，文件夹不变。
- **开发工具**包括终端、Git 差异、分支、工作树和代码审查。
- **浏览器**支持在工作台内导航、滚动、输入、截图。支持人工和 AI 控制模式切换。
- **自动化**支持本地技能、缓存插件、常用站点及服务运行期间的定时任务。
- **聊天管理**支持搜索、置顶、分支、归档和直接删除。设置中的「清除所有记忆」会先列出受影响的项目。
- **连接器**支持 GitHub、Gmail、Google Drive、Google Calendar 和自定义 HTTPS Streamable HTTP MCP。默认仅当前项目、只读，启用后可以使用 `@` 引用。写入操作和自定义 MCP 调用需确认。登录凭据由使用者自行提供。

## 密钥仓库与授权

1. 在侧边栏打开**密钥仓库**，设置主密码并导出加密备份。请妥善保管主密码，遗失后无法恢复。新增凭据只需名称和密码或密钥，默认仅自己可用。
2. 需要助手调用时，选择允许的项目、目标和操作，设置每次确认或自动使用。支持 17 项预设 SSH 检查以及固定目标的 HTTPS 状态检查。首次连接 SSH 时，请通过可信渠道核对主机指纹。
3. 在输入框点击 **＋ → 选择密钥**，选择别名和操作。默认仅本轮有效，也可授权给当前项目、对话和助手。锁定仓库会撤销授权。打开**审计日志**查看授权、拒绝和执行结果。

**权限边界**。工具接收别名和操作。仓库在浏览器内使用 Argon2id 和 AES-GCM 加密，解锁后明文会留在浏览器内存中，执行服务会短暂接触所用凭据。公开版采用独立进程和端口，与工作台共用系统账号，不提供硬件隔离。完全许可允许任意 SSH 命令，可能修改文件或向外发送数据。建议优先使用预设检查。使用 SSH 密码进行 sudo 认证需要额外授权。

仓库返回给助手的结果会过滤当前密钥的明文、Base64、URL 编码和十六进制等常见形式。过滤无法覆盖所有变形、普通终端输出或对外网络请求。连接器另行存储凭据。加密文件位于 `~/.local/state/lz12/vault/vault.json`。同目录的 `audit.jsonl` 及轮转文件以明文保存时间、助手、项目路径、对话标识、别名、操作、目标和状态，请勿公开或在别名中写入敏感信息。

仓库默认监听 `127.0.0.1:3003`，端口为工作台端口加一。远程使用时按上文转发两个端口。启动时可用 `LZ12_VAULT_PORT` 指定端口或用 `LZ12_VAULT=0` 关闭仓库。

## 数据和隐私

| 位置 | 内容 |
| --- | --- |
| `~/Documents/LZ12` | 默认工作目录 |
| `<项目>/MEMORY.md` | 三个助手共享的项目记忆 |
| `<项目>/LZ12/` | 对话、会话数据、附件、截图和项目配置 |
| `~/.local/state/lz12/` | 项目索引、回收站、加密凭据和本地密钥 |
| `~/.local/share/lz12/` | 安装程序管理的应用和运行环境 |

发布项目代码前请检查 Git 暂存区，尤其是项目根目录的记忆文件。删除对话保留手动修改的导出文档、附件和 CLI 原生记录。清除所有记忆会重置共享记忆和本地摘要，保留历史。

凭据和解密密钥在同一个系统账号下，请保护主机账号和备份。完全访问模式和主机终端可以读取该账号下的文件。消息、附件和工具输出可能发送给选定的服务商。移除本地连接器后，仍需在服务商处撤销远程授权。

## 安装配置与维护

执行下载好的脚本时可指定环境变量。示例为改用 3100 端口，跳过 CLI 安装。

```bash
LZ12_PORT=3100 LZ12_INSTALL_CLI=0 bash install.sh
```

`LZ12_SERVICE=0` 仅安装前台启动器，`LZ12_INSTALL_BROWSER=0` 跳过浏览器安装，`LZ12_SOURCE_DIR` 可指定可信源码目录。

使用 `systemctl --user status lz12` 查看服务，使用 `journalctl --user -u lz12` 查看日志。默认安装会在 systemd 主机上通过 `loginctl enable-linger` 启用未登录自启动，可能需要 sudo。该设置影响**此账号下所有已启用的用户服务**，注销后仍会运行。请确保开机时个人目录可用。运行 `loginctl show-user "$USER" -p Linger` 应显示 `Linger=yes`。全新安装时可用 `LZ12_SERVICE=0` 跳过此设置。要关闭服务及自启动，运行 `systemctl --user disable --now lz12`。升级前请备份项目和状态目录。

开发与测试请参阅[英文说明](README.md#development)。LZ12 是独立项目，与 OpenAI、Anthropic、Google 和 GitHub 没有关联。

## 许可证

LZ12 使用 [MIT 许可证](LICENSE)。第三方依赖与服务受各自的许可及条款约束。
