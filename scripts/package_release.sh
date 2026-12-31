#!/bin/bash
# Builds the Windows, macOS and Linux packages into build_out/release.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
PYWIN="${PYWIN:-3.14.10}"
VERSION=$(python3 -c "import re; print(re.search(r\"VERSION = '([^']+)'\", open('engine/app.py').read()).group(1))")
OUT="$(realpath -m "${OUT:-$ROOT/build_out/release}")"
case "$ROOT/" in "$OUT"/*) echo "OUT=$OUT contains the source code. Choose another folder."; exit 1;; esac
case "$OUT" in /|"$(realpath -m "$HOME")") echo "OUT=$OUT cannot be used as the output folder."; exit 1;; esac
CACHE="$ROOT/build_out/cache"
STAGE="$ROOT/build_out/stage"
rm -rf "$OUT" "$STAGE"
mkdir -p "$OUT" "$CACHE" "$STAGE"
APP_FILES=(engine vendor ui docs LICENSE NOTICE CREDITS.md README.md requirements.txt)

copy_app() {
  mkdir -p "$1"
  for f in "${APP_FILES[@]}"; do cp -R "$ROOT/$f" "$1/"; done
  find "$1" -name __pycache__ -prune -exec rm -rf {} +
  rm -rf "$1/ui/mm-hq"

}

zip_dir() {
  python3 - "$1" "$2" "$3" <<'PY'
import os, sys, zipfile
parent, folder, archive = sys.argv[1:]
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for root, dirs, files in os.walk(os.path.join(parent, folder)):
        dirs.sort()
        for name in sorted(files):
            path = os.path.join(root, name)
            info = zipfile.ZipInfo.from_file(path, os.path.relpath(path, parent))
            info.compress_type = zipfile.ZIP_DEFLATED
            with open(path, 'rb') as f:
                z.writestr(info, f.read())
PY
}

build_json() {

  VERSION="$VERSION" APP_LIST="${APP_FILES[*]}" python3 - "$@" <<'PY'
import hashlib, json, os, sys
path, flavour, rest = sys.argv[1], sys.argv[2], sys.argv[3:]
b = {'flavour': flavour, 'version': os.environ['VERSION']}
if rest:
    rt, top = rest[0], rest[1:]
    if os.path.isdir(rt):
        lines = []
        for d, _, fs in os.walk(rt):
            for n in fs:
                p = os.path.join(d, n)
                with open(p, 'rb') as f:
                    lines.append((os.path.relpath(p, rt).replace(os.sep, '/'), hashlib.sha256(f.read()).hexdigest()))
        b['runtime'] = hashlib.sha256(''.join('%s  %s\n' % (h, p) for p, h in sorted(lines)).encode()).hexdigest()
    else:
        with open(rt, 'rb') as f:
            b['runtime'] = hashlib.sha256(f.read()).hexdigest()
    b['files'] = os.environ['APP_LIST'].split()
    b['top'] = top
else:
    b['files'] = sorted(set(os.listdir(os.path.dirname(path) or '.')) | {'build.json'})
with open(path, 'w') as f:
    json.dump(b, f, indent=1)
    f.write('\n')
PY
}

echo "== Vice Versa $VERSION"
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt pyinstaller

WIN="$STAGE/win/ViceVersa"
copy_app "$WIN/app"
EMBED="$CACHE/python-$PYWIN-embed-amd64.zip"
[ -f "$EMBED" ] || curl -sSfL -o "$EMBED" "https://www.python.org/ftp/python/$PYWIN/python-$PYWIN-embed-amd64.zip"
python3 -c "import zipfile, sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" "$EMBED" "$WIN/app/python"
PTH=$(ls "$WIN/app/python"/python3*._pth)
printf 'Lib\\site-packages\r\n' >> "$PTH"
WHEELS="$CACHE/wheels-win-$PYWIN"
PYTAG=$(echo "$PYWIN" | awk -F. '{print $1$2}')
.venv/bin/python -m pip download -q --only-binary=:all: --platform win_amd64 --implementation cp --python-version "$PYTAG" \
  -r requirements.txt -d "$WHEELS"
mkdir -p "$WIN/app/python/Lib/site-packages"
for w in "$WHEELS"/*.whl; do python3 -c "import zipfile, sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" "$w" "$WIN/app/python/Lib/site-packages"; done
printf '%s\r\n' '@echo off' 'title Vice Versa' \
  'echo Vice Versa is starting. Your browser opens in a moment.' \
  'echo Keep this window open while you use Vice Versa. Close it, or click Quit in the page, to stop.' \
  'set SAVEGARAGE_DESKTOP=1' \
  'if not exist "%~dp0app\engine\main.py" if exist "%~dp0.update\backup\app\engine\main.py" move "%~dp0.update\backup\app\engine" "%~dp0app\engine" >nul' \
  'set VICE_VERSA_AGAIN=87' \
  ':run' \
  '"%~dp0app\python\python.exe" "%~dp0app\engine\main.py" --open %*' \
  'if %errorlevel%==87 (set SAVEGARAGE_NO_BROWSER=1& goto run)' \
  'if not %errorlevel%==0 pause' > "$WIN/Start Vice Versa.bat"
printf '%s\r\n' 'Vice Versa for Windows 10 and 11' '' \
  '1. Double-click "Start Vice Versa.bat". If Windows SmartScreen appears, click More info, then Run anyway.' \
  '2. When Windows Firewall asks about Python, allow it on private networks. The PS5 connects to this PC.' \
  '3. Your browser opens Vice Versa. Follow the steps on screen.' '' \
  'Saves and backups are kept in %LOCALAPPDATA%\SaveGarage.' \
  'Full guide: see app\docs\guide.md or the project page.' > "$WIN/README.txt"
build_json "$WIN/app/build.json" windows "$WIN/app/python" "Start Vice Versa.bat" README.txt
zip_dir "$STAGE/win" ViceVersa "$OUT/ViceVersa-$VERSION-windows-x64.zip"

MAC="$STAGE/mac/ViceVersa"
copy_app "$MAC/app"
cat > "$MAC/Start Vice Versa.command" <<'SH'
#!/bin/bash
case "$0" in /*) HERE="$(dirname "$0")";; *) HERE="$PWD/$(dirname "$0")";; esac
APP="$HERE/app"
SUPPORT="$HOME/Library/Application Support/SaveGarage"
VENV="$SUPPORT/venv"
LOG="$SUPPORT/setup.log"
BLOCKED="macOS is blocking Terminal from reading the folder Vice Versa is in (Desktop, Downloads or Documents). Move the Vice Versa folder to your home folder or Applications, or allow Terminal in System Settings, Privacy & Security, Files and Folders (or Full Disk Access), then start it again."
stop() { echo "$1"; read -n 1 -s -r -p "Press any key to close."; exit 1; }
why_failed() {
  if grep -qE 'NewConnectionError|Failed to establish a new connection|nodename nor servname|Name or service not known|Temporary failure in name resolution|getaddrinfo failed|Network is unreachable|No route to host|Connection refused|Connection reset|Connection broken|Connection aborted|ConnectTimeoutError|ReadTimeoutError|[Tt]imed out|ProxyError|SSLError|CERTIFICATE_VERIFY_FAILED|IncompleteRead|\(from versions: none\)' "$1" 2>/dev/null; then
    echo network
  elif grep -qE 'PermissionError: \[Errno 1\]|Operation not permitted' "$1" 2>/dev/null; then
    echo blocked
  else
    { grep -E 'Error|ERROR|error' "$1" || grep -v '^[[:space:]]*$' "$1"; } 2>/dev/null | tail -n 1 | sed 's/^[[:space:]]*//'
  fi
}
setup_failed() {
  local why; why="$(why_failed "$1")"
  case "$why" in
    network) stop "Setup failed. Check your internet connection and try again.";;
    blocked) stop "$BLOCKED";;
    "") stop "Setup failed. Try again, and if it fails again, ask for help with what it printed above.";;
    *) stop "Setup failed: $why";;
  esac
}
mkdir -p "$SUPPORT" && cd "$SUPPORT" || stop "Vice Versa can't use its data folder $SUPPORT."
[ -f "$APP/engine/main.py" ] || { [ -f "$HERE/.update/backup/app/engine/main.py" ] && mv "$HERE/.update/backup/app/engine" "$APP/engine"; }
if ! ERR="$( { ls "$APP" && cat "$APP/requirements.txt" "$APP/engine/main.py"; } 2>&1 >/dev/null )"; then
  case "$ERR" in *"Operation not permitted"*) stop "$BLOCKED";; esac
  echo "$ERR"
  stop "Vice Versa can't read its files in $APP. Unzip the download again and start it from the new folder."
