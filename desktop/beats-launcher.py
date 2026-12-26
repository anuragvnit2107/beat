#!/usr/bin/env python3
"""
beats — Independent Native Ubuntu 26.04 Music Player
Opens inside its own standalone native GTK/WebKit desktop window.
Supports real OS-level floating Mini Player & Dock Pill widget windows
(frameless, compact, transparent rounded corners, native OS drag) by
reparenting the active WebView with zero audio interruption.
"""

import datetime
import hashlib
import http.cookies
import http.server
import json
import mimetypes
import os
import re
import secrets
import shutil
import signal
import socket
import socketserver
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

# Work around WebKitGTK 6.0 Wayland/NVIDIA/VM DMA-BUF blank-screen & crash bugs.
# Must be set BEFORE importing gi / WebKit.
os.environ.setdefault("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
if os.environ.get("BEATS_SAFE_RENDER") == "1":
    os.environ.setdefault("WEBKIT_DISABLE_COMPOSITING_MODE", "1")
    os.environ.setdefault("LIBGL_ALWAYS_SOFTWARE", "1")

APP_SHARE_DIR = Path.home() / ".local" / "share" / "beats"
APP_DIST_DIR = Path(__file__).resolve().parent / "app"
WEBKIT_DATA_DIR = APP_SHARE_DIR / "webkit-data"
WEBKIT_CACHE_DIR = Path.home() / ".cache" / "beats"
AUDIO_CACHE_DIR = WEBKIT_CACHE_DIR / "audio-cache"
AUDIO_CACHE_MAX_BYTES = 1536 * 1024 * 1024  # 1.5 GB LRU cap
MAX_AUDIO_UPLOAD_BYTES = 350 * 1024 * 1024  # 350 MB single-track cap
APP_PROFILE_DIR = APP_SHARE_DIR / "app-profile"
STATE_FILE = APP_SHARE_DIR / ".instance.json"
LOG_FILE = APP_SHARE_DIR / "beats.log"
FOLDERS_FILE = APP_SHARE_DIR / "folders.json"
DEFAULT_PORT = 47621
APP_ID = "io.beats.MusicPlayer"

WINDOW_SPECS = {
    "normal": {"width": 1280, "height": 820, "decorated": True, "resizable": True, "widget": False},
    "mini": {"width": 520, "height": 214, "decorated": False, "resizable": False, "widget": True},
    "mini-compact": {"width": 440, "height": 170, "decorated": False, "resizable": False, "widget": True},
    "dock": {"width": 320, "height": 68, "decorated": False, "resizable": False, "widget": True},
}

SUPPORTED_AUDIO_EXTS = {
    ".mp3", ".mp2", ".flac", ".wav", ".ogg", ".oga", ".opus", ".spx", ".aac",
    ".m4a", ".m4b", ".m4r", ".mp4", ".aiff", ".aif", ".caf", ".ac3", ".dts",
    ".webm", ".weba", ".wma", ".mka", ".alac", ".ape", ".wv", ".amr", ".3gp",
}

SUPPORTED_LYRIC_EXTS = {".lrc"}
SUPPORTED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
SKIP_SCAN_DIRS = {".git", "node_modules", "__pycache__", ".cache"}

AUDIO_AND_LYRIC_EXTS = SUPPORTED_AUDIO_EXTS | SUPPORTED_LYRIC_EXTS | {".m3u", ".m3u8"}

EXTRA_MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".m4a": "audio/mp4",
    ".m4b": "audio/mp4",
    ".mp4": "audio/mp4",
    ".aac": "audio/aac",
    ".aiff": "audio/aiff",
    ".aif": "audio/aiff",
    ".webm": "audio/webm",
    ".weba": "audio/webm",
    ".wma": "audio/x-ms-wma",
    ".mka": "audio/x-matroska",
    ".alac": "audio/mp4",
    ".ape": "audio/x-ape",
    ".wv": "audio/x-wavpack",
    ".amr": "audio/amr",
    ".3gp": "audio/3gpp",
    ".lrc": "text/plain; charset=utf-8",
    ".m3u": "audio/x-mpegurl; charset=utf-8",
    ".m3u8": "application/vnd.apple.mpegurl; charset=utf-8",
}

RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")

APP_WINDOW_BINARIES = (
    "chromium",
    "chromium-browser",
    "google-chrome",
    "google-chrome-stable",
    "brave-browser",
    "microsoft-edge",
)


def log(message: str):
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{ts}] {message}\n"
    try:
        APP_SHARE_DIR.mkdir(parents=True, exist_ok=True)
        with LOG_FILE.open("a", encoding="utf-8") as fh:
            fh.write(line)
    except OSError:
        pass
    try:
        sys.stderr.write(line)
        sys.stderr.flush()
    except OSError:
        pass


