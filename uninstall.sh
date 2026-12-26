#!/usr/bin/env bash
set -euo pipefail

APP_SHARE_DIR="${HOME}/.local/share/beats"
BIN_FILE="${HOME}/.local/bin/beats"
DESKTOP_FILE="${HOME}/.local/share/applications/beats.desktop"
ICONS_BASE="${HOME}/.local/share/icons/hicolor"

echo "Uninstalling Beats Music Player..."

rm -f "${BIN_FILE}"
rm -f "${DESKTOP_FILE}"
for size in 48 64 128 256 512; do
  rm -f "${ICONS_BASE}/${size}x${size}/apps/beats.png"
done

if [ -d "${APP_SHARE_DIR}" ]; then
  rm -rf "${APP_SHARE_DIR}/app" "${APP_SHARE_DIR}/dist" "${APP_SHARE_DIR}/beats-launcher.py" "${APP_SHARE_DIR}/beats-launcher.mjs" "${APP_SHARE_DIR}/.instance.json"
  if [ -t 0 ]; then
    read -r -p "Also delete saved Beats library data & profile (${APP_SHARE_DIR}/profile)? [y/N]: " DEL_DATA
    case "${DEL_DATA}" in
      [yY]|[yY][eE][sS]) rm -rf "${APP_SHARE_DIR}" ;;
      *) echo "Kept your saved library data at ${APP_SHARE_DIR}/profile" ;;
    esac
  fi
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${HOME}/.local/share/applications" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${ICONS_BASE}" >/dev/null 2>&1 || true
fi

echo "✓ Beats has been uninstalled."
