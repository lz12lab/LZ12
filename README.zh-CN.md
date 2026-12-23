# LZ12

[English](README.md) · [Linux 安装脚本](install.sh) · [MIT](LICENSE) · [发布版本](https://github.com/lz12lab/LZ12/releases)

LZ12 是一款自托管的 Web 工作台，把 Codex CLI、Claude Code 和 Google Antigravity 放在同一个界面里。你可以在同一个项目、同一条聊天中切换助手，预览和编辑即将交接的内容。 内置密钥仓库支持按项目、会话和操作授权，并记录调用结果。

首次启动显示英文。点击 **Settings → Language → 简体中文** 即可切换，浏览器会保存选择。切换时页面会刷新，请先保存草稿。

## Linux 一键安装

使用普通用户运行，支持 Debian 和 Ubuntu 的 x86-64、ARM64 环境。请勿使用 root 身份运行。

```bash
curl -fsSL https://raw.githubusercontent.com/lz12lab/LZ12/v1.3.0/install.sh | bash
```

也可以先[查看脚本](install.sh)，再下载执行。

```bash
curl -fsSLo install.sh https://raw.githubusercontent.com/lz12lab/LZ12/v1.3.0/install.sh
less install.sh
bash install.sh
```

脚本会检查基础依赖，将校验过的 Node.js 24 独立安装在 `~/.local/share/lz12/node`，按需安装缺少的 CLI 和 Playwright Chromium，构建应用，并在用户级 systemd 可用时启动服务。缺少系统软件包时可能需要 sudo。没有 systemd 时，运行 `~/.local/bin/lz12` 启动。

1. 在安装机器打开 [http://127.0.0.1:3002](http://127.0.0.1:3002)。
2. 打开终端，按需运行 `codex login`、`claude auth login` 或 `agy login --no-browser`。远程主机上的 Codex 可尝试 `codex login --device-auth`。完成后在设置里刷新账号状态。如果 Codex 模型列表为空，在终端运行一次 `codex` 后刷新。
3. 打开个人目录下的可信文件夹，选择助手、模型和权限等级，开始对话。

### 智能体团队

从侧边栏打开**智能体团队**，选择模板或配置一名组长和一至六名成员。每个角色都可以独立选择 Codex、Claude Code 或 Antigravity，请先登录对应的 CLI。组长拆分任务，LZ12 并行分派，组长再汇总报告。每次只分派一层，同一项目一次运行一个团队。

![三个服务商的团队配置示例](docs/images/teams.png)

- 目标会发送给所有选中的服务商，组长会收到每位成员最多 6,000 个字符的报告。请勿填写密钥。团队不自动附带普通对话、密钥仓库授权或连接器会话。各 CLI 的本地配置和权限仍然生效。
- 在已有提交的 Git 根目录，每位成员从 HEAD 创建独立工作树，不含未提交内容。审阅补丁后手动应用。冲突或基准变更时请手动整合。工作树会保留供核查。其他目录仅允许共享只读或计划模式。工作树和计划提示不提供系统级安全隔离。
- 暂停会挂起本地 CLI 进程组，远端请求可能继续。Codex 支持实时引导，其余指令排队到下一轮。Token 显示各 CLI 最近报告的用量，不能当作计费总量，缺失时显示横线。
- 运行记录和工作树按项目路径分组保存在本机 `~/.local/state/lz12/teams`，请妥善保管。角色模板保存在当前浏览器中。重启服务会中断运行中的团队。

### Google Antigravity

切换至 Antigravity 后，在输入框输入 `/usage` 或在账号设置中点击该命令，即可查询剩余额度与重置时间。查询直接调用 CLI，不会发送为聊天消息。

[![在同一聊天中切换助手](docs/images/assistants.png)](docs/images/assistants.png)

在**设置 → Antigravity → 登录**中打开授权终端，或手动执行 `agy login --no-browser`。完成 Google 授权后，验证码只粘贴到该终端。刷新登录状态，在输入框选择 **Antigravity** 新建对话或交接。LZ12 通过官方 CLI 的 ACP 接口处理流式消息、续接、模型设置、审批和会话级 MCP 工具。模型与思考等级取决于账号。Antigravity 自身的权限规则仍然生效，计划模式不提供系统级沙箱。

安装脚本会在缺少 agy 时下载适用于 Linux x64 或 ARM64 的 Antigravity CLI 1.6.3 并验证 SHA-512。可设置 `LZ12_INSTALL_AGY=0` 跳过。参见 [Google ACP 文档](https://antigravity.google/docs/ide/extensions/acp/)。

### 远程使用

**请保持本地监听。** 应用提供整机终端及文件访问，没有独立的网页登录认证。任何能访问该端口的人都可能以运行服务的用户身份操作主机。避免使用多人共享主机、公开端口或未认证的反向代理。

在自己的电脑上建立 SSH 隧道，将下方目标替换为实际账号和服务器。

```bash
ssh -N -L 3002:127.0.0.1:3002 -L 3003:127.0.0.1:3003 user@server
```

然后在本机打开同一个回环地址。Google OAuth 还需要添加 `-L 34129:127.0.0.1:34129`。应用里的 SSH 入口默认打开运行 LZ12 的主机终端，可选 OpenSSH 模式需要本机 SSH 服务和 Ed25519 主机密钥。

## 界面截图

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

## 跨助手交接

等待正在运行的任务和队列结束，在输入框切换助手。发送下一条消息前，可以检查和编辑交接内容。

| 模式 | 交接范围 |
| --- | --- |
| 默认交接 | 最近对话、记录到的改动文件名和计划进度 |
| 精简交接 | 最近两条消息的节选、文件名和进度 |
| 完全交接 | 整条聊天中已保存的消息、计划、工具输入输出和改动记录，最多 20 万字符 |
| 清空上下文 | 不额外附加历史聊天 |

每个助手有独立的原生会话，切回时可以恢复之前的上下文。所有模式都会使用项目记忆和本轮消息。完全交接通过文件路径引用历史附件。发送前请检查敏感信息和模型容量。

## 主要功能

- **文件管理器**支持新建、编辑、移动、上传、下载、恢复、选择永久删除和清空回收站。
- **开发工具**包括终端、Git 差异、分支、工作树和代码审查。
- **浏览器**支持在工作台内导航、滚动、输入、截图。服务器有 Xvfb 时可使用有头 Chromium，否则可使用无头模式。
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

发布项目代码前请检查 Git 暂存区，尤其是项目根目录的记忆文件。删除对话保留手动修改的导出文档、附件和 CLI 原生记录。清除所有记忆只会清空已添加项目的共享记忆文件。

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
