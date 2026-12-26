# Building Beats for Windows 11

Beats ships with a native **Windows 11 Electron desktop shell** (`electron/`) that opens in its own app window (not in a web browser), with:
- Native Windows 11 folder & file pickers
- Direct `.LRC` / `.TXT` lyrics destination path saving (`C:\...`, `D:\...`, `%USERPROFILE%\Music\Lyrics`, or `~/Music/Lyrics`)
- Automatic folder creation if the chosen lyrics folder does not exist yet
- Streaming playback directly from local drives with instant seeking
- Windows Recycle Bin support when removing files from disk
- Single-instance launch and Explorer file associations (`.mp3`, `.flac`, `.wav`, `.m4a`, `.ogg`, `.opus`, `.aac`, `.wma`, `.lrc`)

## Project Structure for Windows Builds

```text
.github/workflows/build-windows.yml   # Builds Windows 11 .exe automatically on GitHub
electron/
  main.cjs                            # Native Windows 11 window + local media/lyrics server
  preload.cjs                         # Secure window bridge (window.beatsDesktop)
  helpers.cjs                         # Windows paths, reserved filenames, MIME & Range helpers
  helpers.test.ts                     # Unit tests for Windows desktop helpers
build/
  icon.png                            # App icon (512x512)
  icon.ico                            # Multi-size Windows 11 icon
electron-builder.yml                  # NSIS installer + Portable .exe configuration
```

## Build on GitHub (No Windows SDK Needed Locally)

1. Push this project to a GitHub repository (`main` or `master` branch).
2. Open the **Actions** tab in GitHub.
3. Select **Build Windows 11 Installer** and wait for the run to finish (or click **Run workflow** manually).
4. Under **Artifacts**, download **Beats-Windows-11-Installer**.
5. Inside the zip you will find:
   - `Beats-1.0.0-Windows-11-x64.exe` (Windows 11 installer with Start Menu & Desktop shortcut)
   - Portable `.exe` build (runs immediately without installing)

To publish a downloadable GitHub Release automatically, push a version tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

## Build Locally on Windows 11

```powershell
npm install
npm install --no-save electron electron-builder
npm run build
npx electron-builder --win nsis portable --x64 --config electron-builder.yml
```

Installers are created inside the `release\` folder.