fi
PY=""
for c in python3.15 python3.14 python3.13 python3.12 python3.11 python3.10 python3.9 python3; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' 2>/dev/null; then PY="$c"; break; fi
done
[ -n "$PY" ] || stop "Vice Versa needs Python 3.9 or newer. Install it from https://www.python.org/downloads/macos/ and open this again."
FRESH=""
if [ ! -x "$VENV/bin/python" ]; then
  echo "Setting up Vice Versa for the first time. This takes a minute."
  if ! "$PY" -m venv "$VENV" >"$LOG" 2>&1; then cat "$LOG"; rm -rf "$VENV"; setup_failed "$LOG"; fi
  FRESH=1
fi
if ! "$VENV/bin/python" -c 'import psutil, cryptography' 2>/dev/null; then
  [ -n "$FRESH" ] || echo "Adding what this version of Vice Versa needs. This takes a minute."
  if ! "$VENV/bin/python" -m pip install -q -r "$APP/requirements.txt" >"$LOG" 2>&1; then
    cat "$LOG"
    WHY="$(why_failed "$LOG")"
    [ "$WHY" != blocked ] || stop "$BLOCKED"
    if [ -n "$FRESH" ] || ! "$VENV/bin/python" -c 'import cryptography' 2>/dev/null; then rm -rf "$VENV"; setup_failed "$LOG"; fi

    if [ "$WHY" = network ]; then
      echo "Vice Versa couldn't add a package it needs (check your internet connection). It starts anyway; start it again once you're online."
    else
      echo "Vice Versa couldn't add a package it needs (${WHY:-pip stopped}). It starts anyway; start it again to try once more."
    fi
  fi
