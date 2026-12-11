#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_URL="${LUMENVALE_REPO:-https://github.com/Protoevaneglium/lumenvale-pixelworld.git}"
TARGET_DIR="${LUMENVALE_DIR:-$HOME/lumenvale-pixelworld}"
RUN_SERVER=0
OPEN_APK=0

for arg in "$@"; do
  case "$arg" in
    --run) RUN_SERVER=1 ;;
    --apk) OPEN_APK=1 ;;
  esac
done

echo "==> Lumenvale PixelWorld — Termux Sync & Android Test Env"

# Ensure git and node exist in Termux
if command -v pkg >/dev/null 2>&1; then
  MISSING=()
  command -v git >/dev/null 2>&1 || MISSING+=(git)
  command -v node >/dev/null 2>&1 || MISSING+=(nodejs)
  if [ "${#MISSING[@]}" -gt 0 ]; then
    echo "==> Installing Termux packages: ${MISSING[*]}"
    pkg update -y && pkg install -y "${MISSING[@]}"
  fi
fi

# Clone or fast-forward pull latest repo
if [ -d "$TARGET_DIR/.git" ]; then
  echo "==> Pulling latest updates into $TARGET_DIR..."
  git -C "$TARGET_DIR" pull --ff-only
else
  echo "==> Cloning Lumenvale into $TARGET_DIR..."
  git clone "$REPO_URL" "$TARGET_DIR"
fi

cd "$TARGET_DIR"

# Copy prebuilt Android APK into Android Downloads if Termux storage is linked
APK_PATH="$TARGET_DIR/releases/lumenvale-debug.apk"
if [ -f "$APK_PATH" ]; then
  if [ -d "$HOME/storage/downloads" ]; then
    cp -f "$APK_PATH" "$HOME/storage/downloads/lumenvale-debug.apk"
    echo "==> Copied APK to Android Downloads: ~/storage/downloads/lumenvale-debug.apk"
  else
    echo "==> APK ready at: $APK_PATH"
    echo "    (Tip: run 'termux-setup-storage' once to auto-copy APK into Android Downloads)"
  fi

  if [ "$OPEN_APK" -eq 1 ] && command -v termux-open >/dev/null 2>&1; then
    echo "==> Opening Android APK installer..."
    termux-open "$APK_PATH"
  fi
fi

if [ "$RUN_SERVER" -eq 1 ]; then
  echo "==> Installing npm dependencies & starting local Vite test server..."
  npm install
  echo "==> Open http://127.0.0.1:5173 in Chrome on Android!"
  npm run dev -- --host 0.0.0.0
else
  echo ""
  echo "Done! Quick commands inside $TARGET_DIR:"
  echo "  • Run local browser test server:  cd $TARGET_DIR && npm install && npm run dev"
  echo "  • Install Android APK directly:   termux-open $APK_PATH"
  echo "  • Pull + auto-run next time:      bash $TARGET_DIR/scripts/termux-pull.sh --run"
fi
