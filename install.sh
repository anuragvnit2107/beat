#!/usr/bin/env bash
set -euo pipefail

# beats — Independent Desktop Installer for Ubuntu 26.04
# ZERO Node.js or npm required — uses built-in Python 3 and pre-built app bundle!
# Usage:
#   ./install.sh                # Interactive install (asks to set as default music player)
#   ./install.sh --set-default  # Install and automatically set as default music player
#   ./install.sh --no-default   # Install without changing default music player
#   ./install.sh --uninstall    # Uninstall Beats

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_SHARE_DIR="${HOME}/.local/share/beats"
BIN_DIR="${HOME}/.local/bin"
APPS_DIR="${HOME}/.local/share/applications"
ICONS_BASE="${HOME}/.local/share/icons/hicolor"
DESKTOP_FILE="${APPS_DIR}/beats.desktop"
LAUNCHER_BIN="${BIN_DIR}/beats"

DEFAULT_MODE="ask"
for arg in "$@"; do
  case "$arg" in
    --set-default) DEFAULT_MODE="yes" ;;
    --no-default) DEFAULT_MODE="no" ;;
    --uninstall) exec "${SCRIPT_DIR}/uninstall.sh" ;;
    -h|--help)
      echo "Usage: ./install.sh [--set-default | --no-default | --uninstall]"
      exit 0
      ;;
  esac
done

echo ""
echo "=========================================="
echo "  Installing Beats Music Player (Ubuntu)  "
echo "=========================================="
echo ""

# 1. Verify Python 3 (pre-installed on Ubuntu 26.04)
if ! command -v python3 >/dev/null 2>&1; then
  echo "Error: python3 is required but not installed."
  echo "Install it with: sudo apt update && sudo apt install -y python3"
  exit 1
fi
echo "✓ Found Python 3: $(python3 --version)"

# 2. Locate pre-built app bundle (no Node.js / npm required!)
SOURCE_APP_DIR=""
if [ -f "${SCRIPT_DIR}/desktop/app/index.html" ]; then
  SOURCE_APP_DIR="${SCRIPT_DIR}/desktop/app"
elif [ -f "${SCRIPT_DIR}/dist/index.html" ]; then
  SOURCE_APP_DIR="${SCRIPT_DIR}/dist"
else
  echo "Error: Pre-built Beats app bundle not found (expected desktop/app/index.html)."
  echo "Please re-download the complete release ZIP and run ./install.sh again."
  exit 1
fi

# 3. Verify native standalone window runtime + GStreamer audio codecs
MISSING_PKGS=()
if python3 -c "import gi; gi.require_version('Gtk','4.0'); gi.require_version('WebKit','6.0')" >/dev/null 2>&1; then
  echo "✓ Found native GTK4 + WebKitGTK 6.0 window engine"
elif python3 -c "import gi; gi.require_version('Gtk','3.0'); gi.require_version('WebKit2','4.1')" >/dev/null 2>&1; then
  echo "✓ Found native GTK3 + WebKit2GTK 4.1 window engine"
else
  echo "⚠ Native GTK/WebKit window runtime is missing."
  MISSING_PKGS+=(python3-gi gir1.2-gtk-4.0 gir1.2-webkit-6.0)
fi

for pkg in gir1.2-gstreamer-1.0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-plugins-ugly gstreamer1.0-libav gstreamer1.0-pipewire ffmpeg mpv; do
  if ! dpkg -s "$pkg" >/dev/null 2>&1; then
    MISSING_PKGS+=("$pkg")
  fi
done

if [ "${#MISSING_PKGS[@]}" -gt 0 ]; then
  echo "→ Missing Ubuntu runtime/audio codec packages: ${MISSING_PKGS[*]}"
  if command -v apt-get >/dev/null 2>&1 && [ -t 0 ]; then
    read -r -p "Install missing packages now with sudo apt? [Y/n]: " INSTALL_DEPS
    case "${INSTALL_DEPS}" in
      [nN]|[nN][oO])
        echo "  Skipped. Run manually if the UI or audio does not work:"
        echo "  sudo apt update && sudo apt install -y ${MISSING_PKGS[*]}"
        ;;
      *)
        sudo apt update && sudo apt install -y "${MISSING_PKGS[@]}"
        ;;
    esac
  else
    echo "  Run this to enable native window & full MP3/M4A/FLAC audio playback:"
    echo "  sudo apt update && sudo apt install -y ${MISSING_PKGS[*]}"
  fi
else
  echo "✓ Found GStreamer audio codecs"
fi

