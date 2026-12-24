#!/usr/bin/env bash
# LZ12 user installer. Run as the account that will own the workspace.
set -Eeuo pipefail
umask 077
version=v1.6.0
root="$HOME/.local/share/lz12"
base="$HOME/.local/bin"
port=${LZ12_PORT:-3002}
fail() { printf 'LZ12: %s\n' "$*" >&2; exit 1; }
[[ $(uname -s) == Linux ]] || fail 'Linux is required.'
[[ $EUID != 0 ]] || fail 'Run as a normal user, without sudo.'
[[ $port =~ ^[1-9][0-9]{0,4}$ ]] && ((port < 65536)) || fail 'Invalid LZ12_PORT.'
[[ ! -e "$root" || -f "$root/.installed" ]] || fail "Refusing to replace an unmanaged directory at $root."
[[ ! -e "$base/lz12" || -f "$root/.installed" ]] || fail "An unrelated launcher already exists at $base/lz12."
if [[ -e "$HOME/.config/systemd/user/lz12.service" && ! -f "$root/.installed" ]]; then
  fail 'An unrelated lz12.service already exists.'
fi
if [[ ! -f "$root/.installed" ]] && (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
  fail 'Port in use. Set LZ12_PORT to a free port.'
fi
access=${LZ12_ACCESS:-}
trusted=${LZ12_TS_PEERS:-}
config=
previous=local
if [[ -f "$root/access" ]]; then
  read -r previous stored < "$root/access"
fi
prompt() {
  [[ -t 1 ]] && ( : </dev/tty ) 2>/dev/null || return 1
  read -r -p "$1" "$2" </dev/tty
}
if [[ -z "$access" ]]; then
  if [[ -t 1 ]]; then
    printf 'Access / 访问方式\n  1. Local only / 仅本机\n  2. SSH tunnel / SSH 隧道\n  3. Tailscale (recommended for remote use) / 远程访问推荐\n'
    prompt "Select / 选择 [$previous]: " access || access=''
  fi
  access=${access:-$previous}
fi
case "$access" in
  local|1) access=local ;;
  ssh|2) access=ssh ;;
  tailscale|3) access=tailscale ;;
  *) fail 'Choose local, ssh or tailscale.' ;;
esac
if [[ $access != tailscale && -n $trusted ]]; then fail 'Set LZ12_ACCESS=tailscale to specify peers.'; fi
if [[ $previous == tailscale && ${LZ12_SERVICE:-1} != 1 ]] && systemctl --user is-active --quiet lz12.service 2>/dev/null; then
  fail 'The live listener needs a restart. Run with LZ12_SERVICE=1.'
