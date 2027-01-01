#!/usr/bin/env bash
# LZ12 user installer. Run as the account that will own the workspace.
set -Eeuo pipefail
umask 077
version=v1.10.0
# Everything runs from main so a partially downloaded script does nothing.
main() {
root="$HOME/.local/share/lz12"
state_dir="$HOME/.local/state/lz12"
base="$HOME/.local/bin"
port=${LZ12_PORT:-3002}
fail() { printf 'LZ12: %s\n' "$*" >&2; exit 1; }
[[ $(uname -s) == Linux ]] || fail 'Linux is required.'
[[ $EUID != 0 ]] || fail 'Run as a normal user, not root. On a new server:
  adduser lz12 && usermod -aG sudo lz12 && su - lz12
then run the installer again. / 请用普通用户运行：先执行上面一行创建用户。'
[[ $port =~ ^[1-9][0-9]{0,4}$ ]] && ((port < 65536)) || fail 'Invalid LZ12_PORT.'
[[ ! -e "$root" || -f "$root/.installed" ]] || fail "Refusing to replace an unmanaged directory at $root."
[[ ! -e "$base/lz12" || -f "$root/.installed" ]] || fail "An unrelated launcher already exists at $base/lz12."
for cmd in lz12-passwd lz12-doctor; do
  [[ ! -e "$base/$cmd" || -f "$root/.installed" ]] || fail "An unrelated command already exists at $base/$cmd."
done
if [[ -e "$HOME/.config/systemd/user/lz12.service" && ! -f "$root/.installed" ]]; then
  fail 'An unrelated lz12.service already exists.'
fi
if [[ ! -f "$root/.installed" ]] && (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
  fail 'Port in use. Set LZ12_PORT to a free port.'
fi
has_tty() { [[ -t 1 ]] && ( : </dev/tty ) 2>/dev/null; }
prompt() {
  has_tty || return 1
  read -r -p "$1" "$2" </dev/tty
}
# The current choice: what Settings holds now, or what an older installer recorded.
previous=local
if [[ -f "$state_dir/network.json" ]]; then
  if grep -q '"tailscale":true' "$state_dir/network.json"; then previous=tailscale
  elif grep -q '"lan":true' "$state_dir/network.json"; then previous=lan
  fi
elif [[ -f "$root/access" ]]; then
  read -r stored _ < "$root/access"
  [[ $stored != tailscale ]] || previous=tailscale
fi
access=${LZ12_ACCESS:-}
chosen=0
if [[ -z "$access" ]] && has_tty; then
  case $previous in local) n=1 ;; lan) n=2 ;; *) n=3 ;; esac
  printf '\nWhere will you open LZ12 from? / 从哪里访问？\n  1. This computer only (or over SSH) / 只在这台电脑（或经 SSH）\n  2. My home network / 家里局域网\n  3. Anywhere, through Tailscale (recommended) / 在外面也能访问（推荐）\n'
  prompt "Select / 选择 [$n]: " access || access=''
fi
[[ -z "$access" ]] || chosen=1
access=${access:-$previous}
ssh_hint=0
case "$access" in
  local|1) access=local ;;
  ssh) access=local; ssh_hint=1 ;;
  lan|2) access=lan ;;
  tailscale|3) access=tailscale ;;
  *) fail 'Choose local, lan or tailscale.' ;;
esac
[[ -z ${LZ12_TS_PEERS:-} ]] || echo 'LZ12_TS_PEERS is no longer used: every device on your Tailscale account can connect, with the panel password.'
if [[ $access != local ]] && ! has_tty && ! grep -q '"hash"' "$state_dir/auth.json" 2>/dev/null; then
  fail 'Remote access needs a panel password. Run the installer in a terminal, or use LZ12_ACCESS=local.'
fi
free=$(df -Pk "$HOME" | awk 'NR==2 {print $4}')
((free > 3000000)) || echo 'Warning: less than 3 GB free. Installation may fail. / 剩余空间不足 3 GB。'
for tool in curl tar xz sha256sum git python3; do
  if ! command -v "$tool" >/dev/null; then
    command -v apt-get >/dev/null && command -v sudo >/dev/null || fail "Install $tool first."
    sudo apt-get update
    sudo apt-get install -y ca-certificates curl tar xz-utils coreutils git python3 openssh-client
    break
  fi
