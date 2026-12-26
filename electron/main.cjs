'use strict';

const { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');
const {
  SUPPORTED_AUDIO_EXTS,
  SUPPORTED_LYRIC_EXTS,
  classifyMediaKind,
  expandUserPath,
  extractCliMediaPaths,
  guessMime,
  isAbsoluteAnyPlatform,
  isPathInsideRoot,
  makeStableId,
  parseByteRange,
  sanitizeLyricFilename,
  shouldSkipScanDir,
  toPosixRelativePath,
} = require('./helpers.cjs');

// Ensure single running instance on Windows 11 (Explorer double-clicks pass files to the existing window)
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

// Optimize media/audio autoplay inside dedicated desktop player window
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.beats.musicplayer');
}

const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const ICON_FALLBACK_PATH = path.resolve(__dirname, '..', 'build', 'icon.png');
function resolveThemeIcon(theme) {
  const isLight = theme === 'light';
  const names =
    process.platform === 'win32'
      ? isLight
        ? ['icon-light.ico', 'icon-light.png', 'icon.ico', 'icon.png']
        : ['icon-dark.ico', 'icon-dark.png', 'icon.ico', 'icon.png']
      : isLight
        ? ['icon-light.png', 'icon.png']
        : ['icon-dark.png', 'icon.png'];
  const bases = [
    process.resourcesPath ? path.join(process.resourcesPath, 'icons') : '',
    path.resolve(__dirname, '..', 'build'),
    path.resolve(__dirname, 'assets'),
  ].filter(Boolean);
  for (const base of bases) {
    for (const name of names) {
      const candidate = path.join(base, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return fs.existsSync(ICON_FALLBACK_PATH) ? ICON_FALLBACK_PATH : undefined;
}
const SESSION_COOKIE_NAME = 'beats_session';
const MAX_JSON_BYTES = 8 * 1024 * 1024;
const MAX_AUDIO_UPLOAD_BYTES = 250 * 1024 * 1024;

let mainWindow = null;
let localServer = null;
let serverUrl = '';
let sessionToken = crypto.randomBytes(32).toString('hex');
let currentTheme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
let normalBounds = { width: 1280, height: 820 };
let currentMode = 'normal';

const allowedFiles = new Map(); // id -> { path: string, mime: string }
const allowedRoots = new Set(); // normalized absolute folder paths
const pendingOpenFiles = [];

function getUserDataPaths() {
  const userDataDir = app.getPath('userData');
  return {
    userDataDir,
    foldersFile: path.join(userDataDir, 'folders.json'),
    audioCacheDir: path.join(userDataDir, 'audio-cache'),
  };
}

function loadFoldersStore() {
  const { foldersFile } = getUserDataPaths();
  try {
    const raw = fs.readFileSync(foldersFile, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      music: Array.isArray(parsed?.music) ? parsed.music : [],
      lyrics: parsed?.lyrics && typeof parsed.lyrics === 'object' ? parsed.lyrics : null,
    };
  } catch {
    return { music: [], lyrics: null };
  }
}

function saveFoldersStore(store) {
  const { userDataDir, foldersFile } = getUserDataPaths();
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(foldersFile, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Ignore transient write errors
  }
}

function hydrateAllowedRoots() {
  const store = loadFoldersStore();
  for (const item of store.music) {
    if (item && typeof item.path === 'string' && item.path.trim()) {
      allowedRoots.add(path.resolve(item.path));
    }
  }
  if (store.lyrics && typeof store.lyrics.path === 'string' && store.lyrics.path.trim()) {
    allowedRoots.add(path.resolve(store.lyrics.path));
  }
}

function registerMediaFile(filePath) {
  const resolved = path.resolve(filePath);
  const stat = fs.statSync(resolved);
  const id = makeStableId('', resolved, 24);
  const mime = guessMime(resolved);
  allowedFiles.set(id, { path: resolved, mime });
  return { id, mime, stat, resolved };
}

function enqueueOpenPaths(paths) {
  const added = [];
  for (const raw of paths) {
    try {
      const resolved = path.resolve(raw);
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) continue;
      const kind = classifyMediaKind(resolved, true);
      if (kind !== 'audio' && kind !== 'lrc') continue;
      const { id, mime, stat } = registerMediaFile(resolved);
      const item = {
        id,
        name: path.basename(resolved),
        size: stat.size,
        lastModified: Math.round(stat.mtimeMs),
        mimeType: mime,
        kind,
      };
      pendingOpenFiles.push(item);
      added.push(item);
    } catch {
      // Skip unreadable file paths
    }
  }
  return added;
}

function scanFolderRecursive(rootPath, includeTxt = false) {
  const root = path.resolve(rootPath);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    const err = new Error(`Folder not found: ${root}`);
    err.code = 'ENOENT';
    throw err;
  }

  const rootName = path.basename(root) || root;
  const discovered = [];
  const visitedDirs = new Set();

  function walk(dir) {
    let realDir;
    try {
      realDir = fs.realpathSync(dir);
    } catch {
      return;
    }
    const dirKey = process.platform === 'win32' ? realDir.toLowerCase() : realDir;
    if (visitedDirs.has(dirKey)) return;
    visitedDirs.add(dirKey);

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!shouldSkipScanDir(entry.name)) {
          walk(fullPath);
        }
        continue;
      }

      if (!entry.isFile() && !entry.isSymbolicLink()) continue;
      const kind = classifyMediaKind(entry.name, includeTxt);
      if (!kind) continue;

      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        const { id, mime } = registerMediaFile(fullPath);
        const relFromRoot = path.relative(root, fullPath);
        discovered.push({
          id,
          name: entry.name,
          relativePath: toPosixRelativePath(rootName, relFromRoot),
          size: stat.size,
          lastModified: Math.round(stat.mtimeMs),
          mimeType: mime,
          kind,
        });
      } catch {
        // Skip unreadable files
      }
    }
  }

  walk(root);

  return {
    folder: {
      id: makeStableId('fld', root, 16),
      name: rootName,
      path: root,
    },
    files: discovered,
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_JSON_BYTES) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function isSessionAuthorized(req) {
  const cookieHeader = req.headers.cookie || '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE_NAME && rest.join('=') === sessionToken) {
      return true;
    }
  }
  return false;
}