fi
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
stage=$(mktemp -d "$root/.stage.XXXXXXXX")
cleanup() { if [[ -d "$stage" ]]; then rm -r -- "$stage"; fi; }
trap cleanup EXIT
fetch() { curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location --retry 3 "$1" -o "$2"; }
mkdir "$stage/app"
if [[ -n ${LZ12_SOURCE_DIR:-} ]]; then
  (cd "$LZ12_SOURCE_DIR" && cp -R LICENSE gadget src vault public index.html package.json package-lock.json terminal.py chrome-desktop.py chrome-wm.xml ./*.mjs "$stage/app/")
else
  fetch "https://codeload.github.com/lz12lab/LZ12/tar.gz/refs/tags/$version" "$stage/app.tgz"
  tar -xzf "$stage/app.tgz" --strip-components=1 -C "$stage/app"
fi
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
echo 'Building LZ12…'
npm ci --include=dev --ignore-scripts --no-audit --no-fund
npm run build
standalone_cli() {
  local bin
  bin=$(command -v "$1") || return 1
  [[ "$bin" == /* && "$bin" != */cloudcli/* && "$(readlink -f "$bin")" != */cloudcli/* ]]
}
if [[ ${LZ12_INSTALL_CLI:-1} == 1 ]]; then
  missing=()
  standalone_cli codex || missing+=('@openai/codex@0.180.0')
  standalone_cli claude || missing+=('@anthropic-ai/claude-code@2.1.357')
  if ((${#missing[@]})); then
    npm install --global --prefix "$root/cli" --no-fund --no-audit "${missing[@]}"
  fi
fi
export PATH="$root/cli/bin:$PATH"
if [[ ${LZ12_INSTALL_AGY:-${LZ12_INSTALL_CLI:-1}} == 1 ]]; then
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
fi
if [[ ${LZ12_INSTALL_MUSE:-0} == 1 ]]; then
  [[ "$port" == 3002 ]] || fail 'The optional Muse pairing UI requires the default port 3002.'
  bash gadget/install.sh
fi
if [[ ${LZ12_INSTALL_BROWSER:-1} == 1 ]]; then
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
fi
for tool in codex claude; do
  if [[ ${LZ12_INSTALL_CLI:-1} == 1 ]]; then "$tool" --version; fi
done
if [[ $access == tailscale ]]; then
  echo 'Only select your own devices. They will have shell and file access without a separate login.'
  echo '仅选择你本人的设备。授权设备可直接访问终端和文件，无需网页登录。'
  fresh=0
  if ! command -v tailscale >/dev/null; then
    [[ ! -d /var/lib/tailscale && ! -e /var/run/tailscale/tailscaled.sock ]] &&
      ! command -v tailscaled >/dev/null || fail 'Existing Tailscale installation detected. Restore its CLI first.'
    fetch https://tailscale.com/install.sh "$stage/tailscale.sh"
    sh "$stage/tailscale.sh" </dev/null
    sudo systemctl enable --now tailscaled
    fresh=1
  fi
  ts=$(type -P tailscale)
  [[ $ts == /* ]] || fail 'Tailscale CLI must have an absolute path.'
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
    Running) echo 'Reusing the connected Tailscale node.' ;;
    NeedsLogin)
      echo 'Open the login link or scan the QR code. Keep it private.'
      if ((fresh)); then
        sudo "$ts" up --qr --accept-dns=false --accept-routes=false --timeout=5m
      else
        sudo "$ts" up --qr --timeout=5m
      fi ;;
    NeedsMachineAuth) echo 'Approve this device in the Tailscale admin console.' ;;
    *) fail "Tailscale state: $state. Start the node yourself and retry. Existing network preferences were left alone." ;;
  esac
  for attempt in {1..150}; do
    state=$(ts_state)
    [[ $state == Running ]] && break
    sleep 2
  done
  [[ $state == Running ]] || fail 'Tailscale is not connected. Check device approval and retry.'
  node tailscale.mjs list "$status_file"
  if [[ -z $trusted && $previous == tailscale && -n ${stored:-} ]]; then
    echo 'Keeping previously authorized device IDs. Set LZ12_TS_PEERS to replace them.'
    config=$(node tailscale.mjs reuse "$status_file" "$stored" "$ts")
  else
    if [[ -z $trusted ]]; then
      prompt 'Trusted client IPv4(s), comma-separated / 授权设备 IP（逗号分隔）: ' trusted || fail 'Set LZ12_TS_PEERS to trusted client IPs.'
    fi
    config=$(node tailscale.mjs save "$status_file" "$trusted" "$ts")
  fi
  tailip=$(node -p 'JSON.parse(process.argv[1]).host' "$config")
  rm -f -- "$status_file"
  if (( !fresh )) && ! systemctl is-enabled --quiet tailscaled 2>/dev/null; then
    echo 'Existing tailscaled is not enabled at boot. Its startup policy was preserved.'
  fi
fi
printf '%s %s\n' "$access" "${config:-}" > "$stage/access"
# Capture only executable locations. Never persist the installing shell's environment.
paths="$root/node/bin:$root/cli/bin:$base"
for tool in codex claude agy; do
 if standalone_cli "$tool"; then paths="$paths:$(dirname "$(command -v "$tool")")"; fi
done
{
  echo '#!/usr/bin/env bash'
  printf 'export PATH=%q:"$PATH"\n' "$paths"
  printf 'export PORT=%q LZ12_HOST=127.0.0.1 LZ12_PEER=127.0.0.1\n' "$port"
  printf 'export LZ12_TAILNET=%q\n' "${config:-}"
  echo 'cd "$HOME/.local/share/lz12/app" || exit 1'
  echo 'if [[ "${LZ12_HEADLESS:-0}" != 1 && -z "${DISPLAY:-}" && -z "${WAYLAND_DISPLAY:-}" ]] && command -v xvfb-run >/dev/null && command -v xauth >/dev/null; then exec xvfb-run -a node server.mjs; fi'
  echo 'exec node server.mjs'
} > "$stage/launcher"
chmod 700 "$stage/launcher"
cd "$root"
if [[ -d app ]]; then mv app "previous-$(date +%s)-$$"; fi
mv "$stage/app" app
mv "$stage/launcher" "$base/lz12"
mv "$stage/access" "$root/access"
instructions() {
  case $access in
    ssh) echo "On the client run: ssh -N -L $port:127.0.0.1:$port $(id -un)@SERVER" ;;
    tailscale) echo "Trusted devices / 授权设备访问: http://$tailip:$port/"
      echo "Keep Tailscale connected. Vault and Muse pairing still require loopback." ;;
  esac
}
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
      if [[ $access == tailscale ]] && ! grep -qi '^X-LZ12-Tailnet: ready' "$stage/health"; then
        sleep 1
        continue
      fi
      printf 'LZ12 is running at http://127.0.0.1:%s/\n' "$port"
      instructions
      exit 0
    fi
    sleep 1
  done
  fail 'Listener not ready. Check journalctl --user -u lz12.service.'
else
  echo "Automatic startup is disabled or systemd is unavailable."
  echo "Installed. Start with $base/lz12 and open http://127.0.0.1:$port/"
  instructions
fi