fi
MACVER="$(sw_vers -productVersion 2>/dev/null)"
MAJOR="${MACVER%%.*}"; MINOR="${MACVER#*.}"; MINOR="${MINOR%%.*}"
if [ "$MAJOR" = 10 ] && [[ "$MINOR" =~ ^[0-9]+$ ]] && [ "$MINOR" -lt 14 ] && [ "$(id -u 2>/dev/null)" != 0 ]; then
  echo "This Mac runs macOS $MACVER. Before macOS 10.14, pairing with the PS5 and sending a save back need administrator rights."
  echo "To pair or send back, type a and press Return, then type your Mac password. Vice Versa gives its files back to you."
  echo "To download and edit saves, just press Return."
  read -r -p "> " ANSWER
  case "$ANSWER" in
    a|A)
      if sudo -v; then
        echo "Vice Versa is running with administrator rights. Keep this window open while you use it. Close it, or click Quit in the page, to stop. Start it the usual way once you are done sending back."
        exec sudo /usr/bin/env HOME="$HOME" SAVEGARAGE_DESKTOP=1 "$VENV/bin/python" "$APP/engine/main.py" --open
      fi
      echo "Starting without administrator rights.";;
  esac
fi
echo "Vice Versa is running. Keep this window open while you use it. Close it, or click Quit in the page, to stop."
SAVEGARAGE_DESKTOP=1 exec "$VENV/bin/python" "$APP/engine/main.py" --open
SH
chmod +x "$MAC/Start Vice Versa.command"
cat > "$MAC/README.txt" <<'TXT'
Vice Versa for macOS

1. Double-click "Start Vice Versa.command". If macOS says it can't check the developer, right-click it, choose Open,
   then Open again. You only do this once.
2. The first start sets up Vice Versa (needs Python 3.9 or newer and an internet connection).
3. Allow access to devices on your local network when asked. The PS5 connects to this Mac.
4. Your browser opens Vice Versa. Follow the steps on screen.

If it says macOS is blocking Terminal or "Operation not permitted", move the Vice Versa folder out of Desktop,
Downloads and Documents (to your home folder or Applications) and start it again.
Saves and backups are kept in ~/Library/Application Support/SaveGarage.
TXT
build_json "$MAC/app/build.json" macos "$MAC/app/requirements.txt" "Start Vice Versa.command" README.txt
zip_dir "$STAGE/mac" ViceVersa "$OUT/ViceVersa-$VERSION-macos.zip"

./scripts/build_linux.sh >/dev/null
cat > build_out/dist/SaveGarage/README.txt <<'TXT'
Vice Versa for Linux

Run ./SaveGarage --open (or ./SaveGarage --help for options). curl must be installed.
The PS5 protocol uses ports 1004 to 1006, which Linux keeps for root. Allow them while you use Vice Versa:
  sudo sysctl -w net.ipv4.ip_unprivileged_port_start=1004
and set it back afterwards with ...=1024. Saves and backups are kept in ~/.local/share/SaveGarage.
TXT
build_json build_out/dist/SaveGarage/build.json linux
tar -C build_out/dist -czf "$OUT/ViceVersa-$VERSION-linux-x64.tar.gz" SaveGarage

(cd "$OUT" && sha256sum ViceVersa-* > SHA256SUMS.txt)
rm -rf "$STAGE"
echo "== release files in build_out/release:"
ls -la "$OUT"
cat "$OUT/SHA256SUMS.txt"