function streamFile(req, res, filePath, mimeType, options = {}) {
  const { cacheControl = 'no-store', setSessionCookie = false, headOnly = false } = options;
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
  } catch {
    res.writeHead(404);
    res.end();
    return;
  }

  const headers = {
    'Content-Type': mimeType,
    'Cache-Control': cacheControl,
    'Accept-Ranges': 'bytes',
  };
  if (setSessionCookie) {
    headers['Set-Cookie'] = `${SESSION_COOKIE_NAME}=${sessionToken}; Path=/; HttpOnly; SameSite=Strict`;
  }

  const range = parseByteRange(req.headers.range, stat.size);
  if (req.headers.range && !range) {
    res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
    res.end();
    return;
  }

  if (range) {
    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${stat.size}`;
    headers['Content-Length'] = range.end - range.start + 1;
    res.writeHead(206, headers);
    if (headOnly) {
      res.end();
      return;
    }
    fs.createReadStream(filePath, { start: range.start, end: range.end }).pipe(res);
    return;
  }

  headers['Content-Length'] = stat.size;
  res.writeHead(200, headers);
  if (headOnly) {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function isAllowedAnyRoot(candidatePath) {
  for (const root of allowedRoots) {
    if (isPathInsideRoot(candidatePath, root)) return true;
  }
  return false;
}

function startLocalServer() {
  hydrateAllowedRoots();

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const headOnly = req.method === 'HEAD';
      let parsedUrl;
      try {
        parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
      } catch {
        res.writeHead(400);
        res.end();
        return;
      }
      const pathname = decodeURIComponent(parsedUrl.pathname);

      // GET / HEAD endpoints
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (pathname === '/api/desktop/health') {
          sendJson(res, 200, {
            app: 'beats',
            ok: true,
            platform: process.platform,
            electron: true,
          });
          return;
        }

        if (pathname === '/api/desktop/audio/caps') {
          sendJson(res, 200, {
            available: true,
            nativeBackend: null,
            supportsDsp: false,
            ffmpeg: false,
            gstLaunch: false,
            canTranscodeWav: false,
          });
          return;
        }

        if (pathname === '/api/desktop/open-files') {
          if (!isSessionAuthorized(req)) {
            res.writeHead(403);
            res.end();
            return;
          }
          if (headOnly) {
            sendJson(res, 200, { files: [] });
            return;
          }
          const batch = pendingOpenFiles.splice(0, pendingOpenFiles.length);
          sendJson(res, 200, { files: batch });
          return;
        }

        if (pathname === '/api/desktop/folders') {
          if (!isSessionAuthorized(req)) {
            res.writeHead(403);
            res.end();
            return;
          }
          sendJson(res, 200, loadFoldersStore());
          return;
        }

        if (pathname.startsWith('/api/desktop/file/') || pathname.startsWith('/api/desktop/media/')) {
          if (!isSessionAuthorized(req)) {
            res.writeHead(403);
            res.end();
            return;
          }
          const prefix = pathname.startsWith('/api/desktop/file/')
            ? '/api/desktop/file/'
            : '/api/desktop/media/';
          const fileId = pathname.slice(prefix.length);
          const entry = allowedFiles.get(fileId);
          if (!entry) {
            res.writeHead(404);
            res.end();
            return;
          }
          streamFile(req, res, entry.path, entry.mime, {
            cacheControl: 'no-store',
            headOnly,
          });
          return;
        }

        // Static assets from built dist/ folder
        const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        let target = path.resolve(DIST_DIR, relPath);
        if (!isPathInsideRoot(target, DIST_DIR)) {
          res.writeHead(403);
          res.end();
          return;
        }
        if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          target = path.resolve(DIST_DIR, 'index.html');
        }
        const isHtml = path.extname(target).toLowerCase() === '.html';
        streamFile(req, res, target, guessMime(target), {
          cacheControl: isHtml ? 'no-cache' : 'public, max-age=86400',
          setSessionCookie: isHtml,
          headOnly,
        });
        return;
      }

      // POST endpoints
      if (req.method === 'POST') {
        if (!isSessionAuthorized(req)) {
          res.writeHead(403);
          res.end();
          return;
        }

        if (pathname === '/api/desktop/pick-folder') {
          try {
            const payload = await readJsonBody(req);
            const purpose = String(payload.purpose || 'music');
            const title = String(
              payload.title ||
                (purpose === 'lyrics' ? 'Select Lyrics Folder' : 'Select Music Folder')
            );
            const shouldSave = payload.save !== false;

            const store = loadFoldersStore();
            let defaultPath = '';
            if (typeof payload.initialDir === 'string' && payload.initialDir.trim()) {
              const cand = path.resolve(expandUserPath(payload.initialDir));
              if (fs.existsSync(cand) && fs.statSync(cand).isDirectory()) {
                defaultPath = cand;
              }
            }
            if (!defaultPath && purpose === 'lyrics' && store.lyrics?.path) {
              const cand = path.resolve(store.lyrics.path);
              if (fs.existsSync(cand) && fs.statSync(cand).isDirectory()) {
                defaultPath = cand;
              }
            }
            if (!defaultPath) {
              try {
                defaultPath = app.getPath('music');
              } catch {
                defaultPath = app.getPath('home');
              }
            }

            const result = await dialog.showOpenDialog(mainWindow || undefined, {
              title,
              defaultPath,
              properties: ['openDirectory', 'createDirectory'],
            });

            if (result.canceled || !result.filePaths?.[0]) {
              sendJson(res, 200, { cancelled: true });
              return;
            }

            const root = path.resolve(result.filePaths[0]);
            const folderInfo = {
              id: makeStableId('fld', root, 16),
              name: path.basename(root) || root,
              path: root,
            };
            allowedRoots.add(root);

            if (shouldSave) {
              if (purpose === 'lyrics') {
                store.lyrics = folderInfo;
              } else {
                store.music = [
                  ...store.music.filter(
                    (item) =>
                      item &&
                      typeof item.path === 'string' &&
                      path.resolve(item.path).toLowerCase() !== root.toLowerCase()
                  ),
                  folderInfo,
                ];
              }
              saveFoldersStore(store);
            }

            sendJson(res, 200, { cancelled: false, folder: folderInfo });
          } catch (err) {
            sendJson(res, 500, { error: err?.message || 'Failed to open Windows folder picker.' });
          }
          return;
        }

        if (pathname === '/api/desktop/set-folder') {
          try {
            const payload = await readJsonBody(req);
            const purpose = String(payload.purpose || 'lyrics');
            const createIfMissing = payload.createIfMissing !== false;
            const expanded = expandUserPath(payload.path);

            if (!expanded) {
              sendJson(res, 400, { error: 'Please enter a valid folder path.' });
              return;
            }
            if (!isAbsoluteAnyPlatform(expanded)) {
              sendJson(res, 400, {
                error:
                  'Please enter a full folder path (for example C:\\Users\\You\\Music\\Lyrics or ~/Music/Lyrics).',
              });
              return;
            }

            const root = path.resolve(expanded);
            if (fs.existsSync(root) && !fs.statSync(root).isDirectory()) {
              sendJson(res, 400, { error: 'That path points to a file, not a folder.' });
              return;
            }

            let created = false;
            if (!fs.existsSync(root)) {
              if (!createIfMissing) {
                sendJson(res, 404, { error: 'That folder does not exist.' });
                return;
              }
              fs.mkdirSync(root, { recursive: true });
              created = true;
            }

            const folderInfo = {
              id: makeStableId('fld', root, 16),
              name: path.basename(root) || root,
              path: root,
            };
            allowedRoots.add(root);

            const store = loadFoldersStore();
            if (purpose === 'lyrics') {
              store.lyrics = folderInfo;
            } else {
              store.music = [
                ...store.music.filter(
                  (item) =>
                    item &&
                    typeof item.path === 'string' &&
                    path.resolve(item.path).toLowerCase() !== root.toLowerCase()
                ),
                folderInfo,
              ];
            }
            saveFoldersStore(store);

            sendJson(res, 200, { ok: true, created, folder: folderInfo });
          } catch (err) {
            const status = err?.code === 'EACCES' || err?.code === 'EPERM' ? 403 : 500;
            sendJson(res, status, {
              error:
                status === 403
                  ? 'Windows denied permission to access or create that folder.'
                  : err?.message || 'Could not assign that folder path.',
            });
          }
          return;
        }

        if (pathname === '/api/desktop/open-folder') {
          try {
            const payload = await readJsonBody(req);
            const store = loadFoldersStore();
            let target = '';
            if (payload.purpose === 'lyrics' && store.lyrics?.path) {
              target = path.resolve(store.lyrics.path);
            } else if (typeof payload.path === 'string' && payload.path.trim()) {
              const cand = path.resolve(expandUserPath(payload.path));
              if (isAllowedAnyRoot(cand)) target = cand;
            }
            if (!target || !fs.existsSync(target)) {
              sendJson(res, 404, { error: 'Folder is not available on disk.' });
              return;
            }
            const errMsg = await shell.openPath(target);
            if (errMsg) {
              sendJson(res, 500, { error: errMsg });
              return;
            }
            sendJson(res, 200, { ok: true });
          } catch (err) {
            sendJson(res, 500, { error: err?.message || 'Could not open folder in Explorer.' });
          }
          return;
        }

        if (pathname === '/api/desktop/scan-folder') {
          try {
            const payload = await readJsonBody(req);
            const includeTxt = Boolean(payload.includeTxt);
            const store = loadFoldersStore();
            let targetStr = '';

            if (typeof payload.path === 'string' && payload.path.trim()) {
              const cand = path.resolve(payload.path);
              if (isAllowedAnyRoot(cand)) {
                targetStr = cand;
              }
            } else if (typeof payload.id === 'string' && payload.id.trim()) {
              if (store.lyrics?.id === payload.id) {
                targetStr = store.lyrics.path;
              } else {
                const hit = store.music.find((item) => item?.id === payload.id);
                if (hit?.path) targetStr = hit.path;
              }
            }

            if (!targetStr) {
              sendJson(res, 404, { error: 'Folder is not authorized or no longer exists.' });
              return;
            }
            const result = scanFolderRecursive(targetStr, includeTxt);
            sendJson(res, 200, result);
          } catch (err) {
            const status = err?.code === 'ENOENT' ? 404 : 500;
            sendJson(res, status, { error: err?.message || 'Failed to scan folder.' });
          }
          return;
        }

        if (pathname === '/api/desktop/remove-folder') {
          try {
            const payload = await readJsonBody(req);
            const purpose = String(payload.purpose || 'music');
            const store = loadFoldersStore();
            if (purpose === 'lyrics') {
              store.lyrics = null;
            } else {
              const targetId = payload.id;
              const rawPath = payload.path ? path.resolve(payload.path).toLowerCase() : '';
              store.music = store.music.filter(
                (item) =>
                  item &&
                  item.id !== targetId &&
                  (!rawPath || path.resolve(item.path).toLowerCase() !== rawPath)
              );
            }
            saveFoldersStore(store);
            sendJson(res, 200, { ok: true });
          } catch (err) {
            sendJson(res, 500, { error: err?.message || 'Failed to remove folder.' });
          }
          return;
        }

        if (pathname === '/api/desktop/write-lyric') {
          try {
            const payload = await readJsonBody(req);
            const rawName = String(payload.fileName || '');
            const content = String(payload.content || '');
            const store = loadFoldersStore();
            const lf = store.lyrics;
            if (!lf?.path) {
              sendJson(res, 400, { error: 'No dedicated lyrics folder configured.' });
              return;
            }
            const targetDir = path.resolve(lf.path);
            if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
              sendJson(res, 404, {
                error: 'Lyrics folder does not exist. Re-select or recreate it in Settings.',
              });
              return;
            }
            const safeName = sanitizeLyricFilename(rawName);
            const dest = path.resolve(targetDir, safeName);
            if (!isPathInsideRoot(dest, targetDir) || path.dirname(dest).toLowerCase() !== targetDir.toLowerCase()) {
              res.writeHead(403);
              res.end();
              return;
            }
            fs.writeFileSync(dest, content, 'utf8');
            sendJson(res, 200, { ok: true, fileName: safeName, fullPath: dest });
          } catch (err) {
            const status = err?.code === 'EACCES' || err?.code === 'EPERM' ? 403 : 500;
            sendJson(res, status, {
              error:
                status === 403
                  ? 'Windows denied permission to write to the lyrics folder.'
                  : err?.message || 'Failed to save lyric file.',
            });
          }
          return;
        }

        if (pathname === '/api/desktop/delete-file') {
          try {
            const payload = await readJsonBody(req);
            const mediaId = String(payload.mediaId || '').trim();
            const permanent = Boolean(payload.permanent);
            let targetPath = '';

            if (mediaId && allowedFiles.has(mediaId)) {
              targetPath = allowedFiles.get(mediaId).path;
            } else if (typeof payload.path === 'string' && payload.path.trim()) {
              const cand = path.resolve(payload.path);
              if (isAllowedAnyRoot(cand)) {
                targetPath = cand;
              }
            }

            if (!targetPath) {
              sendJson(res, 404, { error: 'File is not inside an authorized music folder.' });
              return;
            }

            const resolved = path.resolve(targetPath);
            if (!isAllowedAnyRoot(resolved)) {
              sendJson(res, 403, { error: 'Refused to delete file outside authorized music folders.' });
              return;
            }

            const ext = path.extname(resolved).toLowerCase();
            if (!SUPPORTED_AUDIO_EXTS.has(ext) && !SUPPORTED_LYRIC_EXTS.has(ext)) {
              sendJson(res, 403, { error: 'Only supported audio files can be deleted from Beats.' });
              return;
            }

            if (!fs.existsSync(resolved)) {
              if (mediaId) allowedFiles.delete(mediaId);
              sendJson(res, 200, { ok: true, trashed: false, alreadyMissing: true });
              return;
            }

            if (permanent) {
              fs.unlinkSync(resolved);
            } else {
              await shell.trashItem(resolved);
            }

            if (mediaId) allowedFiles.delete(mediaId);
            sendJson(res, 200, { ok: true, trashed: !permanent });
          } catch (err) {
            sendJson(res, 500, { error: err?.message || 'Failed to delete file.' });
          }
          return;
        }

        if (pathname === '/api/desktop/cache-audio') {
          try {
            const contentLength = Number.parseInt(req.headers['content-length'] || '0', 10);
            if (!Number.isFinite(contentLength) || contentLength <= 0 || contentLength > MAX_AUDIO_UPLOAD_BYTES) {
              sendJson(res, 413, { error: 'Audio file exceeds cache size limit.' });
              return;
            }
            const rawName = decodeURIComponent(String(req.headers['x-beats-filename'] || 'audio.mp3'));
            const rawExt = path.extname(rawName).toLowerCase();
            const ext = SUPPORTED_AUDIO_EXTS.has(rawExt) ? rawExt : '.bin';
            const { audioCacheDir } = getUserDataPaths();
            fs.mkdirSync(audioCacheDir, { recursive: true });

            const tmpPath = path.join(audioCacheDir, `upload.${crypto.randomUUID()}.tmp`);
            const hasher = crypto.createHash('sha256');
            const out = fs.createWriteStream(tmpPath);

            await new Promise((resOk, rejErr) => {
              req.on('data', (chunk) => hasher.update(chunk));
              req.on('error', rejErr);
              out.on('error', rejErr);
              out.on('finish', resOk);
              req.pipe(out);
            });

            const digest = hasher.digest('hex').slice(0, 24);
            const destPath = path.join(audioCacheDir, `${digest}${ext}`);
            if (fs.existsSync(destPath)) {
              fs.rmSync(tmpPath, { force: true });
            } else {
              fs.renameSync(tmpPath, destPath);
            }
            allowedFiles.set(digest, { path: destPath, mime: guessMime(destPath) });
            sendJson(res, 200, { id: digest, url: `/api/desktop/media/${digest}` });
          } catch (err) {
            sendJson(res, 500, { error: err?.message || 'Failed to cache audio file.' });
          }
          return;
        }

        sendJson(res, 404, { error: 'Unknown endpoint.' });
        return;
      }

      res.writeHead(405);
      res.end();
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function applyWindowMode(mode) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mode === currentMode && mode !== 'normal') return;

  if (currentMode === 'normal' && !mainWindow.isMaximized() && !mainWindow.isMinimized()) {
    normalBounds = mainWindow.getBounds();
  }

  currentMode = mode;

  if (mode === 'mini') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setMinimumSize(300, 140);
    mainWindow.setSize(360, 208, true);
    return;
  }

  if (mode === 'mini-compact') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setMinimumSize(280, 96);
    mainWindow.setSize(340, 118, true);
    return;
  }

  if (mode === 'dock') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setMinimumSize(180, 48);
    mainWindow.setSize(260, 60, true);
    return;
  }

  mainWindow.setAlwaysOnTop(false);
  mainWindow.setMinimumSize(900, 600);
  mainWindow.setBounds(normalBounds, true);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: normalBounds.width,
    height: normalBounds.height,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Beats',
    icon: resolveThemeIcon(currentTheme),
    backgroundColor: currentTheme === 'dark' ? '#09090b' : '#f4f6fb',
    autoHideMenuBar: true,
    frame: true,
    titleBarStyle: process.platform === 'win32' ? 'hidden' : 'default',
    titleBarOverlay:
      process.platform === 'win32'
        ? {
            color: currentTheme === 'dark' ? '#0f1014' : '#ffffff',
            symbolColor: currentTheme === 'dark' ? '#f4f4f5' : '#18181b',
            height: 44,
          }
        : false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('beats-desktop:maximized', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('beats-desktop:maximized', false);
  });

  // Never open external URLs inside the Electron player shell
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(`${serverUrl}/?desktop=1`);
}

function handleDesktopAction(payload) {
  if (!payload || typeof payload !== 'object') return;
  const action = payload.action;

  if (action === 'setMode') {
    applyWindowMode(payload.mode || 'normal');
    return;
  }

  if (action === 'setTheme') {
    currentTheme = payload.theme === 'light' ? 'light' : 'dark';
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(currentTheme === 'dark' ? '#09090b' : '#f4f6fb');
      const nextIcon = resolveThemeIcon(currentTheme);
      if (nextIcon && typeof mainWindow.setIcon === 'function') {
        try {
          mainWindow.setIcon(nextIcon);
        } catch {
          // Ignore transient icon swap errors
        }
      }
      if (process.platform === 'win32' && typeof mainWindow.setTitleBarOverlay === 'function') {
        mainWindow.setTitleBarOverlay({
          color: currentTheme === 'dark' ? '#0f1014' : '#ffffff',
          symbolColor: currentTheme === 'dark' ? '#f4f4f5' : '#18181b',
          height: 44,
        });
      }
    }
    return;
  }

  if (action === 'minimize') {
    mainWindow?.minimize();
    return;
  }

  if (action === 'toggleMaximize') {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return;
  }

  if (action === 'close') {
    mainWindow?.close();
    return;
  }

  if (action === 'quit') {
    app.quit();
  }
}

ipcMain.on('beats-desktop:action', (_event, payload) => {
  handleDesktopAction(payload);
});

app.on('second-instance', (_event, argv) => {
  enqueueOpenPaths(extractCliMediaPaths(argv));
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  enqueueOpenPaths([filePath]);
});

app.whenReady().then(async () => {
  enqueueOpenPaths(extractCliMediaPaths(process.argv.slice(1)));
  const started = await startLocalServer();
  localServer = started.server;
  serverUrl = `http://127.0.0.1:${started.port}`;
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    if (localServer) {
      localServer.close();
      localServer = null;
    }
    app.quit();
  }
});
