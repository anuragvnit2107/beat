#!/usr/bin/env bash
set -euo pipefail

# Builds a real installable Ubuntu/Debian .deb package: beats_1.0.0_all.deb
# Requires only dpkg-deb (pre-installed on Ubuntu / Debian).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
VERSION="1.0.0"
PKG_NAME="beats"
OUT_DEB="${ROOT_DIR}/${PKG_NAME}_${VERSION}_all.deb"
BUILD_ROOT="$(mktemp -d)"
trap 'rm -rf "${BUILD_ROOT}"' EXIT

STAGE="${BUILD_ROOT}/${PKG_NAME}_${VERSION}_all"
mkdir -p \
  "${STAGE}/DEBIAN" \
  "${STAGE}/opt/beats" \
  "${STAGE}/usr/bin" \
  "${STAGE}/usr/share/applications"

# Copy pre-built app bundle and native Python GTK/WebKit launcher
cp -r "${SCRIPT_DIR}/app" "${STAGE}/opt/beats/app"
cp "${SCRIPT_DIR}/beats-launcher.py" "${STAGE}/opt/beats/beats-launcher.py"
chmod 755 "${STAGE}/opt/beats/beats-launcher.py"

# /usr/bin/beats entrypoint
cat > "${STAGE}/usr/bin/beats" <<'EOF'
#!/usr/bin/env bash
exec /usr/bin/python3 /opt/beats/beats-launcher.py "$@"
EOF
chmod 755 "${STAGE}/usr/bin/beats"

# Desktop entry (.desktop) with full audio MIME types for Ubuntu Default Music Player
sed "s|__BEATS_BIN__|/usr/bin/beats|g" "${SCRIPT_DIR}/beats.desktop.template" > "${STAGE}/usr/share/applications/beats.desktop"
chmod 644 "${STAGE}/usr/share/applications/beats.desktop"

# Install hicolor app icons
for size in 48 64 128 256 512; do
  SRC_ICON="${SCRIPT_DIR}/app/icons/beats-${size}.png"
  if [ -f "${SRC_ICON}" ]; then
    mkdir -p "${STAGE}/usr/share/icons/hicolor/${size}x${size}/apps"
    cp "${SRC_ICON}" "${STAGE}/usr/share/icons/hicolor/${size}x${size}/apps/beats.png"
    chmod 644 "${STAGE}/usr/share/icons/hicolor/${size}x${size}/apps/beats.png"
  fi
done

# DEBIAN/control
INSTALLED_SIZE="$(du -sk "${STAGE}" | cut -f1)"
cat > "${STAGE}/DEBIAN/control" <<EOF
Package: ${PKG_NAME}
Version: ${VERSION}
Section: sound
Priority: optional
Architecture: all
Installed-Size: ${INSTALLED_SIZE}
Depends: python3, python3-gi, gir1.2-gtk-4.0, gir1.2-webkit-6.0, gir1.2-gstreamer-1.0, gstreamer1.0-plugins-base, gstreamer1.0-plugins-good, gstreamer1.0-plugins-bad, gstreamer1.0-plugins-ugly, gstreamer1.0-libav, gstreamer1.0-pipewire | gstreamer1.0-pulseaudio | gstreamer1.0-alsa
Recommends: ffmpeg, mpv, xdg-utils, desktop-file-utils, zenity, libnotify-bin
Maintainer: Beats Music Player <support@beats.local>
Homepage: https://beats.local
Description: Independent desktop music player with adaptive themes and synced lyrics
 Beats is a standalone personal music player featuring Liquid Glass light and
 Pure Dark themes, adaptive album-art colors, folder sync, synchronized .LRC
 lyrics, playlists, auto-adaptive UI zoom, and a draggable mini player widget.
EOF

# DEBIAN/postinst (refresh desktop launcher database & icon cache)
cat > "${STAGE}/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -f -t /usr/share/icons/hicolor || true
fi
exit 0
EOF
chmod 755 "${STAGE}/DEBIAN/postinst"

# DEBIAN/postrm
cat > "${STAGE}/DEBIAN/postrm" <<'EOF'
#!/bin/sh
set -e
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -f -t /usr/share/icons/hicolor || true
fi
exit 0
EOF
chmod 755 "${STAGE}/DEBIAN/postrm"

# Build the real .deb package
dpkg-deb --root-owner-group --build "${STAGE}" "${OUT_DEB}"
ls -lh "${OUT_DEB}"
