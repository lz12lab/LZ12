#!/usr/bin/env bash
# Optional, machine-wide Muse bridge. Run as the LZ12 owner.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
[[ $EUID != 0 && -d /run/systemd/system ]] || { echo 'Requires a normal user and systemd.' >&2; exit 1; }
owner=$(id -un)
dest=/opt/lz12-muse
if [[ -e "$dest" ]] && ! grep -Fxq "$owner" "$dest/.lz12-owner"; then
  echo 'An unmanaged Muse bridge already exists. Leaving it untouched.' >&2
  exit 1
fi
if [[ ! -d "$dest" ]] && (id lz12-muse >/dev/null 2>&1 || getent group lz12-muse-chat >/dev/null || systemctl cat lz12-muse.service >/dev/null 2>&1); then
  echo 'Reserved Muse service or account already in use.' >&2
  exit 1
fi
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
curl -fsSL --retry 3 https://codeload.github.com/meta/muse-gadget-sdk/tar.gz/dfff3ea5e2b97b493b0b6495cb290dd2221662ed -o "$stage/sdk.tgz"
curl -fsSL --retry 3 https://files.pythonhosted.org/packages/6f/28/258ebab549c2bf3e64d2b0217b973467394a9cea8c42f70418ca2c5d0d2e/websockets-16.0-py3-none-any.whl -o "$stage/ws.whl"
(
  cd "$stage"
  echo 'e83e05cb5cf1a9880e4437a9ab10ddc5f78fd3bce8f9ab5ab78c4220d8595a11  sdk.tgz' | sha256sum -c -
  echo '1637db62fad1dc833276dded54215f2c7fa46912301a24bd94d45d46a011ceec  ws.whl' | sha256sum -c -
  tar xzf sdk.tgz --strip-components=1
  python3 -m zipfile -e ws.whl wheel
)
/usr/bin/python3 -c 'import sys; assert sys.version_info >= (3,10)'
sudo apt-get update
sudo apt-get install -y bluez python3-dbus python3-gi python3-cryptography
getent group lz12-muse-chat >/dev/null || sudo groupadd --system lz12-muse-chat
id lz12-muse >/dev/null 2>&1 || sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin lz12-muse
sudo usermod -aG lz12-muse-chat "$owner"
sudo install -d -m755 "$dest" "$dest/web"
printf '%s\n' "$owner" > "$stage/owner"
sudo install -m644 "$stage/owner" "$dest/.lz12-owner"
sudo cp -R --no-preserve=ownership "$stage/linux/src/musegadget" "$stage/wheel/websockets" "$stage/wheel/websockets-16.0.dist-info" "$dest/"
sudo chmod -R a+rX "$dest/musegadget" "$dest/websockets" "$dest/websockets-16.0.dist-info"
sudo install -m644 "$stage/LICENSE" bridge.py pictures.py "$dest/"
sudo install -m644 web/*.{py,css,html,js} "$dest/web/"
sudo install -m755 lz12-muse-unpair /usr/local/sbin/
sudo install -m644 lz12-muse.service web/lz12-muse-* /etc/systemd/system/
printf 'BIND=127.0.0.1\nPEER=127.0.0.1\n' > "$stage/web.conf"
sudo install -m600 "$stage/web.conf" /etc/lz12-muse-web.conf
sudo systemctl daemon-reload
sudo systemctl enable lz12-muse-control.socket lz12-muse-web.service lz12-muse.service
sudo systemctl restart lz12-muse-control.socket lz12-muse-web.service lz12-muse.service
echo 'After signing out and back in (or a reboot), open Settings → Muse AI. Forward loopback port 3004 for remote use.'