def show_user_error(title: str, message: str):
    log(f"ERROR DIALOG: {title} — {message}")
    if shutil.which("zenity"):
        try:
            subprocess.Popen(
                ["zenity", "--error", f"--title={title}", f"--text={message}", "--width=460"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
        except OSError:
            pass
    if shutil.which("kdialog"):
        try:
            subprocess.Popen(
                ["kdialog", "--error", message, "--title", title],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
        except OSError:
            pass
    if shutil.which("notify-send"):
        try:
            subprocess.Popen(
                ["notify-send", "-u", "critical", title, message],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError:
            pass


def guess_mime(file_path: Path) -> str:
    ext = file_path.suffix.lower()
    if ext in EXTRA_MIME_TYPES:
        return EXTRA_MIME_TYPES[ext]
    guessed, _ = mimetypes.guess_type(str(file_path))
    return guessed or "application/octet-stream"


def sniff_audio_mime(file_path: Path) -> str:
    """Detect real audio container from magic bytes to fix mislabeled downloads (e.g. M4A saved as .mp3)."""
    try:
        with file_path.open("rb") as fh:
            head = fh.read(128)
    except OSError:
        return guess_mime(file_path)

    if len(head) >= 4:
        if head[:4] == b"fLaC":
            return "audio/flac"
        if head[:4] == b"OggS":
            return "audio/opus" if b"OpusHead" in head[:96] else "audio/ogg"
        if head[:4] == b"RIFF" and len(head) >= 12 and head[8:12] == b"WAVE":
            return "audio/wav"
        if head[:4] == b"FORM" and len(head) >= 12 and head[8:12] in (b"AIFF", b"AIFC"):
            return "audio/aiff"
        if len(head) >= 8 and head[4:8] == b"ftyp":
            return "audio/mp4"
        if head[:4] == b"\x1a\x45\xdf\xa3":
            return "audio/webm" if b"webm" in head[:64] else "audio/x-matroska"
        if head[:8] == b"\x30\x26\xb2\x75\x8e\x66\xcf\x11":
            return "audio/x-ms-wma"
        if head[:3] == b"ID3":
            return "audio/mpeg"
        if head[:4] == b"wvpk":
            return "audio/x-wavpack"
        if head[:4] == b"MAC ":
            return "audio/x-ape"
        if head[:6] == b"#!AMR\n":
            return "audio/amr"
        if head[0] == 0xFF and (head[1] & 0xE0) == 0xE0:
            layer = (head[1] >> 1) & 0x03
            return "audio/aac" if layer == 0 else "audio/mpeg"
    return guess_mime(file_path)


def prune_audio_cache():
    try:
        if not AUDIO_CACHE_DIR.is_dir():
            return
        entries = []
        total = 0
        for p in AUDIO_CACHE_DIR.iterdir():
            if not p.is_file():
                continue
            try:
                st = p.stat()
                total += st.st_size
                entries.append((st.st_atime, st.st_size, p))
            except OSError:
                continue
        if total <= AUDIO_CACHE_MAX_BYTES:
            return
        entries.sort(key=lambda item: item[0])
        for _atime, size, p in entries:
            if total <= AUDIO_CACHE_MAX_BYTES * 0.75:
                break
            try:
                p.unlink(missing_ok=True)
                total -= size
            except OSError:
                continue
    except OSError:
        pass


def detect_audio_tools():
    has_gst = False
    try:
        import gi
        gi.require_version("Gst", "1.0")
        from gi.repository import Gst
        Gst.init(None)
        has_gst = Gst.ElementFactory.find("playbin") is not None
    except Exception:
        has_gst = False

    ffmpeg_bin = shutil.which("ffmpeg")
    gst_launch_bin = shutil.which("gst-launch-1.0")
    mpv_bin = shutil.which("mpv")

    native_backend = None
    # Prefer mpv when installed because it runs the exact real-time FFmpeg lavfi
    # DeepField 3D M/S Surround + Haas crossfeed + limiter graph with zero gaps.
    if mpv_bin:
        native_backend = "mpv"
    elif has_gst:
        native_backend = "gstreamer"

    return {
        "has_gst": has_gst,
        "ffmpeg": ffmpeg_bin,
        "gst_launch": gst_launch_bin,
        "mpv": mpv_bin,
        "native_backend": native_backend,
        "can_transcode_wav": bool(ffmpeg_bin or gst_launch_bin),
    }


DEFAULT_DSP_SETTINGS = {
    "preset": "deepfield",
    "deepFieldEnabled": True,
    "sideGainDb": 3.2,
    "monoBassCutoffHz": 110.0,
    "subBassGainDb": 3.0,
    "mudCutDb": -2.0,
    "pinnaPresenceDb": 2.0,
    "airGainDb": 3.0,
    "crossfeedDelayMs": 0.4,
    "headShadowHz": 5000.0,
    "crossfeedMix": 0.16,
    "earlyReflectionWet": 0.11,
    "earlyReflectionDecayMs": 32.0,
    "eqBands": [0.0, 0.0, 0.0, 0.0, 0.0],
}


def _clamp_num(val, lo: float, hi: float, fallback: float) -> float:
    try:
        n = float(val)
        if not (n == n):  # NaN guard
            return fallback
        return max(lo, min(hi, n))
    except (TypeError, ValueError):
        return fallback


def sanitize_dsp_settings(raw) -> dict:
    if not isinstance(raw, dict):
        return {**DEFAULT_DSP_SETTINGS, "eqBands": list(DEFAULT_DSP_SETTINGS["eqBands"])}
    raw_eq = raw.get("eqBands")
    if isinstance(raw_eq, list) and len(raw_eq) == 5:
        eq = [_clamp_num(raw_eq[i], -12.0, 12.0, 0.0) for i in range(5)]
    else:
        eq = list(DEFAULT_DSP_SETTINGS["eqBands"])
    return {
        "preset": str(raw.get("preset", DEFAULT_DSP_SETTINGS["preset"])),
        "deepFieldEnabled": bool(raw.get("deepFieldEnabled", DEFAULT_DSP_SETTINGS["deepFieldEnabled"])),
        "sideGainDb": _clamp_num(raw.get("sideGainDb"), 0.0, 5.5, DEFAULT_DSP_SETTINGS["sideGainDb"]),
        "monoBassCutoffHz": _clamp_num(raw.get("monoBassCutoffHz"), 80.0, 140.0, DEFAULT_DSP_SETTINGS["monoBassCutoffHz"]),
        "subBassGainDb": _clamp_num(raw.get("subBassGainDb"), 0.0, 4.5, DEFAULT_DSP_SETTINGS["subBassGainDb"]),
        "mudCutDb": _clamp_num(raw.get("mudCutDb"), -6.0, 0.0, DEFAULT_DSP_SETTINGS["mudCutDb"]),
        "pinnaPresenceDb": _clamp_num(raw.get("pinnaPresenceDb"), 0.0, 4.0, DEFAULT_DSP_SETTINGS["pinnaPresenceDb"]),
        "airGainDb": _clamp_num(raw.get("airGainDb"), 0.0, 5.0, DEFAULT_DSP_SETTINGS["airGainDb"]),
        "crossfeedDelayMs": _clamp_num(raw.get("crossfeedDelayMs"), 0.15, 0.8, DEFAULT_DSP_SETTINGS["crossfeedDelayMs"]),
        "headShadowHz": _clamp_num(raw.get("headShadowHz"), 3000.0, 7500.0, DEFAULT_DSP_SETTINGS["headShadowHz"]),
        "crossfeedMix": _clamp_num(raw.get("crossfeedMix"), 0.0, 0.35, DEFAULT_DSP_SETTINGS["crossfeedMix"]),
        "earlyReflectionWet": _clamp_num(raw.get("earlyReflectionWet"), 0.0, 0.2, DEFAULT_DSP_SETTINGS["earlyReflectionWet"]),
        "earlyReflectionDecayMs": _clamp_num(raw.get("earlyReflectionDecayMs"), 15.0, 45.0, DEFAULT_DSP_SETTINGS["earlyReflectionDecayMs"]),
        "eqBands": eq,
    }


def build_deepfield_lavfi(raw_dsp: dict) -> str:
    """Build exact FFmpeg lavfi graph mirroring src/audio/deepFieldDsp.ts."""
    d = sanitize_dsp_settings(raw_dsp)
    enabled = d["deepFieldEnabled"]
    eq = d["eqBands"]
    has_eq = any(abs(g) > 0.05 for g in eq)

    if not enabled and not has_eq:
        return ""

    chains = []
    if enabled:
        sub_g = d["subBassGainDb"]
        side_g = d["sideGainDb"]
        hp_f = d["monoBassCutoffHz"]
        pinna_g = d["pinnaPresenceDb"]
        mud_g = d["mudCutDb"]
        air_g = d["airGainDb"]
        xf_mix = d["crossfeedMix"]
        xf_samples = max(4, int(round((d["crossfeedDelayMs"] / 1000.0) * 44100.0)))
        hs_hz = d["headShadowHz"]
        er_wet = d["earlyReflectionWet"]
        er_dec = d["earlyReflectionDecayMs"]

        # Force stereo float before M/S split
        chains.append("aformat=channel_layouts=stereo:sample_fmts=fltp,asplit=2[inM][inS]")
        chains.append(
            f"[inM]pan=mono|c0=0.5*c0+0.5*c1,"
            f"lowshelf=f=60:t=q:w=0.7:g={sub_g:.2f},"
            f"equalizer=f=2000:t=q:w=1.5:g=1.50[mid]"
        )
        chains.append(
            f"[inS]pan=mono|c0=0.5*c0-0.5*c1,"
            f"highpass=f={hp_f:.1f},"
            f"equalizer=f=3400:t=q:w=1.2:g={pinna_g:.2f},"
            f"volume={side_g:.2f}dB[side]"
        )
        post = ["[mid][side]amerge=inputs=2,pan=stereo|c0=c0+c1|c1=c0-c1"]
        if xf_mix > 0.005:
            post[0] += ",asplit=2[dry][xf]"
            chains.append(post[0])
            chains.append(
                f"[xf]pan=stereo|c0=c1|c1=c0,lowpass=f={hs_hz:.1f},"
                f"adelay={xf_samples}S|{xf_samples}S,volume={xf_mix:.3f}[xfout]"
            )
            tail = [f"[dry][xfout]amix=inputs=2:weights=1 1:normalize=0"]
        else:
            tail = post

        tail.append(f"equalizer=f=300:t=q:w=1.4:g={mud_g:.2f}")
        tail.append(f"highshelf=f=11000:t=q:w=0.7:g={air_g:.2f}")
    else:
        tail = ["aformat=channel_layouts=stereo:sample_fmts=fltp"]

    # 5-band graphic EQ
    if abs(eq[0]) > 0.05:
        tail.append(f"lowshelf=f=60:t=q:w=0.7:g={eq[0]:.2f}")
    if abs(eq[1]) > 0.05:
        tail.append(f"equalizer=f=250:t=q:w=1.2:g={eq[1]:.2f}")
    if abs(eq[2]) > 0.05:
        tail.append(f"equalizer=f=1000:t=q:w=1.2:g={eq[2]:.2f}")
    if abs(eq[3]) > 0.05:
        tail.append(f"equalizer=f=4000:t=q:w=1.2:g={eq[3]:.2f}")
    if abs(eq[4]) > 0.05:
        tail.append(f"highshelf=f=12000:t=q:w=0.7:g={eq[4]:.2f}")

    # Early reflections (12 ms pre-delay + dense short theater taps)
    if enabled and er_wet > 0.005:
        t1 = 12
        t2 = int(round(12 + er_dec * 0.35))
        t3 = int(round(12 + er_dec * 0.72))
        g1 = min(0.35, er_wet * 0.55)
        g2 = min(0.28, er_wet * 0.38)
        g3 = min(0.22, er_wet * 0.24)
        tail.append(f"aecho=0.88:0.65:{t1}|{t2}|{t3}:{g1:.3f}|{g2:.3f}|{g3:.3f}")

    # Safety brickwall limiter at -1.0 dBFS
    tail.append("alimiter=limit=0.891:attack=1:release=60:level=disabled")

    if chains:
        return ";".join(chains + [",".join(tail)])
    return ",".join(tail)


def transcode_to_wav(src_path: Path, cache_key: str, tools: dict) -> Path:
    """Transcode any local audio file to cached 16-bit 44.1kHz PCM WAV for universal WebKitGTK playback."""
    AUDIO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    safe_key = re.sub(r"[^a-zA-Z0-9_-]", "", cache_key)[:64] or uuid.uuid4().hex
    out_wav = AUDIO_CACHE_DIR / f"{safe_key}.wav"
    if out_wav.is_file() and out_wav.stat().st_size > 44:
        try:
            os.utime(out_wav, None)
        except OSError:
            pass
        return out_wav

    tmp_wav = AUDIO_CACHE_DIR / f"{safe_key}.{uuid.uuid4().hex[:8]}.tmp.wav"
    try:
        if tools.get("ffmpeg"):
            cmd = [
                tools["ffmpeg"], "-nostdin", "-y", "-loglevel", "error",
                "-i", str(src_path), "-vn", "-ac", "2", "-ar", "44100",
                "-acodec", "pcm_s16le", "-f", "wav", str(tmp_wav),
            ]
            proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=60)
            if proc.returncode == 0 and tmp_wav.is_file() and tmp_wav.stat().st_size > 44:
                tmp_wav.replace(out_wav)
                prune_audio_cache()
                return out_wav
            err = proc.stderr.decode("utf-8", errors="ignore").strip()
            log(f"ffmpeg WAV transcode failed for {src_path.name}: {err}")
        if tools.get("gst_launch"):
            cmd = [
                tools["gst_launch"], "-q",
                "filesrc", f"location={src_path}",
                "!", "decodebin",
                "!", "audioconvert",
                "!", "audioresample",
                "!", "wavenc",
                "!", "filesink", f"location={tmp_wav}",
            ]
            proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=60)
            if proc.returncode == 0 and tmp_wav.is_file() and tmp_wav.stat().st_size > 44:
                tmp_wav.replace(out_wav)
                prune_audio_cache()
                return out_wav
            err = proc.stderr.decode("utf-8", errors="ignore").strip()
            log(f"gst-launch WAV transcode failed for {src_path.name}: {err}")
    except subprocess.TimeoutExpired:
        log(f"WAV transcode timed out for {src_path.name}")
    finally:
        try:
            tmp_wav.unlink(missing_ok=True)
        except OSError:
            pass
    raise RuntimeError("No audio decoder could convert this file (install gstreamer1.0-libav and ffmpeg on Ubuntu).")


class NativeAudioPlayer:
    """Plays offline audio directly through GStreamer playbin (or mpv IPC), bypassing WebKitGTK media bugs."""

    def __init__(self, tools: dict):
        self.tools = tools
        self.backend = tools.get("native_backend")
        self.lock = threading.Lock()
        self.active_id = None
        self.playing = False
        self.ended = False
        self.error = None
        self.duration = 0.0
        self.position = 0.0
        self.volume = 0.78
        self.muted = False
        self.rate = 1.0
        self.dsp = sanitize_dsp_settings(DEFAULT_DSP_SETTINGS)
        self._gst = None
        self._playbin = None
        self._gst_eq = None
        self._gst_stereo = None
        self._gst_echo = None
        self._bus_thread = None
        self._bus_stop = False
        self._mpv_proc = None
        self._mpv_sock = None

        if self.backend == "gstreamer":
            try:
                import gi
                gi.require_version("Gst", "1.0")
                from gi.repository import Gst
                Gst.init(None)
                self._gst = Gst
                self._playbin = Gst.ElementFactory.make("playbin", "beats-playbin")
                if self._playbin is None:
                    self.backend = "mpv" if tools.get("mpv") else None
                else:
                    self._attach_gst_dsp_filter()
                    self._bus_thread = threading.Thread(target=self._gst_bus_loop, daemon=True)
                    self._bus_thread.start()
            except Exception as exc:
                log(f"Native GStreamer init failed: {exc}")
                self.backend = "mpv" if tools.get("mpv") else None

    def _attach_gst_dsp_filter(self):
        """Attach a live GStreamer audio-filter bin (10-band EQ + stereo widener + early reflections)."""
        Gst = self._gst
        if not Gst or not self._playbin:
            return
        try:
            dsp_bin = Gst.Bin.new("beats-dsp-bin")
            conv_in = Gst.ElementFactory.make("audioconvert", "beats-conv-in")
            conv_out = Gst.ElementFactory.make("audioconvert", "beats-conv-out")
            resample_out = Gst.ElementFactory.make("audioresample", "beats-resample-out")
            if not (conv_in and conv_out and resample_out):
                return

            chain = [conv_in]

            eq = Gst.ElementFactory.make("equalizer-nbands", "beats-eq")
            if eq is not None:
                eq.set_property("num-bands", 10)
                band_specs = [
                    (60.0, 50.0),
                    (110.0, 60.0),
                    (250.0, 120.0),
                    (300.0, 160.0),
                    (1000.0, 550.0),
                    (2000.0, 900.0),
                    (3400.0, 1600.0),
                    (4000.0, 1900.0),
                    (11000.0, 4800.0),
                    (12000.0, 5600.0),
                ]
                for idx, (freq, bw) in enumerate(band_specs):
                    band = eq.get_child_by_index(idx)
                    if band is not None:
                        band.set_property("freq", freq)
                        band.set_property("bandwidth", bw)
                        band.set_property("gain", 0.0)
                self._gst_eq = eq
                chain.append(eq)

            stereo = Gst.ElementFactory.make("stereo", "beats-stereo")
            if stereo is not None:
                self._gst_stereo = stereo
                chain.append(stereo)

            echo = Gst.ElementFactory.make("audioecho", "beats-echo")
            if echo is not None:
                try:
                    echo.set_property("max-delay", 100_000_000)
                    echo.set_property("delay", 44_000_000)
                    echo.set_property("feedback", 0.12)
                    echo.set_property("intensity", 0.0)
                    self._gst_echo = echo
                    chain.append(echo)
                except Exception:
                    self._gst_echo = None

            chain.extend([conv_out, resample_out])
            for el in chain:
                dsp_bin.add(el)
            for prev_el, next_el in zip(chain, chain[1:]):
                if not prev_el.link(next_el):
                    log(f"GStreamer DSP link failed: {prev_el.get_name()} -> {next_el.get_name()}")
                    return

            sink_pad = conv_in.get_static_pad("sink")
            src_pad = resample_out.get_static_pad("src")
            if not (sink_pad and src_pad):
                return
            dsp_bin.add_pad(Gst.GhostPad.new("sink", sink_pad))
            dsp_bin.add_pad(Gst.GhostPad.new("src", src_pad))
            self._playbin.set_property("audio-filter", dsp_bin)
            self._apply_gst_dsp_locked(self.dsp)
        except Exception as exc:
            log(f"GStreamer DSP bin setup skipped: {exc}")

    def _apply_gst_dsp_locked(self, d: dict):
        enabled = d["deepFieldEnabled"]
        eq_user = d["eqBands"]
        if self._gst_eq is not None:
            # Blend DeepField tonal curve with user 5-band graphic EQ across the 10 bands
            gains = [
                (d["subBassGainDb"] if enabled else 0.0) + eq_user[0],
                (d["subBassGainDb"] * 0.45 if enabled else 0.0),
                eq_user[1],
                (d["mudCutDb"] if enabled else 0.0),
                eq_user[2],
                (1.5 if enabled else 0.0),
                (d["pinnaPresenceDb"] if enabled else 0.0),
                eq_user[3],
                (d["airGainDb"] if enabled else 0.0),
                eq_user[4],
            ]
            for idx, gain in enumerate(gains):
                try:
                    band = self._gst_eq.get_child_by_index(idx)
                    if band is not None:
                        band.set_property("gain", max(-12.0, min(12.0, float(gain))))
                except Exception:
                    pass
        if self._gst_stereo is not None:
            try:
                widening = 0.0 if not enabled else max(0.0, min(0.85, (d["sideGainDb"] / 5.5) * 0.65))
                self._gst_stereo.set_property("stereo", widening)
            except Exception:
                pass
        if self._gst_echo is not None:
            try:
                delay_ns = int(max(15_000_000, min(80_000_000, (12.0 + d["earlyReflectionDecayMs"]) * 1_000_000)))
                intensity = 0.0 if not enabled else max(0.0, min(0.24, float(d["earlyReflectionWet"])))
                self._gst_echo.set_property("delay", delay_ns)
                self._gst_echo.set_property("intensity", intensity)
            except Exception:
                pass

    def _mpv_af_value(self, d: dict) -> str:
        graph = build_deepfield_lavfi(d)
        return f"lavfi=[{graph}]" if graph else ""

    def set_dsp(self, raw_dsp):
        d = sanitize_dsp_settings(raw_dsp)
        with self.lock:
            self.dsp = d
        if self.backend == "gstreamer":
            self._apply_gst_dsp_locked(d)
        elif self.backend == "mpv" and self._mpv_proc is not None:
            af_val = self._mpv_af_value(d)
            self._mpv_cmd(["set_property", "af", af_val])

    def _gst_bus_loop(self):
        Gst = self._gst
        bus = self._playbin.get_bus()
        while not self._bus_stop:
            msg = bus.timed_pop_filtered(
                150 * Gst.MSECOND,
                Gst.MessageType.ERROR | Gst.MessageType.EOS | Gst.MessageType.STATE_CHANGED,
            )
            if msg is None:
                continue
            if msg.type == Gst.MessageType.EOS:
                with self.lock:
                    self.playing = False
                    self.ended = True
            elif msg.type == Gst.MessageType.ERROR:
                err, dbg = msg.parse_error()
                detail = f"{err.message}" if err else "GStreamer playback error"
                if dbg and ("missing" in dbg.lower() or "plugin" in dbg.lower() or "codec" in dbg.lower()):
                    detail = f"{detail} (install gstreamer1.0-libav, gstreamer1.0-plugins-good, gstreamer1.0-plugins-ugly, gstreamer1.0-plugins-bad)"
                log(f"Native GStreamer error: {err} | debug={dbg}")
                with self.lock:
                    self.playing = False
                    self.error = detail
            elif msg.type == Gst.MessageType.STATE_CHANGED and msg.src == self._playbin:
                _old, new, _pending = msg.parse_state_changed()
                with self.lock:
                    if new == Gst.State.PLAYING:
                        self.playing = True
                    elif new in (Gst.State.PAUSED, Gst.State.READY, Gst.State.NULL):
                        self.playing = False

    def _mpv_cmd(self, command):
        sock_path = self._mpv_sock
        if not sock_path or not os.path.exists(sock_path):
            return None
        try:
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
                s.settimeout(0.6)
                s.connect(sock_path)
                s.sendall((json.dumps({"command": command}) + "\n").encode("utf-8"))
                data = s.recv(4096).decode("utf-8", errors="ignore").strip()
                first_line = data.split("\n")[0] if data else ""
                return json.loads(first_line) if first_line else None
        except Exception:
            return None

    def _stop_mpv(self):
        proc = self._mpv_proc
        self._mpv_proc = None
        if proc is not None:
            try:
                proc.terminate()
                proc.wait(timeout=1.5)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        if self._mpv_sock:
            try:
                Path(self._mpv_sock).unlink(missing_ok=True)
            except OSError:
                pass
            self._mpv_sock = None

    def load(self, media_id: str, file_path: Path, start_sec=0.0, volume=0.78, muted=False, rate=1.0, auto_play=True, dsp=None):
        if not self.backend:
            raise RuntimeError("No native desktop audio backend available.")
        with self.lock:
            self.active_id = media_id
            self.ended = False
            self.error = None
            self.duration = 0.0
            self.position = max(0.0, float(start_sec or 0.0))
            self.volume = max(0.0, min(1.0, float(volume)))
            self.muted = bool(muted)
            self.rate = max(0.5, min(2.0, float(rate or 1.0)))
            if dsp is not None:
                self.dsp = sanitize_dsp_settings(dsp)
            current_dsp = dict(self.dsp)

        if self.backend == "gstreamer":
            Gst = self._gst
            self._playbin.set_state(Gst.State.NULL)
            self._apply_gst_dsp_locked(current_dsp)
            self._playbin.set_property("uri", file_path.resolve().as_uri())
            self._playbin.set_property("volume", 0.0 if self.muted else self.volume)
            try:
                self._playbin.set_property("mute", self.muted)
            except Exception:
                pass
            target = Gst.State.PLAYING if auto_play else Gst.State.PAUSED
            self._playbin.set_state(target)
            if self.position > 0.1 or abs(self.rate - 1.0) > 0.01:
                # Wait briefly for async preroll before seeking / setting playback rate
                def apply_seek_rate():
                    time.sleep(0.18)
                    with self.lock:
                        if self.active_id != media_id:
                            return
                        pos = self.position
                        rt = self.rate
                    self._gst_seek_rate(pos, rt)
                threading.Thread(target=apply_seek_rate, daemon=True).start()
            with self.lock:
                self.playing = bool(auto_play)
            return

        if self.backend == "mpv":
            self._stop_mpv()
            APP_SHARE_DIR.mkdir(parents=True, exist_ok=True)
            sock_path = str(APP_SHARE_DIR / f"mpv-{os.getpid()}.sock")
            self._mpv_sock = sock_path
            cmd = [
                self.tools["mpv"],
                "--no-video",
                "--no-terminal",
                "--idle=yes",
                "--keep-open=no",
                f"--input-ipc-server={sock_path}",
                f"--volume={0 if self.muted else int(round(self.volume * 100))}",
                f"--speed={self.rate}",
                f"--start={self.position:.2f}",
            ]
            af_val = self._mpv_af_value(current_dsp)
            if af_val:
                cmd.append(f"--af={af_val}")
            if not auto_play:
                cmd.append("--pause=yes")
            cmd.append(str(file_path.resolve()))
            self._mpv_proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            with self.lock:
                self.playing = bool(auto_play)

    def _gst_seek_rate(self, seconds: float, rate: float):
        if not self._playbin or not self._gst:
            return
        Gst = self._gst
        pos_ns = int(max(0.0, seconds) * Gst.SECOND)
        try:
            self._playbin.seek(
                rate,
                Gst.Format.TIME,
                Gst.SeekFlags.FLUSH | Gst.SeekFlags.KEY_UNIT,
                Gst.SeekType.SET,
                pos_ns,
                Gst.SeekType.NONE,
                -1,
            )
        except Exception:
            pass

    def play(self):
        if self.backend == "gstreamer" and self._playbin:
            self._playbin.set_state(self._gst.State.PLAYING)
            with self.lock:
                self.playing = True
                self.ended = False
        elif self.backend == "mpv":
            self._mpv_cmd(["set_property", "pause", False])
            with self.lock:
                self.playing = True

    def pause(self):
        if self.backend == "gstreamer" and self._playbin:
            self._playbin.set_state(self._gst.State.PAUSED)
            with self.lock:
                self.playing = False
        elif self.backend == "mpv":
            self._mpv_cmd(["set_property", "pause", True])
            with self.lock:
                self.playing = False

    def stop(self):
        if self.backend == "gstreamer" and self._playbin:
            self._playbin.set_state(self._gst.State.NULL)
        elif self.backend == "mpv":
            self._stop_mpv()
        with self.lock:
            self.active_id = None
            self.playing = False
            self.ended = False
            self.error = None
            self.position = 0.0
            self.duration = 0.0

    def seek(self, seconds: float):
        pos = max(0.0, float(seconds))
        with self.lock:
            self.position = pos
            rate = self.rate
        if self.backend == "gstreamer" and self._playbin:
            self._gst_seek_rate(pos, rate)
        elif self.backend == "mpv":
            self._mpv_cmd(["set_property", "time-pos", pos])

    def set_volume(self, volume: float, muted: bool):
        vol = max(0.0, min(1.0, float(volume)))
        mut = bool(muted)
        with self.lock:
            self.volume = vol
            self.muted = mut
        if self.backend == "gstreamer" and self._playbin:
            self._playbin.set_property("volume", 0.0 if mut else vol)
            try:
                self._playbin.set_property("mute", mut)
            except Exception:
                pass
        elif self.backend == "mpv":
            self._mpv_cmd(["set_property", "mute", mut])
            self._mpv_cmd(["set_property", "volume", int(round(vol * 100))])

    def set_rate(self, rate: float):
        rt = max(0.5, min(2.0, float(rate)))
        with self.lock:
            self.rate = rt
            pos = self.position
        if self.backend == "gstreamer" and self._playbin:
            ok, cur_ns = self._playbin.query_position(self._gst.Format.TIME)
            if ok and cur_ns >= 0:
                pos = cur_ns / float(self._gst.SECOND)
            self._gst_seek_rate(pos, rt)
        elif self.backend == "mpv":
            self._mpv_cmd(["set_property", "speed", rt])

    def status(self):
        if self.backend == "gstreamer" and self._playbin:
            Gst = self._gst
            ok_p, pos_ns = self._playbin.query_position(Gst.Format.TIME)
            ok_d, dur_ns = self._playbin.query_duration(Gst.Format.TIME)
            with self.lock:
                if ok_p and pos_ns >= 0:
                    self.position = pos_ns / float(Gst.SECOND)
                if ok_d and dur_ns > 0:
                    self.duration = dur_ns / float(Gst.SECOND)
                return {
                    "activeId": self.active_id,
                    "playing": self.playing,
                    "position": round(self.position, 3),
                    "duration": round(self.duration, 3),
                    "ended": self.ended,
                    "error": self.error,
                    "backend": self.backend,
                }
        if self.backend == "mpv" and self._mpv_proc is not None:
            if self._mpv_proc.poll() is not None:
                with self.lock:
                    was_playing = self.playing
                    self.playing = False
                    if was_playing and not self.error:
                        self.ended = True
            else:
                tp = self._mpv_cmd(["get_property", "time-pos"])
                dur = self._mpv_cmd(["get_property", "duration"])
                paused = self._mpv_cmd(["get_property", "pause"])
                idle = self._mpv_cmd(["get_property", "idle-active"])
                eof = self._mpv_cmd(["get_property", "eof-reached"])
                with self.lock:
                    if isinstance(tp, dict) and isinstance(tp.get("data"), (int, float)):
                        self.position = float(tp["data"])
                    if isinstance(dur, dict) and isinstance(dur.get("data"), (int, float)):
                        self.duration = float(dur["data"])
                    if isinstance(paused, dict) and isinstance(paused.get("data"), bool):
                        self.playing = not paused["data"]
                    is_eof = (
                        (isinstance(eof, dict) and eof.get("data") is True)
                        or (isinstance(idle, dict) and idle.get("data") is True and self.duration > 0.0 and self.position > 0.2)
                    )
                    if is_eof:
                        self.playing = False
                        self.ended = True
        with self.lock:
            return {
                "activeId": self.active_id,
                "playing": self.playing,
                "position": round(self.position, 3),
                "duration": round(self.duration, 3),
                "ended": self.ended,
                "error": self.error,
                "backend": self.backend,
            }

    def close(self):
        self._bus_stop = True
        self.stop()


def parse_range_header(range_header: str, file_size: int):
    if not range_header or file_size <= 0:
        return None
    m = RANGE_RE.match(range_header.strip())
    if not m:
        return None
    start_s, end_s = m.group(1), m.group(2)
    if start_s == "" and end_s == "":
        return None
    if start_s == "":
        suffix_len = int(end_s)
        if suffix_len <= 0:
            return "invalid"
        start = max(0, file_size - suffix_len)
        end = file_size - 1
    else:
        start = int(start_s)
        end = int(end_s) if end_s != "" else file_size - 1
        if start >= file_size or start > end:
            return "invalid"
        end = min(end, file_size - 1)
    return (start, end)


def parse_cli_args(argv):
    mini_mode = False
    check_mode = False
    safe_render = False
    files = []
    for arg in argv:
        if arg in ("--mini", "-m"):
            mini_mode = True
            continue
        if arg == "--check":
            check_mode = True
            continue
        if arg == "--software":
            safe_render = True
            continue
        if arg.startswith("-"):
            continue
        raw = arg
        if arg.startswith("file://"):
            parsed = urllib.parse.urlparse(arg)
            raw = urllib.parse.unquote(parsed.path)
        p = Path(raw).expanduser().resolve()
        try:
            if p.is_file() and p.suffix.lower() in AUDIO_AND_LYRIC_EXTS:
                files.append(str(p))
        except OSError:
            continue
    return mini_mode, check_mode, safe_render, files


def parse_bridge_message(raw_value):
    try:
        if hasattr(raw_value, "get_js_value"):
            raw_value = raw_value.get_js_value()
        if hasattr(raw_value, "to_string"):
            text = raw_value.to_string()
        else:
            text = str(raw_value)
        payload = json.loads(text)
        return payload if isinstance(payload, dict) else None
    except Exception:
        return None


def read_instance_state():
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def check_health(port: int, timeout: float = 1.0) -> bool:
    url = f"http://127.0.0.1:{port}/api/desktop/health"
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read().decode("utf-8"))
            return data.get("app") == "beats"
    except (urllib.error.URLError, OSError, json.JSONDecodeError, ValueError):
        return False


def wait_for_server(port: int, attempts: int = 30) -> bool:
    import time
    for _ in range(attempts):
        if check_health(port, timeout=0.3):
            return True
        time.sleep(0.05)
    return False


def enqueue_to_existing(port: int, token: str, files) -> bool:
    url = f"http://127.0.0.1:{port}/api/desktop/enqueue"
    body = json.dumps({"files": files}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Beats-Token": token,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            return resp.status == 200
    except (urllib.error.URLError, OSError):
        return False


def copy_range(fh, wfile, start: int, length: int, chunk_size: int = 64 * 1024):
    fh.seek(start)
    remaining = length
    while remaining > 0:
        data = fh.read(min(chunk_size, remaining))
        if not data:
            break
        wfile.write(data)
        remaining -= len(data)


def load_saved_folders_store():
    try:
        data = json.loads(FOLDERS_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except (OSError, json.JSONDecodeError):
        pass
    return {"music": [], "lyrics": None}


def save_saved_folders_store(store: dict):
    try:
        APP_SHARE_DIR.mkdir(parents=True, exist_ok=True)
        FOLDERS_FILE.write_text(json.dumps(store, indent=2), encoding="utf-8")
    except OSError as exc:
        log(f"Failed saving folders.json: {exc}")


def make_folder_id(resolved_path: Path) -> str:
    return "fld_" + hashlib.sha256(str(resolved_path).encode("utf-8")).hexdigest()[:16]


def pick_folder_native(title: str = "Select Music Folder", gtk_picker_cb=None, initial_dir: str = None):
    """Opens a native OS directory chooser that works reliably on Linux Wayland/X11, Windows, and macOS."""
    start_dir = ""
    if isinstance(initial_dir, str) and initial_dir.strip():
        cand = Path(initial_dir.strip()).expanduser()
        if cand.is_dir():
            start_dir = str(cand.resolve())
    if not start_dir:
        music_dir = Path.home() / "Music"
        start_dir = str(music_dir) if music_dir.is_dir() else str(Path.home())

    zenity_bin = shutil.which("zenity")
    if zenity_bin:
        try:
            proc = subprocess.run(
                [
                    zenity_bin,
                    "--file-selection",
                    "--directory",
                    f"--title={title}",
                    f"--filename={start_dir}/",
                ],
                capture_output=True,
                text=True,
                timeout=300,
            )
            if proc.returncode == 0:
                chosen = proc.stdout.strip().splitlines()[0].strip() if proc.stdout.strip() else ""
                if chosen and Path(chosen).is_dir():
                    return str(Path(chosen).resolve())
                return None
            if proc.returncode == 1:
                return None
            log(f"zenity exited with code {proc.returncode}: {proc.stderr.strip()}")
        except Exception as exc:
            log(f"zenity folder picker failed: {exc}")

    kdialog_bin = shutil.which("kdialog")
    if kdialog_bin:
        try:
            proc = subprocess.run(
                [kdialog_bin, "--getexistingdirectory", start_dir, "--title", title],
                capture_output=True,
                text=True,
                timeout=300,
            )
            if proc.returncode == 0:
                chosen = proc.stdout.strip()
                if chosen and Path(chosen).is_dir():
                    return str(Path(chosen).resolve())
                return None
            if proc.returncode == 1:
                return None
        except Exception as exc:
            log(f"kdialog folder picker failed: {exc}")

    if callable(gtk_picker_cb):
        return gtk_picker_cb(title)

    try:
        import tkinter as tk
        from tkinter import filedialog
        root_win = tk.Tk()
        root_win.withdraw()
        try:
            root_win.attributes("-topmost", True)
        except Exception:
            pass
        chosen = filedialog.askdirectory(title=title, initialdir=start_dir, mustexist=False)
        root_win.destroy()
        if chosen:
            return str(Path(chosen).expanduser().resolve())
        return None
    except Exception as exc:
        log(f"tkinter folder picker failed: {exc}")

    raise RuntimeError("No native folder picker is available. Enter a folder path directly or install zenity.")


def sanitize_lyric_filename(raw_name: str) -> str:
    base = Path(raw_name).name
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", base).strip().rstrip(".")
    if not cleaned:
        cleaned = "Untitled.lrc"
    if not cleaned.lower().endswith((".lrc", ".txt")):
        cleaned = f"{cleaned}.lrc"
    return cleaned


def make_handler(
    dist_dir: Path,
    token: str,
    session_token: str,
    initial_files,
    audio_tools: dict,
    native_player: NativeAudioPlayer,
    gtk_picker_holder: dict,
):
    allowed_files = {}
    allowed_roots = set()
    pending_queue = []
    lock = threading.Lock()
    dist_resolved = dist_dir.resolve()

    # Restore previously authorized music/lyrics folder roots on boot
    _init_store = load_saved_folders_store()
    for _f in _init_store.get("music", []):
        if isinstance(_f, dict) and isinstance(_f.get("path"), str):
            try:
                allowed_roots.add(str(Path(_f["path"]).resolve()))
            except OSError:
                pass
    _lf = _init_store.get("lyrics")
    if isinstance(_lf, dict) and isinstance(_lf.get("path"), str):
        try:
            allowed_roots.add(str(Path(_lf["path"]).resolve()))
        except OSError:
            pass

    def register_media_file(p: Path):
        resolved = p.resolve()
        stat = resolved.stat()
        file_id = hashlib.sha256(str(resolved).encode("utf-8")).hexdigest()[:24]
        mime = sniff_audio_mime(resolved)
        allowed_files[file_id] = (resolved, mime)
        return file_id, mime, stat

    def scan_folder_recursive(root_path: Path, include_txt: bool = False):
        root = root_path.resolve()
        if not root.is_dir():
            raise FileNotFoundError(f"Folder not found: {root}")

        discovered = []
        visited_dirs = set()
        lyric_exts = SUPPORTED_LYRIC_EXTS | ({".txt"} if include_txt else set())

        def on_walk_err(_exc):
            return None

        for dirpath, dirnames, filenames in os.walk(str(root), followlinks=True, onerror=on_walk_err):
            try:
                st = os.stat(dirpath)
                key = (st.st_dev, st.st_ino)
                if key in visited_dirs:
                    dirnames[:] = []
                    continue
                visited_dirs.add(key)
            except OSError:
                dirnames[:] = []
                continue

            # Skip dev/VCS junk folders while allowing all user nested music subfolders
            dirnames[:] = sorted(
                d for d in dirnames
                if d not in SKIP_SCAN_DIRS and not d.startswith(".Trash")
            )

            for fname in sorted(filenames):
                ext = Path(fname).suffix.lower()
                if ext in SUPPORTED_AUDIO_EXTS:
                    kind = "audio"
                elif ext in lyric_exts:
                    kind = "lrc"
                elif ext in SUPPORTED_IMAGE_EXTS:
                    kind = "image"
                else:
                    continue

                full_path = Path(dirpath) / fname
                try:
                    if not full_path.is_file():
                        continue
                    with lock:
                        file_id, mime, stat = register_media_file(full_path)
                    rel_from_root = full_path.resolve().relative_to(root).as_posix()
                    rel_display = f"{root.name}/{rel_from_root}" if rel_from_root else fname
                    discovered.append(
                        {
                            "id": file_id,
                            "name": fname,
                            "relativePath": rel_display,
                            "size": stat.st_size,
                            "lastModified": int(stat.st_mtime * 1000),
                            "mimeType": mime if kind == "audio" else guess_mime(full_path),
                            "kind": kind,
                        }
                    )
                except OSError:
                    continue

        return {
            "folder": {
                "id": make_folder_id(root),
                "name": root.name or str(root),
                "path": str(root),
            },
            "files": discovered,
        }

    def enqueue_paths(paths):
        added = []
        with lock:
            for item in paths:
                try:
                    p = Path(item).resolve()
                    if not p.is_file() or p.suffix.lower() not in AUDIO_AND_LYRIC_EXTS:
                        continue
                    stat = p.stat()
                    file_id = str(uuid.uuid4())
                    mime = sniff_audio_mime(p)
                    meta = {
                        "id": file_id,
                        "name": p.name,
                        "size": stat.st_size,
                        "mimeType": mime,
                    }
                    allowed_files[file_id] = (p, mime)
                    pending_queue.append(meta)
                    added.append(file_id)
                except OSError:
                    continue
        return added

    enqueue_paths(initial_files)

    class BeatsHandler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format, *args):
            return

        def send_json(self, code: int, payload, head_only: bool = False):
            raw = json.dumps(payload).encode("utf-8")
            try:
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Connection", "close")
                self.end_headers()
                if not head_only:
                    self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def send_file_response(
            self,
            target_path: Path,
            mime: str,
            cache_control: str,
            head_only: bool = False,
            allow_cors: bool = False,
            set_session_cookie: bool = False,
        ):
            try:
                size = target_path.stat().st_size
            except OSError:
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.send_header("Connection", "close")
                self.end_headers()
                return

            range_hdr = self.headers.get("Range")
            parsed_range = parse_range_header(range_hdr, size) if range_hdr else None
            if parsed_range == "invalid":
                try:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.send_header("Connection", "close")
                    self.end_headers()
                except (BrokenPipeError, ConnectionResetError):
                    pass
                return

            try:
                if parsed_range is not None:
                    start, end = parsed_range
                    content_length = end - start + 1
                    self.send_response(206)
                    self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                else:
                    start, content_length = 0, size
                    self.send_response(200)

                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(content_length))
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Cache-Control", cache_control)
                if set_session_cookie:
                    self.send_header(
                        "Set-Cookie",
                        f"beats_session={session_token}; HttpOnly; SameSite=Strict; Path=/",
                    )
                if allow_cors:
                    self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Connection", "close")
                self.end_headers()

                if not head_only and content_length > 0:
                    with target_path.open("rb") as fh:
                        copy_range(fh, self.wfile, start, content_length)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except OSError:
                try:
                    self.send_response(404)
                    self.send_header("Content-Length", "0")
                    self.send_header("Connection", "close")
                    self.end_headers()
                except OSError:
                    pass

        def is_session_authorized(self) -> bool:
            if self.headers.get("X-Beats-Token") == token:
                return True
            cookie_hdr = self.headers.get("Cookie", "")
            if cookie_hdr:
                jar = http.cookies.SimpleCookie()
                try:
                    jar.load(cookie_hdr)
                    morsel = jar.get("beats_session")
                    if morsel and secrets.compare_digest(morsel.value, session_token):
                        return True
                except Exception:
                    pass
            return False

        def read_json_body(self):
            length = int(self.headers.get("Content-Length", "0"))
            if length > 65536 or length < 0:
                raise ValueError("Invalid body size")
            raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            data = json.loads(raw or "{}")
            return data if isinstance(data, dict) else {}

        def send_status(self, code: int):
            self.send_response(code)
            self.send_header("Content-Length", "0")
            self.send_header("Connection", "close")
            self.end_headers()

        def handle_read(self, head_only: bool):
            parsed = urllib.parse.urlparse(self.path)
            pathname = urllib.parse.unquote(parsed.path)
            qs = urllib.parse.parse_qs(parsed.query)

            if pathname == "/api/desktop/health":
                self.send_json(200, {"app": "beats", "ok": True}, head_only=head_only)
                return

            if pathname == "/api/desktop/audio/caps":
                self.send_json(
                    200,
                    {
                        "available": True,
                        "nativeBackend": native_player.backend,
                        "supportsDsp": bool(native_player.backend),
                        "ffmpeg": bool(audio_tools.get("ffmpeg")),
                        "gstLaunch": bool(audio_tools.get("gst_launch")),
                        "canTranscodeWav": bool(audio_tools.get("can_transcode_wav")),
                    },
                    head_only=head_only,
                )
                return

            if pathname == "/api/desktop/audio/status":
                if not self.is_session_authorized():
                    self.send_status(403)
                    return
                self.send_json(200, native_player.status(), head_only=head_only)
                return

            if pathname == "/api/desktop/open-files":
                if head_only:
                    self.send_json(200, {"files": []}, head_only=True)
                    return
                with lock:
                    batch = list(pending_queue)
                    pending_queue.clear()
                self.send_json(200, {"files": batch})
                return

            if pathname == "/api/desktop/folders":
                if not self.is_session_authorized():
                    self.send_status(403)
                    return
                store = load_saved_folders_store()
                self.send_json(200, store, head_only=head_only)
                return

            if pathname.startswith("/api/desktop/file/") or pathname.startswith("/api/desktop/media/"):
                prefix = "/api/desktop/file/" if pathname.startswith("/api/desktop/file/") else "/api/desktop/media/"
                file_id = pathname[len(prefix):]
                with lock:
                    entry = allowed_files.get(file_id)
                if not entry:
                    self.send_status(404)
                    return
                target_path, mime = entry
                want_wav = qs.get("format", [""])[0].lower() == "wav"
                if want_wav:
                    try:
                        target_path = transcode_to_wav(target_path, file_id, audio_tools)
                        mime = "audio/wav"
                    except Exception as exc:
                        self.send_json(500, {"error": str(exc)}, head_only=head_only)
                        return
                self.send_file_response(
                    target_path,
                    mime,
                    cache_control="no-store",
                    head_only=head_only,
                    allow_cors=True,
                )
                return

            rel = pathname.lstrip("/") or "index.html"
            candidate = (dist_resolved / rel).resolve()
            if dist_resolved not in candidate.parents and candidate != dist_resolved:
                self.send_status(403)
                return

            if not candidate.exists() or candidate.is_dir():
                candidate = dist_resolved / "index.html"

            is_html = candidate.suffix.lower() == ".html"
            cache = "no-cache" if is_html else "public, max-age=86400"
            self.send_file_response(
                candidate,
                guess_mime(candidate),
                cache_control=cache,
                head_only=head_only,
                set_session_cookie=is_html,
            )

        def do_GET(self):
            self.handle_read(head_only=False)

        def do_HEAD(self):
            self.handle_read(head_only=True)

        def do_POST(self):
            parsed = urllib.parse.urlparse(self.path)
            pathname = urllib.parse.unquote(parsed.path)

            if pathname == "/api/desktop/enqueue":
                if self.headers.get("X-Beats-Token") != token:
                    self.send_status(403)
                    return
                try:
                    payload = self.read_json_body()
                    files = payload.get("files", [])
                    if not isinstance(files, list):
                        raise ValueError("Invalid files list")
                    added = enqueue_paths([f for f in files if isinstance(f, str)])
                    self.send_json(200, {"added": added})
                except (ValueError, json.JSONDecodeError, OSError):
                    self.send_status(400)
                return

            if not self.is_session_authorized():
                self.send_status(403)
                return

            if pathname == "/api/desktop/cache-audio":
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                    if length <= 0 or length > MAX_AUDIO_UPLOAD_BYTES:
                        self.send_json(413, {"error": "Audio file exceeds cache size limit."})
                        return
                    raw_name = urllib.parse.unquote(self.headers.get("X-Beats-Filename", "audio.mp3"))
                    suffix = Path(raw_name).suffix.lower()
                    if suffix not in AUDIO_AND_LYRIC_EXTS:
                        suffix = ".bin"
                    AUDIO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
                    hasher = hashlib.sha256()
                    tmp_path = AUDIO_CACHE_DIR / f"upload.{uuid.uuid4().hex}.tmp"
                    remaining = length
                    try:
                        with tmp_path.open("wb") as fh:
                            while remaining > 0:
                                chunk = self.rfile.read(min(128 * 1024, remaining))
                                if not chunk:
                                    break
                                hasher.update(chunk)
                                fh.write(chunk)
                                remaining -= len(chunk)
                        if remaining != 0:
                            tmp_path.unlink(missing_ok=True)
                            self.send_status(400)
                            return
                        digest = hasher.hexdigest()[:24]
                        dest_path = AUDIO_CACHE_DIR / f"{digest}{suffix}"
                        if dest_path.is_file():
                            tmp_path.unlink(missing_ok=True)
                            try:
                                os.utime(dest_path, None)
                            except OSError:
                                pass
                        else:
                            tmp_path.replace(dest_path)
                            prune_audio_cache()
                    except Exception:
                        tmp_path.unlink(missing_ok=True)
                        raise

                    mime = sniff_audio_mime(dest_path)
                    with lock:
                        allowed_files[digest] = (dest_path, mime)
                    self.send_json(
                        200,
                        {
                            "id": digest,
                            "url": f"/api/desktop/media/{digest}",
                            "mimeType": mime,
                            "canTranscodeWav": bool(audio_tools.get("can_transcode_wav")),
                            "nativeBackend": native_player.backend,
                        },
                    )
                except (ValueError, OSError) as exc:
                    log(f"cache-audio failed: {exc}")
                    self.send_status(500)
                return

            if pathname == "/api/desktop/audio/load":
                try:
                    payload = self.read_json_body()
                    media_id = str(payload.get("id", ""))
                    with lock:
                        entry = allowed_files.get(media_id)
                    if not entry:
                        self.send_json(404, {"error": "Audio file is not cached."})
                        return
                    target_path, _mime = entry
                    native_player.load(
                        media_id,
                        target_path,
                        start_sec=float(payload.get("startSec", 0) or 0),
                        volume=float(payload.get("volume", 0.78)),
                        muted=bool(payload.get("muted", False)),
                        rate=float(payload.get("rate", 1.0) or 1.0),
                        auto_play=bool(payload.get("autoPlay", True)),
                        dsp=payload.get("dsp"),
                    )
                    self.send_json(200, {"ok": True, "backend": native_player.backend})
                except Exception as exc:
                    self.send_json(500, {"error": str(exc)})
                return

            if pathname == "/api/desktop/audio/dsp":
                try:
                    payload = self.read_json_body()
                    native_player.set_dsp(payload)
                    self.send_json(200, {"ok": True, "backend": native_player.backend})
                except Exception as exc:
                    self.send_json(400, {"error": str(exc)})
                return

            if pathname == "/api/desktop/audio/play":
                native_player.play()
                self.send_json(200, {"ok": True})
                return

            if pathname == "/api/desktop/audio/pause":
                native_player.pause()
                self.send_json(200, {"ok": True})
                return

            if pathname == "/api/desktop/audio/stop":
                native_player.stop()
                self.send_json(200, {"ok": True})
                return

            if pathname == "/api/desktop/audio/seek":
                try:
                    payload = self.read_json_body()
                    native_player.seek(float(payload.get("seconds", 0) or 0))
                    self.send_json(200, {"ok": True})
                except (ValueError, json.JSONDecodeError):
                    self.send_status(400)
                return

            if pathname == "/api/desktop/audio/volume":
                try:
                    payload = self.read_json_body()
                    native_player.set_volume(float(payload.get("volume", 0.78)), bool(payload.get("muted", False)))
                    self.send_json(200, {"ok": True})
                except (ValueError, json.JSONDecodeError):
                    self.send_status(400)
                return

            if pathname == "/api/desktop/audio/rate":
                try:
                    payload = self.read_json_body()
                    native_player.set_rate(float(payload.get("rate", 1.0) or 1.0))
                    self.send_json(200, {"ok": True})
                except (ValueError, json.JSONDecodeError):
                    self.send_status(400)
                return

            if pathname == "/api/desktop/pick-folder":
                try:
                    payload = self.read_json_body()
                    purpose = str(payload.get("purpose", "music"))
                    title = str(
                        payload.get("title")
                        or ("Select Lyrics Folder" if purpose == "lyrics" else "Select Music Folder")
                    )
                    should_save = bool(payload.get("save", True))
                    initial_dir = payload.get("initialDir")
                    if not initial_dir and purpose == "lyrics":
                        store_cur = load_saved_folders_store()
                        if isinstance(store_cur.get("lyrics"), dict):
                            initial_dir = store_cur["lyrics"].get("path")
                    chosen = pick_folder_native(
                        title=title,
                        gtk_picker_cb=gtk_picker_holder.get("cb"),
                        initial_dir=initial_dir if isinstance(initial_dir, str) else None,
                    )
                    if not chosen:
                        self.send_json(200, {"cancelled": True})
                        return
                    root = Path(chosen).resolve()
                    folder_info = {
                        "id": make_folder_id(root),
                        "name": root.name or str(root),
                        "path": str(root),
                    }
                    with lock:
                        allowed_roots.add(str(root))
                    if should_save:
                        store = load_saved_folders_store()
                        if purpose == "lyrics":
                            store["lyrics"] = folder_info
                        else:
                            music_list = [
                                item for item in store.get("music", [])
                                if isinstance(item, dict) and item.get("path") != str(root)
                            ]
                            music_list.append(folder_info)
                            store["music"] = music_list
                        save_saved_folders_store(store)
                    self.send_json(200, {"cancelled": False, "folder": folder_info})
                except Exception as exc:
                    log(f"pick-folder failed: {exc}")
                    self.send_json(500, {"error": str(exc)})
                return

            if pathname == "/api/desktop/set-folder":
                try:
                    payload = self.read_json_body()
                    purpose = str(payload.get("purpose", "lyrics"))
                    raw_path = str(payload.get("path", "") or "").strip()
                    create_if_missing = bool(payload.get("createIfMissing", purpose == "lyrics"))
                    if not raw_path:
                        self.send_json(400, {"error": "Please enter a valid folder path."})
                        return
                    if (raw_path.startswith('"') and raw_path.endswith('"')) or (
                        raw_path.startswith("'") and raw_path.endswith("'")
                    ):
                        raw_path = raw_path[1:-1].strip()
                    expanded = Path(raw_path).expanduser()
                    if not expanded.is_absolute():
                        self.send_json(
                            400,
                            {"error": "Please enter an absolute folder path (e.g. /home/user/Music/Lyrics or ~/Lyrics)."},
                        )
                        return
                    root = expanded.resolve()
                    if root.exists() and not root.is_dir():
                        self.send_json(400, {"error": "That path points to a file, not a folder."})
                        return
                    created = False
                    if not root.exists():
                        if not create_if_missing:
                            self.send_json(404, {"error": "That folder does not exist."})
                            return
                        root.mkdir(parents=True, exist_ok=True)
                        created = True
                    folder_info = {
                        "id": make_folder_id(root),
                        "name": root.name or str(root),
                        "path": str(root),
                    }
                    with lock:
                        allowed_roots.add(str(root))
                    store = load_saved_folders_store()
                    if purpose == "lyrics":
                        store["lyrics"] = folder_info
                    else:
                        music_list = [
                            item for item in store.get("music", [])
                            if isinstance(item, dict) and item.get("path") != str(root)
                        ]
                        music_list.append(folder_info)
                        store["music"] = music_list
                    save_saved_folders_store(store)
                    self.send_json(200, {"ok": True, "created": created, "folder": folder_info})
                except PermissionError:
                    self.send_json(403, {"error": "Permission denied for that folder path."})
                except Exception as exc:
                    log(f"set-folder failed: {exc}")
                    self.send_json(500, {"error": str(exc)})
                return

            if pathname == "/api/desktop/scan-folder":
                try:
                    payload = self.read_json_body()
                    raw_path = payload.get("path")
                    folder_id = payload.get("id")
                    include_txt = bool(payload.get("includeTxt", False))
                    store = load_saved_folders_store()
                    target_str = None
                    if isinstance(raw_path, str) and raw_path.strip():
                        cand = str(Path(raw_path).resolve())
                        if cand in allowed_roots:
                            target_str = cand
                    elif isinstance(folder_id, str) and folder_id.strip():
                        if isinstance(store.get("lyrics"), dict) and store["lyrics"].get("id") == folder_id:
                            target_str = store["lyrics"].get("path")
                        else:
                            for item in store.get("music", []):
                                if isinstance(item, dict) and item.get("id") == folder_id:
                                    target_str = item.get("path")
                                    break
                    if not target_str:
                        self.send_json(404, {"error": "Folder is not authorized or no longer exists."})
                        return
                    result = scan_folder_recursive(Path(target_str), include_txt=include_txt)
                    self.send_json(200, result)
                except FileNotFoundError as exc:
                    self.send_json(404, {"error": str(exc)})
                except Exception as exc:
                    log(f"scan-folder failed: {exc}")
                    self.send_json(500, {"error": str(exc)})
                return

            if pathname == "/api/desktop/remove-folder":
                try:
                    payload = self.read_json_body()
                    purpose = str(payload.get("purpose", "music"))
                    folder_id = payload.get("id")
                    raw_path = payload.get("path")
                    store = load_saved_folders_store()
                    if purpose == "lyrics":
                        store["lyrics"] = None
                    else:
                        store["music"] = [
                            item for item in store.get("music", [])
                            if isinstance(item, dict)
                            and item.get("id") != folder_id
                            and (not raw_path or item.get("path") != raw_path)
                        ]
                    save_saved_folders_store(store)
                    self.send_json(200, {"ok": True})
                except Exception as exc:
                    self.send_json(500, {"error": str(exc)})
                return

            if pathname == "/api/desktop/write-lyric":
                try:
                    payload = self.read_json_body()
                    raw_name = str(payload.get("fileName", ""))
                    content = str(payload.get("content", ""))
                    store = load_saved_folders_store()
                    lf = store.get("lyrics")
                    if not isinstance(lf, dict) or not isinstance(lf.get("path"), str):
                        self.send_json(400, {"error": "No dedicated lyrics folder configured."})
                        return
                    target_dir = Path(lf["path"]).resolve()
                    if not target_dir.is_dir():
                        self.send_json(404, {"error": "Lyrics folder does not exist. Re-select or create it in Settings."})
                        return
                    safe_name = sanitize_lyric_filename(raw_name)
                    dest = (target_dir / safe_name).resolve()
                    if dest.parent != target_dir:
                        self.send_status(403)
                        return
                    dest.write_text(content, encoding="utf-8")
                    self.send_json(200, {"ok": True, "fileName": safe_name, "fullPath": str(dest)})
                except PermissionError:
                    self.send_json(403, {"error": "Permission denied writing to the lyrics folder."})
                except Exception as exc:
                    log(f"write-lyric failed: {exc}")
                    self.send_json(500, {"error": str(exc)})
                return

            if pathname == "/api/desktop/delete-file":
                try:
                    payload = self.read_json_body()
                    media_id = str(payload.get("mediaId", "") or "").strip()
                    permanent = bool(payload.get("permanent", False))
                    target_path = None
                    with lock:
                        if media_id and media_id in allowed_files:
                            target_path = allowed_files[media_id][0]
                    if target_path is None:
                        raw_path = str(payload.get("path", "") or "").strip()
                        if raw_path:
                            cand = Path(raw_path).resolve()
                            with lock:
                                roots = [Path(r).resolve() for r in allowed_roots]
                            if any(r in cand.parents for r in roots):
                                target_path = cand
                    if target_path is None:
                        self.send_json(404, {"error": "File is not inside an authorized music folder."})
                        return
                    target_resolved = target_path.resolve()
                    with lock:
                        roots = [Path(r).resolve() for r in allowed_roots]
                    if not any(r in target_resolved.parents for r in roots):
                        self.send_json(403, {"error": "Refused to delete file outside authorized music folders."})
                        return
                    if target_resolved.suffix.lower() not in SUPPORTED_AUDIO_EXTS:
                        self.send_json(403, {"error": "Only supported audio files can be deleted from Beats."})
                        return
                    if not target_resolved.exists():
                        with lock:
                            if media_id:
                                allowed_files.pop(media_id, None)
                        self.send_json(200, {"ok": True, "trashed": False, "alreadyMissing": True})
                        return

                    # Prefer Ubuntu Trash via `gio trash` so deletions are safe and recoverable
                    trashed = False
                    gio_bin = shutil.which("gio")
                    if gio_bin and not permanent:
                        res = subprocess.run(
                            [gio_bin, "trash", str(target_resolved)],
                            capture_output=True,
                            text=True,
                            timeout=10,
                        )
                        if res.returncode == 0 and not target_resolved.exists():
                            trashed = True
                    if not trashed:
                        target_resolved.unlink()

                    with lock:
                        if media_id:
                            allowed_files.pop(media_id, None)
                        # Remove any duplicate IDs pointing at the same deleted path
                        stale_ids = [
                            fid for fid, (fp, _m) in allowed_files.items()
                            if fp.resolve() == target_resolved
                        ]
                        for fid in stale_ids:
                            allowed_files.pop(fid, None)

                    self.send_json(200, {"ok": True, "trashed": trashed, "path": str(target_resolved)})
                except Exception as exc:
                    log(f"delete-file failed: {exc}")
                    self.send_json(500, {"error": str(exc)})
                return

            self.send_status(404)

    return BeatsHandler


class ReusableTCPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def apply_safe_webkit_settings(settings):
    """Apply settings safely across both WebKitGTK 6.0 and WebKit2GTK 4.1."""
    for method, value in (
        ("set_enable_javascript", True),
        ("set_enable_webaudio", True),
        ("set_enable_media_stream", True),
        ("set_enable_media_capabilities", True),
        ("set_enable_webgl", False),
        ("set_enable_smooth_scrolling", True),
        ("set_media_playback_requires_user_gesture", False),
        ("set_enable_html5_local_storage", True),
        ("set_enable_html5_database", True),
        ("set_enable_developer_extras", False),
        ("set_enable_back_forward_navigation_gestures", False),
    ):
        fn = getattr(settings, method, None)
        if callable(fn):
            try:
                fn(value)
            except Exception:
                pass


def detect_app_window_binary():
    for name in APP_WINDOW_BINARIES:
        found = shutil.which(name)
        if found:
            return found
    return None


def detect_native_backend():
    try:
        import gi
        gi.require_version("Gtk", "4.0")
        gi.require_version("WebKit", "6.0")
        return "gtk4-webkit6"
    except (ImportError, ValueError):
        pass
    try:
        import gi
        gi.require_version("Gtk", "3.0")
        gi.require_version("WebKit2", "4.1")
        return "gtk3-webkit2"
    except (ImportError, ValueError):
        pass
    if detect_app_window_binary():
        return "app-window"
    return None


def relaunch_in_safe_mode():
    if os.environ.get("BEATS_SAFE_RENDER") == "1":
        return False
    log("WebProcess crashed under GPU rendering — retrying with software rendering (BEATS_SAFE_RENDER=1).")
    env = os.environ.copy()
    env["BEATS_SAFE_RENDER"] = "1"
    env["WEBKIT_DISABLE_DMABUF_RENDERER"] = "1"
    env["WEBKIT_DISABLE_COMPOSITING_MODE"] = "1"
    env["LIBGL_ALWAYS_SOFTWARE"] = "1"
    args = [sys.executable, str(Path(__file__).resolve()), *sys.argv[1:]]
    subprocess.Popen(args, env=env)
    return True


def run_gtk4_webkit6(url: str, mini_mode: bool, gtk_picker_holder: dict):
    import gi
    gi.require_version("Gtk", "4.0")
    gi.require_version("WebKit", "6.0")
    from gi.repository import Gtk, WebKit, Gio, Gdk, GLib

    WEBKIT_DATA_DIR.mkdir(parents=True, exist_ok=True)
    WEBKIT_CACHE_DIR.mkdir(parents=True, exist_ok=True)

    # Completely transparent borderless container for rounded Mini Player & Dock Pill windows
    css_provider = Gtk.CssProvider()
    css_provider.load_from_data(
        b"""
        window.beats-widget-win,
        window.beats-widget-win.background,
        window.beats-widget-win > *,
        window.beats-widget-win > box,
        window.beats-widget-win webview,
        window.beats-widget-win decoration {
            background: none;
            background-color: transparent;
            background-image: none;
            border: none;
            border-radius: 0;
            outline: none;
            box-shadow: none;
            padding: 0;
            margin: 0;
        }
        """
    )
    try:
        Gtk.StyleContext.add_provider_for_display(
            Gdk.Display.get_default(),
            css_provider,
            Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
        )
    except Exception as exc:
        log(f"Optional widget CSS provider skipped: {exc}")

    flags = getattr(Gio.ApplicationFlags, "NON_UNIQUE", 0)
    app = Gtk.Application(application_id=APP_ID, flags=flags)

    state = {
        "relaunch": False,
        "retries": 0,
        "app": None,
        "win": None,
        "webview": None,
        "mode": "mini" if mini_mode else "normal",
        "theme": "light",
        "swapping": False,
        "last_press": None,
        "gesture": None,
    }

    def apply_webview_bg():
        wv = state["webview"]
        if not wv:
            return
        spec = WINDOW_SPECS.get(state["mode"], WINDOW_SPECS["normal"])
        try:
            rgba = Gdk.RGBA()
            if spec["widget"]:
                rgba.parse("rgba(0,0,0,0)")
            elif state["theme"] == "dark":
                rgba.parse("#131313")
            else:
                rgba.parse("#f8faff")
            wv.set_background_color(rgba)
        except Exception:
            pass

    def build_window(mode: str):
        spec = WINDOW_SPECS.get(mode, WINDOW_SPECS["normal"])
        application = state["app"]
        title = "Beats Mini Player" if spec["widget"] else "Beats"
        win = Gtk.ApplicationWindow(application=application, title=title)
        try:
            win.set_icon_name("beats")
        except Exception:
            pass

        win.set_decorated(spec["decorated"])
        win.set_resizable(spec["resizable"])
        win.set_default_size(spec["width"], spec["height"])
        if spec["widget"]:
            win.set_size_request(spec["width"], spec["height"])
            try:
                win.add_css_class("beats-widget-win")
            except Exception:
                pass
        else:
            win.set_size_request(760, 520)

        # Capture last pointer press so JS drag-handle can trigger native Wayland/X11 window move
        gesture = Gtk.GestureClick.new()
        gesture.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        gesture.set_button(1)

        def on_pressed(ctrl, _n_press, x, y):
            try:
                ev = ctrl.get_current_event()
                if ev is not None:
                    state["last_press"] = (
                        ctrl.get_current_event_device(),
                        ctrl.get_current_button() or 1,
                        float(x),
                        float(y),
                        ev.get_time(),
                    )
            except Exception:
                pass

        gesture.connect("pressed", on_pressed)
        win.add_controller(gesture)
        state["gesture"] = gesture

        def on_close_request(w):
            if state["swapping"] or w is not state["win"]:
                return False
            application.quit()
            return False

        win.connect("close-request", on_close_request)
        return win

    def switch_window_mode(new_mode: str):
        if new_mode not in WINDOW_SPECS:
            return
        if new_mode == state["mode"] and state["win"] is not None:
            return
        old_win = state["win"]
        wv = state["webview"]
        if not wv:
            return
        log(f"Switching native GTK4 window mode: {state['mode']} -> {new_mode}")
        state["swapping"] = True
        try:
            state["mode"] = new_mode
            if old_win is not None:
                old_win.set_child(None)
            new_win = build_window(new_mode)
            apply_webview_bg()
            new_win.set_child(wv)
            state["win"] = new_win
            new_win.present()
            if old_win is not None:
                old_win.close()
        finally:
            state["swapping"] = False

    def handle_begin_drag():
        win = state["win"]
        press = state["last_press"]
        if not win or not press:
            return
        device, button, x, y, ts = press
        try:
            surface = win.get_surface()
            if surface and hasattr(surface, "begin_move") and device is not None:
                surface.begin_move(device, button, x, y, ts)
        except Exception as exc:
            log(f"begin_move failed: {exc}")

    def on_bridge_message(_ucm, js_value):
        payload = parse_bridge_message(js_value)
        if not payload:
            return
        action = payload.get("action")
        if action == "setMode":
            target_mode = str(payload.get("mode", "normal"))
            GLib.idle_add(lambda m=target_mode: (switch_window_mode(m), False)[1])
        elif action == "beginDrag":
            handle_begin_drag()
        elif action == "setTheme":
            theme = payload.get("theme")
            if theme in ("light", "dark"):
                state["theme"] = theme
                GLib.idle_add(lambda: (apply_webview_bg(), False)[1])
        elif action == "quit" and state["app"]:
            GLib.idle_add(lambda: (state["app"].quit(), False)[1])

    def on_activate(application):
        state["app"] = application
        try:
            Gtk.Window.set_default_icon_name("beats")
        except Exception:
            pass

        ucm = WebKit.UserContentManager()
        try:
            ucm.register_script_message_handler("beatsDesktop")
            ucm.connect("script-message-received::beatsDesktop", on_bridge_message)
        except Exception as exc:
            log(f"Warning: could not register beatsDesktop JS bridge: {exc}")

        try:
            session = WebKit.NetworkSession.new(str(WEBKIT_DATA_DIR), str(WEBKIT_CACHE_DIR))
            webview = WebKit.WebView(network_session=session, user_content_manager=ucm)
        except Exception as exc:
            log(f"NetworkSession init failed ({exc}), falling back to default WebView.")
            webview = WebKit.WebView(user_content_manager=ucm)

        webview.set_hexpand(True)
        webview.set_vexpand(True)
        state["webview"] = webview

        apply_webview_bg()

        settings = webview.get_settings()
        apply_safe_webkit_settings(settings)
        try:
            hw_policy = WebKit.HardwareAccelerationPolicy.ON_DEMAND
            if os.environ.get("BEATS_SAFE_RENDER") == "1":
                hw_policy = WebKit.HardwareAccelerationPolicy.NEVER
            settings.set_hardware_acceleration_policy(hw_policy)
        except Exception:
            pass

        def on_load_failed(_view, _event, failing_uri, error):
            log(f"WebKit load-failed for {failing_uri}: {error}")
            return False

        def on_web_process_terminated(_view, reason):
            log(f"WebKit web-process-terminated: {reason}")
            if state["retries"] < 1 and os.environ.get("BEATS_SAFE_RENDER") != "1":
                state["retries"] += 1
                state["relaunch"] = True
                application.quit()
            else:
                show_user_error(
                    "Beats rendering error",
                    f"The Beats UI process closed unexpectedly. See log at:\n{LOG_FILE}\n\n"
                    "Try launching with: beats --software",
                )

        try:
            webview.connect("load-failed", on_load_failed)
            webview.connect("web-process-terminated", on_web_process_terminated)
        except Exception as exc:
            log(f"Failed connecting WebKit diagnostic signals: {exc}")

        def gtk_select_folder(title: str):
            done = threading.Event()
            holder = {"path": None}

            def _open_dialog():
                try:
                    if hasattr(Gtk, "FileDialog"):
                        dialog = Gtk.FileDialog.new()
                        dialog.set_title(title)

                        def _on_done(dlg, res):
                            try:
                                gfile = dlg.select_folder_finish(res)
                                if gfile is not None:
                                    holder["path"] = gfile.get_path()
                            except Exception:
                                holder["path"] = None
                            finally:
                                done.set()

                        dialog.select_folder(state["win"], None, _on_done)
                    else:
                        done.set()
                except Exception as exc:
                    log(f"GTK4 FileDialog failed: {exc}")
                    done.set()
                return False

            GLib.idle_add(_open_dialog)
            done.wait(timeout=300)
            if holder["path"] and Path(holder["path"]).is_dir():
                return str(Path(holder["path"]).resolve())
            return None

        gtk_picker_holder["cb"] = gtk_select_folder

        win = build_window(state["mode"])
        state["win"] = win
        win.set_child(webview)
        win.present()
        log(f"Loading UI in GTK4/WebKitGTK 6.0 window (mode={state['mode']}): {url}")
        webview.load_uri(url)

    app.connect("activate", on_activate)
    app.run([])
    if state["relaunch"]:
        relaunch_in_safe_mode()


def run_gtk3_webkit2(url: str, mini_mode: bool):
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("WebKit2", "4.1")
    from gi.repository import Gtk, WebKit2, Gdk, GLib

    WEBKIT_DATA_DIR.mkdir(parents=True, exist_ok=True)
    WEBKIT_CACHE_DIR.mkdir(parents=True, exist_ok=True)

    state = {
        "relaunch": False,
        "retries": 0,
        "mode": "mini" if mini_mode else "normal",
        "theme": "light",
        "last_press": None,
    }

    ucm = WebKit2.UserContentManager()
    dm = WebKit2.WebsiteDataManager(
        base_data_directory=str(WEBKIT_DATA_DIR),
        base_cache_directory=str(WEBKIT_CACHE_DIR),
    )
    ctx = WebKit2.WebContext.new_with_website_data_manager(dm)
    try:
        webview = WebKit2.WebView(web_context=ctx, user_content_manager=ucm)
    except Exception:
        webview = WebKit2.WebView.new_with_context(ctx)
    webview.set_hexpand(True)
    webview.set_vexpand(True)

    settings = webview.get_settings()
    apply_safe_webkit_settings(settings)
    try:
        hw_policy = WebKit2.HardwareAccelerationPolicy.ON_DEMAND
        if os.environ.get("BEATS_SAFE_RENDER") == "1":
            hw_policy = WebKit2.HardwareAccelerationPolicy.NEVER
        settings.set_hardware_acceleration_policy(hw_policy)
    except Exception:
        pass

    win = Gtk.Window(title="Beats")
    try:
        win.set_wmclass("beats-music-player", "Beats")
    except Exception:
        pass
    try:
        screen = win.get_screen()
        visual = screen.get_rgba_visual()
        if visual is not None:
            win.set_visual(visual)
        win.set_app_paintable(True)
    except Exception:
        pass

    def apply_mode_style(mode: str):
        spec = WINDOW_SPECS.get(mode, WINDOW_SPECS["normal"])
        state["mode"] = mode
        win.set_decorated(spec["decorated"])
        win.set_resizable(spec["resizable"])
        win.set_keep_above(spec["widget"])
        win.set_title("Beats Mini Player" if spec["widget"] else "Beats")
        win.resize(spec["width"], spec["height"])
        try:
            rgba = Gdk.RGBA()
            if spec["widget"]:
                rgba.parse("rgba(0,0,0,0)")
            elif state["theme"] == "dark":
                rgba.parse("#131313")
            else:
                rgba.parse("#f8faff")
            webview.set_background_color(rgba)
        except Exception:
            pass

    def on_button_press(_widget, event):
        if event.button == 1:
            state["last_press"] = (event.button, int(event.x_root), int(event.y_root), event.time)
        return False

    win.connect("button-press-event", on_button_press)

    def on_bridge_message(_ucm, js_result):
        payload = parse_bridge_message(js_result)
        if not payload:
            return
        action = payload.get("action")
        if action == "setMode":
            target_mode = str(payload.get("mode", "normal"))
            GLib.idle_add(lambda m=target_mode: (apply_mode_style(m), False)[1])
        elif action == "beginDrag" and state["last_press"]:
            b, rx, ry, ts = state["last_press"]
            win.begin_move_drag(b, rx, ry, ts)
        elif action == "setTheme":
            theme = payload.get("theme")
            if theme in ("light", "dark"):
                state["theme"] = theme
                GLib.idle_add(lambda: (apply_mode_style(state["mode"]), False)[1])
        elif action == "quit":
            GLib.idle_add(lambda: (Gtk.main_quit(), False)[1])

    try:
        ucm.register_script_message_handler("beatsDesktop")
        ucm.connect("script-message-received::beatsDesktop", on_bridge_message)
    except Exception as exc:
        log(f"Warning: WebKit2 JS bridge failed: {exc}")

    def on_load_failed(_view, _event, failing_uri, error):
        log(f"WebKit2 load-failed for {failing_uri}: {error}")
        return False

    def on_web_process_terminated(_view, reason):
        log(f"WebKit2 web-process-terminated: {reason}")
        if state["retries"] < 1 and os.environ.get("BEATS_SAFE_RENDER") != "1":
            state["retries"] += 1
            state["relaunch"] = True
            Gtk.main_quit()

    try:
        webview.connect("load-failed", on_load_failed)
        webview.connect("web-process-terminated", on_web_process_terminated)
    except Exception:
        pass

    icon_path = APP_DIST_DIR / "icons" / "beats-256.png"
    if icon_path.is_file():
        try:
            win.set_icon_from_file(str(icon_path))
        except Exception:
            pass

    win.add(webview)
    win.connect("destroy", Gtk.main_quit)
    apply_mode_style(state["mode"])
    log(f"Loading UI in GTK3/WebKit2GTK 4.1 window (mode={state['mode']}): {url}")
    webview.load_uri(url)
    win.show_all()
    Gtk.main()
    if state["relaunch"]:
        relaunch_in_safe_mode()


def run_app_window(url: str, mini_mode: bool):
    binary = detect_app_window_binary()
    if not binary:
        raise RuntimeError("No standalone app-window binary found.")
    APP_PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    size = "492,234" if mini_mode else "1280,820"
    cmd = [
        binary,
        f"--app={url}",
        f"--user-data-dir={APP_PROFILE_DIR}",
        "--class=beats-music-player",
        f"--window-size={size}",
        "--autoplay-policy=no-user-gesture-required",
        "--no-first-run",
        "--no-default-browser-check",
    ]
    log(f"Loading UI in standalone app-window ({binary}): {url}")
    proc = subprocess.Popen(cmd)
    proc.wait()


def main():
    APP_SHARE_DIR.mkdir(parents=True, exist_ok=True)
    mini_mode, check_mode, safe_render, files = parse_cli_args(sys.argv[1:])

    if safe_render:
        os.environ["BEATS_SAFE_RENDER"] = "1"
        os.environ["WEBKIT_DISABLE_COMPOSITING_MODE"] = "1"
        os.environ["LIBGL_ALWAYS_SOFTWARE"] = "1"

    backend = detect_native_backend()
    if check_mode:
        print(backend or "missing")
        sys.exit(0 if backend else 1)

    log(f"Starting Beats (backend={backend}, mini={mini_mode}, files={len(files)}, app_dir={APP_DIST_DIR})")

    if not backend:
        msg = (
            "Native GTK/WebKit window runtime is missing on this system.\n\n"
            "Install dependencies and Beats with:\n"
            "sudo apt update && sudo apt install -y python3-gi gir1.2-gtk-4.0 gir1.2-webkit-6.0 "
            "gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-libav"
        )
        show_user_error("Beats failed to launch", msg)
        sys.exit(1)

    # Reuse already-running Beats instance when opening files from Ubuntu Files
    existing = read_instance_state()
    if existing and isinstance(existing.get("port"), int) and isinstance(existing.get("token"), str):
        if check_health(existing["port"]):
            if files:
                enqueue_to_existing(existing["port"], existing["token"], files)
                log("Enqueued files to running Beats instance.")
                return

    if not (APP_DIST_DIR / "index.html").is_file():
        msg = f"Beats app bundle not found at:\n{APP_DIST_DIR}"
        show_user_error("Beats app files missing", msg)
        sys.exit(1)

    audio_tools = detect_audio_tools()
    native_player = NativeAudioPlayer(audio_tools)
    log(
        f"Audio backends: native={native_player.backend}, "
        f"ffmpeg={bool(audio_tools.get('ffmpeg'))}, "
        f"gst-launch={bool(audio_tools.get('gst_launch'))}"
    )

    token = secrets.token_hex(24)
    session_token = secrets.token_hex(24)
    gtk_picker_holder = {"cb": None}
    handler = make_handler(
        APP_DIST_DIR,
        token,
        session_token,
        files,
        audio_tools,
        native_player,
        gtk_picker_holder,
    )

    try:
        server = ReusableTCPServer(("127.0.0.1", DEFAULT_PORT), handler)
    except OSError:
        server = ReusableTCPServer(("127.0.0.1", 0), handler)

    port = server.server_address[1]
    STATE_FILE.write_text(
        json.dumps({"port": port, "token": token, "pid": os.getpid()}),
        encoding="utf-8",
    )
    try:
        os.chmod(STATE_FILE, 0o600)
    except OSError:
        pass

    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    if not wait_for_server(port):
        log("Warning: local HTTP server did not confirm health in time; continuing.")

    cleaned_up = False
    cleanup_lock = threading.Lock()

    def cleanup():
        nonlocal cleaned_up
        with cleanup_lock:
            if cleaned_up:
                return
            cleaned_up = True
        try:
            native_player.close()
        except Exception:
            pass
        try:
            cur = read_instance_state()
            if cur and cur.get("pid") == os.getpid():
                STATE_FILE.unlink(missing_ok=True)
        except OSError:
            pass
        try:
            server.shutdown()
            server.server_close()
        except OSError:
            pass

    def handle_signal(signum, frame):
        log(f"Received signal {signum}, shutting down.")
        cleanup()
        sys.exit(0)

    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)

    url = f"http://127.0.0.1:{port}/?desktop=1" + ("&mini=1" if mini_mode else "")

    try:
        if backend == "gtk4-webkit6":
            run_gtk4_webkit6(url, mini_mode, gtk_picker_holder)
        elif backend == "gtk3-webkit2":
            run_gtk3_webkit2(url, mini_mode)
        else:
            run_app_window(url, mini_mode)
    except Exception as exc:
        log(f"Fatal launcher exception: {exc}\n{traceback.format_exc()}")
        show_user_error(
            "Beats failed to launch",
            f"{exc}\n\nCheck log at:\n{LOG_FILE}",
        )
        sys.exit(1)
    finally:
        cleanup()


if __name__ == "__main__":
    main()
