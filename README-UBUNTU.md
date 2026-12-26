# Installing Beats on Ubuntu 26.04 (Standalone App)

Beats ships as a self-contained Ubuntu `.deb` package (`beats_1.0.0_all.deb`) with **zero Node.js, zero npm, and zero browser tabs** — it opens in its own native **GTK / WebKit** desktop window with full **GStreamer** audio playback codecs (MP3, FLAC, WAV, OGG, OPUS, M4A, AAC, WebM).

## Option 1: Reinstall / Install `.deb` Package (Recommended)

After extracting the ZIP, remove any old user-space copy that could shadow `/usr/bin/beats` and install the `.deb`:

```bash
rm -f ~/.local/bin/beats ~/.local/share/applications/beats.desktop
sudo apt update && sudo apt install -y --reinstall ./beats_1.0.0_all.deb
```

## Option 2: User-Space Installer (`install.sh`)

```bash
chmod +x install.sh uninstall.sh && ./install.sh --set-default
```

## Set as Default Music Player

Open **Settings → Apps → Default Apps → Music → Beats** (or run `./install.sh --set-default`). Double-clicking any MP3, FLAC, WAV, OGG, OPUS, M4A, AAC, WebM, or M3U file opens and plays directly in Beats.

## Launch Commands

- Ubuntu Applications menu → **Beats** (right-click dock icon → **Open Mini Player**)
- `beats` — open full standalone window
- `beats --mini` — open directly as the draggable Mini Player
- `beats --software` — launch with software rendering if GPU/Wayland drivers cause a blank window
- `beats "/path/to/song.mp3"` — open and play a file immediately

## Troubleshooting Logs

If Beats ever fails to launch or play audio, inspect:

```bash
cat ~/.local/share/beats/beats.log
```

## Uninstall

- If installed with `.deb`: `sudo apt remove beats`
- If installed with `./install.sh`: `./uninstall.sh`