# 4. Install pre-built app & Python launcher into ~/.local/share/beats (no sudo!)
echo "→ Installing application files to ${APP_SHARE_DIR}..."
mkdir -p "${APP_SHARE_DIR}" "${BIN_DIR}" "${APPS_DIR}"
rm -rf "${APP_SHARE_DIR}/app" "${APP_SHARE_DIR}/dist" "${APP_SHARE_DIR}/beats-launcher.mjs"
cp -r "${SOURCE_APP_DIR}" "${APP_SHARE_DIR}/app"
cp "${SCRIPT_DIR}/desktop/beats-launcher.py" "${APP_SHARE_DIR}/beats-launcher.py"
chmod +x "${APP_SHARE_DIR}/beats-launcher.py"

# 5. Create executable launcher in ~/.local/bin/beats
PYTHON_BIN="$(command -v python3)"
cat > "${LAUNCHER_BIN}" <<EOF
#!/usr/bin/env bash
exec "${PYTHON_BIN}" "${APP_SHARE_DIR}/beats-launcher.py" "\$@"
EOF
chmod +x "${LAUNCHER_BIN}"

# 6. Install crisp PNG icons into hicolor theme directories
echo "→ Installing Beats app icons..."
for size in 48 64 128 256 512; do
  SRC_ICON="${SOURCE_APP_DIR}/icons/beats-${size}.png"
  if [ ! -f "${SRC_ICON}" ]; then
    SRC_ICON="${SCRIPT_DIR}/public/icons/beats-${size}.png"
  fi
  if [ -f "${SRC_ICON}" ]; then
    mkdir -p "${ICONS_BASE}/${size}x${size}/apps"
    cp "${SRC_ICON}" "${ICONS_BASE}/${size}x${size}/apps/beats.png"
  fi
done

# 7. Install XDG Desktop Entry (.desktop) for Ubuntu App Launcher & Default Apps
echo "→ Registering Beats desktop launcher & audio MIME types..."
sed "s|__BEATS_BIN__|${LAUNCHER_BIN}|g" "${SCRIPT_DIR}/desktop/beats.desktop.template" > "${DESKTOP_FILE}"
chmod 644 "${DESKTOP_FILE}"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${APPS_DIR}" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${ICONS_BASE}" >/dev/null 2>&1 || true
fi

# 8. Optionally set Beats as the default music player in Ubuntu 26.04
SET_DEFAULT="${DEFAULT_MODE}"
if [ "${SET_DEFAULT}" = "ask" ] && [ -t 0 ]; then
  echo ""
  read -r -p "Set Beats as your default music player in Ubuntu 26.04? [Y/n]: " ANSWER
  case "${ANSWER}" in
    [nN]|[nN][oO]) SET_DEFAULT="no" ;;
    *) SET_DEFAULT="yes" ;;
  esac
fi

if [ "${SET_DEFAULT}" = "yes" ]; then
  if command -v xdg-mime >/dev/null 2>&1; then
    echo "→ Setting Beats as default application for audio files..."
    for mime in \
      audio/mpeg audio/mp3 audio/flac audio/x-flac \
      audio/wav audio/x-wav audio/wave \
      audio/ogg audio/x-vorbis+ogg audio/opus \
      audio/mp4 audio/x-m4a audio/m4a \
      audio/aac audio/x-aac audio/aiff audio/x-aiff audio/webm \
      audio/x-ms-wma audio/x-matroska audio/x-ape audio/x-wavpack \
      audio/amr audio/3gpp \
      audio/x-mpegurl application/vnd.apple.mpegurl; do
      xdg-mime default beats.desktop "$mime" >/dev/null 2>&1 || true
    done
    echo "✓ Beats is now registered as your default music player."
  else
    echo "⚠ xdg-mime not found. Set Beats manually in Settings → Apps → Default Apps → Music."
  fi
fi

# 9. Helpful PATH notice if ~/.local/bin isn't in PATH yet
if [[ ":${PATH}:" != *":${BIN_DIR}:"* ]]; then
  echo ""
  echo "Note: Add ${BIN_DIR} to your PATH to launch 'beats' from any terminal:"
  echo "  echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/.bashrc && source ~/.bashrc"
fi

echo ""
echo "=========================================="
echo "  ✓ Beats installed successfully!         "
echo "=========================================="
echo ""
echo "• Open from Ubuntu Applications menu: search \"Beats\""
echo "• Open from terminal:                 beats"
echo "• Open Mini Player directly:          beats --mini"
echo "• Double-click any MP3/FLAC/WAV/OGG/M4A file to play in Beats"
echo "• Default app settings:               Settings → Apps → Default Apps → Music"
echo "• Uninstall anytime:                  ./uninstall.sh"
echo ""