done
mkdir -p "$root" "$base"
touch "$root/.installed"
# Resolve the runtime independently of shell aliases and third-party installations.
export PATH="$root/node/bin:$root/cli/bin:$PATH"
mkdir -p "$state_dir"
chmod 700 "$state_dir"
log="$state_dir/install.log"
: > "$log"
step='preparing / 准备'
stage=$(mktemp -d "$root/.stage.XXXXXXXX")
cleanup() {
  local rc=$?
  if [[ -d "$stage" ]]; then rm -r -- "$stage"; fi
  if ((rc)); then
    printf '\nInstallation stopped while %s.\n安装停在这一步。\n  Log / 日志: %s\n  Fix the cause shown above, then run the same command again. Your data is kept.\n  按上面的提示处理后，重新运行同一条命令即可，数据会保留。\n' "$step" "$log" >&2
    printf '  Common causes / 常见原因: no network or DNS, disk full (df -h), sudo not allowed, apt busy (wait and retry).\n' >&2
  fi
}
trap cleanup EXIT
fetch() { curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location --retry 3 "$1" -o "$2"; }
step='downloading LZ12 / 下载程序'
mkdir "$stage/app"
if [[ -n ${LZ12_SOURCE_DIR:-} ]]; then
  (cd "$LZ12_SOURCE_DIR" && cp -R LICENSE gadget src vault public index.html package.json package-lock.json terminal.py chrome-desktop.py chrome-wm.xml ./*.mjs "$stage/app/")
else
  fetch "https://codeload.github.com/lz12lab/LZ12/tar.gz/refs/tags/$version" "$stage/app.tgz"
  tar -xzf "$stage/app.tgz" --strip-components=1 -C "$stage/app"
fi
step='installing Node.js / 安装 Node.js'
if [[ ! -x "$root/node/bin/node" ]]; then
  case $(uname -m) in
    x86_64) arch=x64; sum=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17 ;;
    aarch64|arm64) arch=arm64; sum=1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31 ;;
    *) fail 'Install Node.js 24 and npm for this CPU first.' ;;
  esac
  fetch "https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-$arch.tar.xz" "$stage/node.tar.xz"
  printf '%s  %s\n' "$sum" "$stage/node.tar.xz" | sha256sum --check -
  mkdir "$stage/node"
  tar -xJf "$stage/node.tar.xz" --strip-components=1 -C "$stage/node"
  mv "$stage/node" "$root/node"
fi
hash -r
[[ -x "$root/node/bin/npm" && ! -L "$root/node" ]] || fail "Check the private Node.js installation in $root/node."
"$root/node/bin/node" --version
cd "$stage/app"
step='setting the password / 设置密码'
authcli() { "$root/node/bin/node" "$stage/app/auth-cli.mjs" "$@"; }
if ! authcli enabled; then
  if has_tty; then
    if [[ $access == local ]]; then
      authcli set --optional </dev/tty
    else
      echo 'Set a panel password. Every device must sign in with it. / 设置面板密码，所有设备都要用它登录。'
      authcli set </dev/tty
    fi
  fi
fi
tailip=
if [[ $access == tailscale ]]; then
  step='setting up Tailscale (run again and choose 1 to skip it) / 配置 Tailscale（可重新运行并选 1 跳过）'
  fresh=0
  if ! command -v tailscale >/dev/null; then
    [[ ! -d /var/lib/tailscale && ! -e /var/run/tailscale/tailscaled.sock ]] &&
      ! command -v tailscaled >/dev/null || fail 'Existing Tailscale installation detected. Restore its CLI first.'
    echo 'Installing Tailscale… / 正在安装 Tailscale…'
    fetch https://tailscale.com/install.sh "$stage/tailscale.sh"
    sh "$stage/tailscale.sh" </dev/null
    sudo systemctl enable --now tailscaled
    fresh=1
  fi
  ts=$(type -P tailscale)
  status_file=$stage/status.json
  ts_state() {
    "$ts" status --json > "$status_file" 2>/dev/null || :
    node tailscale.mjs state "$status_file" 2>/dev/null || echo unavailable
  }
  for attempt in {1..15}; do
    state=$(ts_state)
    case $state in Starting|unavailable|NoState) sleep 1 ;; *) break ;; esac
  done
  case $state in
    Running) echo 'Tailscale is already connected. / Tailscale 已连接。' ;;
    NeedsLogin)
      echo 'Sign in to Tailscale: open the link or scan the QR code with your phone. Keep it private.'
      echo '登录 Tailscale：打开链接或用手机扫码。不要把它发给别人。'
      if ((fresh)); then
        sudo "$ts" up --qr --accept-dns=false --accept-routes=false --timeout=10m
      else
        sudo "$ts" up --qr --timeout=10m
      fi ;;
    NeedsMachineAuth) echo 'Approve this device in the Tailscale admin console.' ;;
    *) fail "Tailscale state: $state. Start it yourself and retry. Existing network preferences were left alone." ;;
  esac
  for attempt in {1..150}; do
    state=$(ts_state)
    [[ $state == Running ]] && break
    sleep 2
  done
  [[ $state == Running ]] || fail 'Tailscale is not connected. Check device approval and retry.'
  [[ $(node tailscale.mjs tagged "$status_file") == no ]] ||
    fail 'This host is a tagged Tailscale node and has no owner account. Use an untagged login, or choose local access.'
  tailip=$(node tailscale.mjs ip "$status_file")
  peers=$(node tailscale.mjs peers "$status_file")
  if [[ -z $peers ]] && has_tty; then
    printf '\nNow add the device you will use / 现在添加你要用的手机或电脑:\n  1. Install Tailscale on it: https://tailscale.com/download\n     在它上面安装 Tailscale\n  2. Sign in with the SAME account / 登录同一个账号\nWaiting for it… Press Enter to skip. / 等待中…按回车跳过。\n'
    for attempt in {1..200}; do
      if read -r -t 3 _ </dev/tty; then break; fi
      ts_state >/dev/null
      peers=$(node tailscale.mjs peers "$status_file")
      [[ -z $peers ]] || break
    done
  fi
  if [[ -n $peers ]]; then
    printf 'Devices on your account / 同账号设备:\n%s\n' "$peers"
  else
    echo 'No other device yet. It can connect whenever it joins your account. / 暂无其他设备，以后加入同一账号即可访问。'
  fi
  rm -f -- "$status_file"
fi
echo 'Building LZ12… No more questions from here, except sudo. / 开始安装，之后无需操作。'
step='building LZ12 / 编译程序'
npm ci --include=dev --ignore-scripts --no-audit --no-fund 2>&1 | tee -a "$log"
# --ignore-scripts skips OpenCode's binary setup, so run that one step explicitly.
(cd node_modules/opencode-ai && node postinstall.mjs)
npm run build 2>&1 | tee -a "$log"
standalone_cli() {
  local bin
  bin=$(command -v "$1") || return 1
  [[ "$bin" == /* && "$bin" != */cloudcli/* && "$(readlink -f "$bin")" != */cloudcli/* ]]
}
step='installing optional components / 安装附加组件'
skipped=()
optional() {
  local rc
  printf '\n== %s ==\n' "$1" >> "$log"
  set +e
  ( set -Eeuo pipefail; "$2" ) 2>&1 | tee -a "$log"
  rc=${PIPESTATUS[0]}
  set -e
  if ((rc)); then
    skipped+=("$1")
    printf 'LZ12: could not install %s. Continuing without it.\n' "$1" >&2
  fi
  hash -r
}
add_codex() { standalone_cli codex || npm install --global --prefix "$root/cli" --no-fund --no-audit '@openai/codex@0.180.0'; }
add_claude() { standalone_cli claude || npm install --global --prefix "$root/cli" --no-fund --no-audit '@anthropic-ai/claude-code@2.1.357'; }
if [[ ${LZ12_INSTALL_CLI:-1} == 1 ]]; then
  optional 'Codex CLI' add_codex
  optional 'Claude Code' add_claude
fi
export PATH="$root/cli/bin:$PATH"
add_agy() {
  if ! standalone_cli agy; then
    case $(uname -m) in
      x86_64) agy_path=linux-x64/cli_linux_x64.tar.gz
        agy_sum=f54007ef7aaafea36535459780c4450f86bf37c402503a87d880363645400eab63fda19fcf2deb55e451bbf901968ece1590e648a91e43be3ac072314ce1104f ;;
      aarch64|arm64) agy_path=linux-arm/cli_linux_arm64.tar.gz
        agy_sum=2dfabab22d081f94d9b6abfddd2a06dc2afacbd64fc13889d128f644c1cdc1742db510351c38925a12d1f5da2c7c9bab5ce88f938df62517d8205e4e25b741a6 ;;
      *) fail 'Unsupported Antigravity CPU. Set LZ12_INSTALL_AGY=0 to skip.' ;;
    esac
    fetch "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.3-6436761342181376/$agy_path" "$stage/agy.tar.gz"
    echo "$agy_sum  $stage/agy.tar.gz" | sha512sum -c -
    tar xzf "$stage/agy.tar.gz" -C "$stage" antigravity
    install -Dm755 "$stage/antigravity" "$root/cli/bin/agy"
    hash -r
  fi
  agy --version
  agy acp --help >/dev/null 2>&1 || fail 'Update Antigravity CLI to a version with ACP support.'
}
if [[ ${LZ12_INSTALL_AGY:-${LZ12_INSTALL_CLI:-1}} == 1 ]]; then optional 'Antigravity CLI' add_agy; fi
hash -r
if [[ ${LZ12_INSTALL_MUSE:-0} == 1 ]]; then
  [[ "$port" == 3002 ]] || fail 'The optional Muse pairing UI requires the default port 3002.'
  bash gadget/install.sh
fi
add_browser() {
  # A dedicated X display keeps manual control available even on a VPS.
  deps=(xvfb xauth x11-xserver-utils xdotool xclip openbox python3-pil fonts-liberation)
  missing=()
  for pkg in "${deps[@]}"; do
    [[ $(dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null || :) == 'install ok installed' ]] || missing+=("$pkg")
  done
  if [[ ! -x /usr/bin/google-chrome-stable || ${#missing[@]} -gt 0 ]]; then
    command -v sudo >/dev/null && command -v apt-get >/dev/null || fail 'Chrome setup requires sudo and apt. Set LZ12_INSTALL_BROWSER=0 to skip.'
    sudo apt-get update
    if [[ ! -x /usr/bin/google-chrome-stable ]]; then
      arch=$(dpkg --print-architecture)
      [[ $arch == amd64 || $arch == arm64 ]] || fail 'Unsupported Chrome architecture. Set LZ12_INSTALL_BROWSER=0 to skip.'
      if ! command -v gpg >/dev/null || ! command -v gpgv >/dev/null; then
        sudo apt-get install --no-remove --no-install-recommends -y gpg gpgv
      fi
      repo=https://dl.google.com/linux/chrome/deb
      index="main/binary-$arch/Packages"
      fetch https://dl.google.com/linux/linux_signing_key.pub "$stage/google.asc"
      gpg --batch --dearmor -o "$stage/google.gpg" "$stage/google.asc"
      fetch "$repo/dists/stable/Release" "$stage/Release"
      fetch "$repo/dists/stable/Release.gpg" "$stage/Release.gpg"
      gpgv --keyring "$stage/google.gpg" "$stage/Release.gpg" "$stage/Release"
      fetch "$repo/dists/stable/$index" "$stage/Packages"
      sum=$(awk -v path="$index" 'length($1)==64 && $3==path {print $1}' "$stage/Release")
      printf '%s  %s\n' "$sum" "$stage/Packages" | sha256sum -c -
      read -r file sum < <(awk '/^Package: / {ok=($2=="google-chrome-stable")} ok && /^Filename: / {file=$2} ok && /^SHA256: / {print file, $2; exit}' "$stage/Packages")
      [[ $file == pool/main/g/google-chrome-stable/*_"$arch".deb ]] || fail 'Unexpected Chrome package path.'
      fetch "$repo/$file" "$stage/chrome.deb"
      printf '%s  %s\n' "$sum" "$stage/chrome.deb" | sha256sum -c -
      missing+=("$stage/chrome.deb")
    fi
    sudo env DEBIAN_FRONTEND=noninteractive apt-get install --no-remove --no-install-recommends -y "${missing[@]}"
  fi
  /usr/bin/google-chrome-stable --version
  /usr/bin/python3 -I -c 'from PIL import ImageGrab'
  node --input-type=module -e 'import { chromium } from "playwright"; const b = await chromium.launch({channel:"chrome", chromiumSandbox:true}); await b.close()'
}
if [[ ${LZ12_INSTALL_BROWSER:-1} == 1 ]]; then optional 'Google Chrome (browser tool)' add_browser; fi
# Optional, user-scoped Docker installation. Never modify the system engine.
setup_rootless() {
  local d="$root/docker" unit="$HOME/.config/systemd/user/lz12-docker.service"
  local sock="/run/user/$(id -u)/docker.sock" distro suite arch repo index hash file pkg
  command -v systemctl >/dev/null && command -v apt-get >/dev/null && command -v sudo >/dev/null || fail 'Rootless Docker needs Debian/Ubuntu with systemd, apt and sudo.'
  export XDG_RUNTIME_DIR="/run/user/$(id -u)"
  if [[ -f "$d/.managed" ]]; then
    [[ -x "$d/bin/docker" && -f "$unit" ]] || fail 'Check the existing LZ12 Docker service and binaries.'
  else
    [[ ! -e "$d" && ! -e "$unit" && ! -e "$sock" && ! -e "$HOME/.config/systemd/user/docker.service" ]] || fail 'Existing user Docker setup detected. Reuse it with LZ12_INSTALL_DOCKER=auto.'
    distro=$(. /etc/os-release; echo "$ID")
    suite=$(. /etc/os-release; echo "$VERSION_CODENAME")
    arch=$(dpkg --print-architecture)
    [[ $distro =~ ^(debian|ubuntu)$ && $suite =~ ^[a-z]+$ && $arch =~ ^(arm64|amd64)$ ]] || fail 'Unsupported Docker platform.'
    sudo apt-get update
    sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-remove --no-install-recommends uidmap dbus-user-session rootlesskit slirp4netns iptables iproute2 gpg gpgv
    for file in /etc/subuid /etc/subgid; do
      awk -F: -v name="$(id -un)" -v uid="$(id -u)" '($1==name || $1==uid) && $3>=65536 {ok=1} END {exit !ok}' "$file" || fail "Configure at least 65536 subordinate IDs in $file first."
    done
    rootlesskit true || fail 'User namespaces unavailable. Check the distribution rootlesskit package and policy.'
    repo="https://download.docker.com/linux/$distro"
    index="stable/binary-$arch/Packages"
    mkdir "$stage/engine"
    (
      cd "$stage/engine"
      fetch "$repo/gpg" docker.asc
      gpg --batch --show-keys --with-colons docker.asc | awk -F: '$1=="pub" {keys++} $1=="fpr" && !n++ {ok=($10=="9DC858229FC7DD38854AE2D88D81803C0EBFCD88")} END {exit !(keys==1 && ok)}' || fail 'Unexpected Docker signing key.'
      gpg --batch --dearmor -o docker.gpg docker.asc
      fetch "$repo/dists/$suite/InRelease" InRelease
      gpgv --keyring "$PWD/docker.gpg" InRelease
      fetch "$repo/dists/$suite/$index" Packages
      hash=$(awk -v p="$index" 'length($1)==64 && $3==p {print $1}' InRelease)
      printf '%s  Packages\n' "$hash" | sha256sum -c -
      python3 - > selected <<'PY'
import subprocess
wanted = ('docker-ce','docker-ce-cli','docker-ce-rootless-extras','containerd.io','docker-compose-plugin','docker-buildx-plugin')
latest = {}
for stanza in open('Packages').read().strip().split('\n\n'):
    row = dict(line.split(': ',1) for line in stanza.splitlines() if ': ' in line and not line.startswith(' '))
    name = row['Package']
    if name in wanted and (name not in latest or subprocess.call(['dpkg','--compare-versions',row['Version'],'gt',latest[name]['Version']]) == 0):
        latest[name] = row
for name in wanted:
    print(name,latest[name]['SHA256'],latest[name]['Filename'])
PY
      while read -r pkg hash file; do
        fetch "$repo/$file" "$pkg.deb"
        printf '%s  %s.deb\n' "$hash" "$pkg" | sha256sum -c -
        dpkg-deb -x "$pkg.deb" extracted
      done < selected
      mkdir -p bin
      for file in docker dockerd dockerd-rootless.sh containerd containerd-shim-runc-v2 docker-proxy runc; do
        install -m755 "extracted/usr/bin/$file" bin/
      done
      mkdir -p "$HOME/.docker/cli-plugins" "$HOME/.config/systemd/user" "$d"
      for pkg in docker-compose docker-buildx; do
        file="$HOME/.docker/cli-plugins/$pkg"
        if [[ ! -e "$file" && ! -L "$file" ]]; then install -m755 "extracted/usr/libexec/docker/cli-plugins/$pkg" "$file"; fi
      done
      mv bin "$d/"
      cat > "$unit" <<'UNIT'
[Unit]
Description=LZ12 rootless Docker Engine
[Service]
Environment="PATH=%h/.local/share/lz12/docker/bin:/usr/local/bin:/usr/bin:/usr/sbin:/bin:/sbin"
Environment=DOCKERD_ROOTLESS_ROOTLESSKIT_NET=slirp4netns
Environment=DOCKERD_ROOTLESS_ROOTLESSKIT_DETACH_NETNS=false
ExecStart="%h/.local/share/lz12/docker/bin/dockerd-rootless.sh" --host=unix://%t/docker.sock "--data-root=%h/.local/share/lz12/docker/data"
Delegate=yes
KillMode=mixed
TimeoutStopSec=60s
Restart=on-failure
RestartSec=10
[Install]
WantedBy=default.target
UNIT
      touch "$d/.managed"
    )
  fi
  if [[ $(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null || :) != yes ]]; then sudo loginctl enable-linger "$(id -un)"; fi
  systemctl --user daemon-reload
  systemctl --user start dbus.socket
  systemctl --user enable --now lz12-docker.service
  for _ in {1..40}; do
    if "$d/bin/docker" -H "unix://$sock" info --format '{{.SecurityOptions}}' 2>/dev/null | grep -q rootless; then
      "$d/bin/docker" compose version
      return
    fi
    sleep 1
  done
  fail 'Rootless engine not ready. Check journalctl --user -u lz12-docker.'
}
case ${LZ12_INSTALL_DOCKER:-auto} in
  rootless|1) setup_rootless ;;
  auto|0) : ;;
  *) fail 'Use LZ12_INSTALL_DOCKER=auto, 0 or rootless.' ;;
esac
for tool in codex claude; do
  if command -v "$tool" >/dev/null; then "$tool" --version || :; fi
done
# Capture only executable locations. Never persist the installing shell's environment.
paths="$root/node/bin:$root/cli/bin:$base"
if [[ -x "$root/docker/bin/docker" ]]; then paths="$root/docker/bin:$paths"; fi
for tool in codex claude agy docker; do
 if standalone_cli "$tool"; then paths="$paths:$(dirname "$(command -v "$tool")")"; fi
done
{
  echo '#!/usr/bin/env bash'
  printf 'export PATH=%q:"$PATH"\n' "$paths"
  printf 'export PORT=%q LZ12_HOST=127.0.0.1 LZ12_PEER=127.0.0.1\n' "$port"
  echo 'cd "$HOME/.local/share/lz12/app" || exit 1'
  echo 'if [[ "${LZ12_HEADLESS:-0}" != 1 && -z "${DISPLAY:-}" && -z "${WAYLAND_DISPLAY:-}" ]] && command -v xvfb-run >/dev/null && command -v xauth >/dev/null; then exec xvfb-run -a node server.mjs; fi'
  echo 'exec node server.mjs'
} > "$stage/launcher"
chmod 700 "$stage/launcher"
printf '#!/usr/bin/env bash\nexec "$HOME/.local/share/lz12/node/bin/node" "$HOME/.local/share/lz12/app/auth-cli.mjs" "$@"\n' > "$stage/passwd"
chmod 700 "$stage/passwd"
{
  echo '#!/usr/bin/env bash'
  printf 'export PATH=%q:"$PATH" PORT=%q\n' "$paths" "$port"
  echo 'exec node "$HOME/.local/share/lz12/app/doctor.mjs" "$@"'
} > "$stage/doctor"
chmod 700 "$stage/doctor"
step='starting the service / 启动服务'
cd "$root"
if [[ -d app ]]; then mv app "previous-$(date +%s)-$$"; fi
mv "$stage/app" app
mv "$stage/launcher" "$base/lz12"
mv "$stage/passwd" "$base/lz12-passwd"
mv "$stage/doctor" "$base/lz12-doctor"
(IFS=,; echo "${skipped[*]:-}") > "$state_dir/skipped"
# Keep what Settings holds unless a choice was made now.
if ((chosen)) || [[ ! -f "$state_dir/network.json" ]]; then
  lan=false remote=false
  [[ $access != lan ]] || lan=true
  [[ $access != tailscale ]] || remote=true
  printf '{"lan":%s,"tailscale":%s}' "$lan" "$remote" > "$state_dir/network.json"
fi
rm -f -- "$root/access"
address=
if [[ $access == tailscale ]]; then address=$tailip; fi
if [[ $access == lan ]]; then
  address=$(cd "$root/app" && node -e "import('./network.mjs').then(m=>console.log(m.addresses().lan[0]?.address||''))")
fi
instructions() {
  if [[ -n $address ]]; then
    printf '\nOpen on your phone or computer / 在手机或电脑上打开:  http://%s:%s/\n' "$address" "$port"
    (cd "$root/app" && node --input-type=module -e "import q from './qrcode.mjs'; const c = q(0, 'M'); c.addData(process.argv[1]); c.make(); console.log(c.createASCII(1, 2))" "http://$address:$port/") || :
    [[ $access != lan ]] || echo 'The home network uses plain HTTP. Use it only on a network you trust. / 局域网是明文传输，只在可信网络使用。'
  elif [[ $access == lan ]]; then
    echo 'No private network address found on this host. / 没有找到局域网地址。'
  fi
  if [[ $access == local ]]; then
    ((!ssh_hint)) && echo 'From another computer / 从另一台电脑访问:'
    echo "  ssh -N -L $port:127.0.0.1:$port $(id -un)@SERVER"
  fi
  authcli_final enabled || echo "No password yet / 还没设密码: $base/lz12-passwd"
  if ((${#skipped[@]})); then
    printf '\nNot installed (LZ12 works without these) / 以下组件没装上，不影响主程序:\n'
    printf '  - %s\n' "${skipped[@]}"
    printf '  Details / 详细原因: less %s\n  Retry / 补装: run the same install command again / 重新运行安装命令\n' "$log"
  fi
  echo 'Next: open a terminal in LZ12 or Settings to sign in to Claude, Codex or Antigravity. / 下一步在设置里登录助手账号。'
  echo "Something wrong? Run / 有问题就运行: $base/lz12-doctor"
  echo "Password / 密码管理: $base/lz12-passwd [unlock|off2fa|disable|status]"
}
authcli_final() { "$root/node/bin/node" "$root/app/auth-cli.mjs" "$@"; }
if [[ ${LZ12_SERVICE:-1} == 1 && -d /run/systemd/system ]] && command -v systemctl >/dev/null; then
  account=$(id -un)
  export XDG_RUNTIME_DIR="/run/user/$UID"
  export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
  linger() { loginctl show-user "$account" -p Linger --value 2>/dev/null | grep -qx yes; }
  if ! linger; then
    echo "Enabling boot without login for $account (all enabled user services)."
    loginctl --no-ask-password enable-linger "$account" 2>/dev/null ||
      sudo loginctl enable-linger "$account" ||
      fail 'Cannot enable boot without login. Check systemd-logind or use LZ12_SERVICE=0.'
  fi
  for attempt in {1..15}; do
    if linger && systemctl --user show-environment >/dev/null 2>&1; then break; fi
    sleep 1
  done
  linger && systemctl --user show-environment >/dev/null 2>&1 ||
    fail 'User systemd is unavailable. Check loginctl and the user bus (dbus-user-session).'

  mkdir -p "$HOME/.config/systemd/user"
  cat > "$HOME/.config/systemd/user/lz12.service" <<'UNIT'
[Unit]
Description=LZ12 workspace
After=network.target
[Service]
ExecStart=%h/.local/bin/lz12
Restart=always
RestartSec=5
UMask=0077
[Install]
WantedBy=default.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable lz12.service
  systemctl --user restart lz12.service
  systemctl --user is-enabled --quiet lz12.service
  for attempt in {1..30}; do
    if systemctl --user is-active --quiet lz12.service && curl --max-time 2 -fsS -D "$stage/health" --noproxy '*' "http://127.0.0.1:$port/" 2>/dev/null | grep -q '<title>LZ12</title>'; then
      if [[ -n $address ]] && ! curl --max-time 3 -fsS -o /dev/null --noproxy '*' "http://$address:$port/" 2>/dev/null; then
        # The extra entry opens a moment after the loopback one
        ((attempt < 30)) && { sleep 1; continue; }
        echo "Warning: http://$address:$port/ did not answer. Check Settings → Network access."
      fi
      printf 'LZ12 is running at http://127.0.0.1:%s/\n' "$port"
      instructions
      exit 0
    fi
    sleep 1
  done
  fail "Listener not ready. Run $base/lz12-doctor and check: journalctl --user -u lz12.service -n 50"
else
  echo "Automatic startup is disabled or systemd is unavailable."
  echo "Installed. Start with $base/lz12 and open http://127.0.0.1:$port/"
  instructions
fi
}
main "$@" </dev/null
