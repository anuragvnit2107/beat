import { AudioDspSettings, SoundEffectsSettings, Track } from '../types/music';
import { isDesktopWindow } from '../utils/desktopBridge';
import { DeepFieldDspGraph, DEFAULT_AUDIO_DSP, sanitizeAudioDspSettings } from './deepFieldDsp';
import {
  DEFAULT_SOUND_EFFECTS,
  sanitizeSoundEffectsSettings,
  SoundEffectsDspGraph,
} from './soundEffectsDsp';

type AudioCallbacks = {
  onTimeUpdate: (currentSec: number, durationSec: number) => void;
  onEnded: () => void;
  onError: (message: string) => void;
  onMediaNext: () => void;
  onMediaPrev: () => void;
  onMediaPlayPause: (shouldPlay: boolean) => void;
  onPlayStateChange: (playing: boolean) => void;
};

interface DesktopAudioCaps {
  available: boolean;
  nativeBackend: 'gstreamer' | 'mpv' | null;
  supportsDsp?: boolean;
  ffmpeg: boolean;
  gstLaunch: boolean;
  canTranscodeWav: boolean;
}

interface DesktopAudioStatus {
  activeId: string | null;
  playing: boolean;
  position: number;
  duration: number;
  ended: boolean;
  error: string | null;
  backend: string | null;
}

const CODEC_HELP_MSG =
  'Could not play this audio format. On Ubuntu, install codecs with: sudo apt install -y gstreamer1.0-libav gstreamer1.0-plugins-good gstreamer1.0-plugins-ugly gstreamer1.0-plugins-bad ffmpeg';

class BeatsAudioEngine {
  private audio: HTMLAudioElement;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private dspGraph: DeepFieldDspGraph | null = null;
  private soundFxGraph: SoundEffectsDspGraph | null = null;
  private gainNode: GainNode | null = null;
  private dspSettings: AudioDspSettings = sanitizeAudioDspSettings(DEFAULT_AUDIO_DSP);
  private soundEffects: SoundEffectsSettings = sanitizeSoundEffectsSettings(DEFAULT_SOUND_EFFECTS);
  private freqBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private timeBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private callbacks: Partial<AudioCallbacks> = {};
  private baseVolume = 0.78;
  private isMuted = false;
  private playbackRate = 1;
  private crossfadeSec = 0;
  private sleepTimerId: number | null = null;

  // Desktop backend state (HTTP 206 stream -> WAV transcode -> native GStreamer/mpv)
  private isDesktop = isDesktopWindow();
  private capsPromise: Promise<DesktopAudioCaps | null> | null = null;
  private mediaIdCache = new Map<string, string>();
  private useNativeBackend = false;
  private nativePollTimer: number | null = null;
  private nativePlaying = false;
  private nativeDuration = 0;
  private nativePosition = 0;
  private nativeActiveId: string | null = null;
  private dspSyncTimer: number | null = null;

  // Sequence & error-deduplication state so fallback attempts never spam duplicate red toasts
  private loadSeq = 0;
  private suppressHtmlAudioErrors = false;
  private activeTrack: Track | null = null;
  private lastErrorKey = '';
  private lastErrorAt = 0;
  private pendingFallbackResolver: ((handled: boolean) => void) | null = null;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';

    this.audio.addEventListener('timeupdate', () => {
      if (this.useNativeBackend) return;
      const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      this.callbacks.onTimeUpdate?.(this.audio.currentTime || 0, dur);
    });

    this.audio.addEventListener('loadedmetadata', () => {
      if (this.useNativeBackend) return;
      const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      this.callbacks.onTimeUpdate?.(this.audio.currentTime || 0, dur);
    });

    this.audio.addEventListener('ended', () => {
      if (this.useNativeBackend) return;
      this.callbacks.onEnded?.();
    });

    this.audio.addEventListener('play', () => {
      if (this.useNativeBackend) return;
      this.callbacks.onPlayStateChange?.(true);
      this.updateMediaSessionPlaybackState('playing');
    });

    this.audio.addEventListener('pause', () => {
      if (this.useNativeBackend) return;
      this.callbacks.onPlayStateChange?.(false);
      this.updateMediaSessionPlaybackState('paused');
    });

    this.audio.addEventListener('error', () => {
      if (this.useNativeBackend || !this.audio.src || this.suppressHtmlAudioErrors) return;
      if (this.pendingFallbackResolver) {
        const resolve = this.pendingFallbackResolver;
        this.pendingFallbackResolver = null;
        resolve(true);
        return;
      }
      this.callbacks.onPlayStateChange?.(false);
      const code = this.audio.error?.code;
      const reason =
        code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
          ? CODEC_HELP_MSG
          : code === MediaError.MEDIA_ERR_NETWORK
            ? 'Could not read the audio file.'
            : 'Unable to decode this audio file. It may be corrupt or unsupported.';
      this.emitErrorOnce(reason);
    });

    this.bindMediaSession();
  }

  public setCallbacks(cb: Partial<AudioCallbacks>) {
    this.callbacks = cb;
  }

  private emitErrorOnce(message: string) {
    const now = Date.now();
    if (this.lastErrorKey === message && now - this.lastErrorAt < 2500) {
      return;
    }
    this.lastErrorKey = message;
    this.lastErrorAt = now;
    this.callbacks.onError?.(message);
  }

  private async getDesktopCaps(): Promise<DesktopAudioCaps | null> {
    if (!this.isDesktop) return null;
    if (!this.capsPromise) {
      this.capsPromise = fetch('/api/desktop/audio/caps', { cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json()) as DesktopAudioCaps;
        })
        .catch(() => null);
    }
    return this.capsPromise;
  }

  private async ensureDesktopMediaId(track: Track): Promise<string | null> {
    if (!this.isDesktop) return null;
    if (track.desktopMediaId) return track.desktopMediaId;
    const cached = this.mediaIdCache.get(track.id);
    if (cached) return cached;
    if (!track.fileBlob) return null;

    try {
      const res = await fetch('/api/desktop/cache-audio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Beats-Filename': encodeURIComponent(track.fileName || 'audio.mp3'),
        },
        body: track.fileBlob,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { id?: string };
      if (data.id) {
        this.mediaIdCache.set(track.id, data.id);
        return data.id;
      }
    } catch {
      // Fall back cleanly to blob URL
    }
    return null;
  }

  private isExternalHttpUrl(url: string): boolean {
    if (!url || url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('/')) return false;
    try {
      const parsed = new URL(url, window.location.href);
      return parsed.origin !== window.location.origin;
    } catch {
      return false;
    }
  }

  private async ensureAudioGraph(attachSource = true) {
    // On desktop WebKitGTK, avoid hijacking <audio> via createMediaElementSource because
    // WebKitGTK's GStreamer sink frequently mutes or errors out when routed through Web Audio.
    if (this.isDesktop) return;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.context) {
        this.context = new AudioCtx();
      }
      if (this.context.state === 'suspended') {
        try {
          await this.context.resume();
        } catch {
          // Autoplay or platform audio policy kept context suspended
        }
      }

      if (!attachSource || this.sourceNode || this.context.state !== 'running') {
        return;
      }

      this.sourceNode = this.context.createMediaElementSource(this.audio);
      this.dspGraph = new DeepFieldDspGraph(this.context, this.dspSettings);
      this.soundFxGraph = new SoundEffectsDspGraph(this.context, this.soundEffects);
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;
      this.gainNode = this.context.createGain();
      this.gainNode.gain.value = this.isMuted ? 0 : this.baseVolume;

      this.sourceNode.connect(this.dspGraph.input);
      this.dspGraph.output.connect(this.soundFxGraph.input);
      this.soundFxGraph.output.connect(this.gainNode);
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.context.destination);

      this.freqBuffer = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.timeBuffer = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    } catch {
      // Fallback cleanly to plain HTMLAudioElement playback
    }
  }

  private stopNativePolling() {
    if (this.nativePollTimer !== null) {
      window.clearInterval(this.nativePollTimer);
      this.nativePollTimer = null;
    }
  }

  private async stopNativeBackend() {
    this.stopNativePolling();
    const wasNative = this.useNativeBackend || Boolean(this.nativeActiveId);
    this.useNativeBackend = false;
    this.nativePlaying = false;
    this.nativeActiveId = null;
    if (wasNative && this.isDesktop) {
      try {
        await fetch('/api/desktop/audio/stop', { method: 'POST' });
      } catch {
        // Ignore shutdown errors
      }
    }
  }

  private startNativePolling(seq: number) {
    this.stopNativePolling();
    this.nativePollTimer = window.setInterval(async () => {
      if (seq !== this.loadSeq || !this.useNativeBackend) {
        this.stopNativePolling();
        return;
      }
      try {
        const res = await fetch('/api/desktop/audio/status', { cache: 'no-store' });
        if (!res.ok) return;
        const st = (await res.json()) as DesktopAudioStatus;
        if (seq !== this.loadSeq || !this.useNativeBackend) return;

        if (st.error) {
          this.stopNativePolling();
          this.nativePlaying = false;
          this.callbacks.onPlayStateChange?.(false);
          this.updateMediaSessionPlaybackState('paused');
          this.emitErrorOnce(st.error || CODEC_HELP_MSG);
          return;
        }

        if (st.duration > 0) this.nativeDuration = st.duration;
        this.nativePosition = st.position || 0;
        const wasPlaying = this.nativePlaying;
        this.nativePlaying = Boolean(st.playing);

        if (wasPlaying !== this.nativePlaying) {
          this.callbacks.onPlayStateChange?.(this.nativePlaying);
          this.updateMediaSessionPlaybackState(this.nativePlaying ? 'playing' : 'paused');
        }
        this.callbacks.onTimeUpdate?.(this.nativePosition, this.nativeDuration);

        if (st.ended) {
          this.stopNativePolling();
          this.nativePlaying = false;
          this.callbacks.onPlayStateChange?.(false);
          this.callbacks.onEnded?.();
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 250);
  }

  private async tryHtmlAudioSource(
    src: string,
    startAtSec: number,
    autoPlay: boolean,
    seq: number
  ): Promise<{ ok: boolean; errorName?: string }> {
    this.suppressHtmlAudioErrors = true;
    try {
      if (this.isExternalHttpUrl(src)) {
        this.audio.crossOrigin = 'anonymous';
      } else {
        this.audio.removeAttribute('crossorigin');
      }

      const fullTarget = src.startsWith('/') ? `${window.location.origin}${src}` : src;
      if (this.audio.src !== fullTarget) {
        this.audio.src = src;
        this.audio.load();
      }
      this.audio.playbackRate = this.playbackRate;

      if (startAtSec > 0) {
        const applySeek = () => {
          if (seq !== this.loadSeq) return;
          if (Number.isFinite(this.audio.duration) && startAtSec < this.audio.duration) {
            this.audio.currentTime = startAtSec;
          }
        };
        if (this.audio.readyState >= 1) applySeek();
        else this.audio.addEventListener('loadedmetadata', applySeek, { once: true });
      }

      this.applyVolumeImmediate();
      if (!autoPlay) {
        this.suppressHtmlAudioErrors = false;
        return { ok: true };
      }

      await this.ensureAudioGraph(!this.isExternalHttpUrl(src));
      this.applyVolumeImmediate();

      if (this.crossfadeSec > 0 && this.gainNode && this.context && this.context.state === 'running') {
        const now = this.context.currentTime;
        const target = this.isMuted ? 0 : this.baseVolume;
        this.gainNode.gain.cancelScheduledValues(now);
        this.gainNode.gain.setValueAtTime(0.01, now);
        this.gainNode.gain.linearRampToValueAtTime(target, now + Math.min(this.crossfadeSec, 2.5));
      }

      await this.audio.play();
      if (seq !== this.loadSeq) return { ok: false, errorName: 'AbortError' };

      this.suppressHtmlAudioErrors = false;
      return { ok: true };
    } catch (err) {
      this.suppressHtmlAudioErrors = false;
      const name = (err as DOMException | undefined)?.name || 'Error';
      return { ok: false, errorName: name };
    }
  }

  private async tryNativeBackendLoad(
    mediaId: string,
    track: Track,
    startAtSec: number,
    autoPlay: boolean,
    seq: number
  ): Promise<boolean> {
    if (!this.isDesktop) return false;
    try {
      this.audio.pause();
      this.suppressHtmlAudioErrors = true;
      this.audio.removeAttribute('src');
      this.audio.load();
      this.suppressHtmlAudioErrors = false;

      const res = await fetch('/api/desktop/audio/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: mediaId,
          startSec: startAtSec,
          volume: this.baseVolume,
          muted: this.isMuted,
          rate: this.playbackRate,
          autoPlay,
          dsp: this.dspSettings,
        }),
      });
      if (!res.ok || seq !== this.loadSeq) return false;

      this.useNativeBackend = true;
      this.nativeActiveId = mediaId;
      this.nativeDuration = track.duration || 0;
      this.nativePosition = startAtSec;
      this.nativePlaying = autoPlay;

      this.callbacks.onTimeUpdate?.(this.nativePosition, this.nativeDuration);
      this.callbacks.onPlayStateChange?.(autoPlay);
      this.updateMediaSessionPlaybackState(autoPlay ? 'playing' : 'paused');
      this.startNativePolling(seq);
      return true;
    } catch {
      return false;
    }
  }

  public async loadAndPlay(track: Track, startAtSec = 0, autoPlay = true): Promise<boolean> {
    const seq = ++this.loadSeq;
    this.activeTrack = track;
    this.pendingFallbackResolver = null;
    this.lastErrorKey = '';

    if (!track.audioUrl && !track.fileBlob && !track.desktopMediaId) {
      this.emitErrorOnce(`"${track.title}" has no accessible audio file. Re-import the folder to play it.`);
      return false;
    }

    this.updateMediaSessionMetadata(track);
    await this.stopNativeBackend();
    if (seq !== this.loadSeq) return false;

    const caps = await this.getDesktopCaps();
    if (seq !== this.loadSeq) return false;

    // On Ubuntu desktop, register the file with the local HTTP 206 media server so
    // GStreamer/WebKitGTK never chokes on IndexedDB blob: URLs or mislabeled extensions.
    let mediaId: string | null = null;
    if (this.isDesktop && caps?.available) {
      mediaId = await this.ensureDesktopMediaId(track);
      if (seq !== this.loadSeq) return false;
    }

    // Tier 1 (Desktop with native DSP): Play directly via mpv (exact lavfi M/S DeepField 3D)
    // or GStreamer (live equalizer-nbands + stereo + audioecho) so DeepField 3D & EQ work locally!
    if (this.isDesktop && mediaId && caps?.nativeBackend) {
      const nativeOk = await this.tryNativeBackendLoad(mediaId, track, startAtSec, autoPlay, seq);
      if (seq !== this.loadSeq) return false;
      if (nativeOk) return true;
    }

    const primarySrc = mediaId ? `/api/desktop/media/${encodeURIComponent(mediaId)}` : track.audioUrl;
    if (primarySrc) {
      const first = await this.tryHtmlAudioSource(primarySrc, startAtSec, autoPlay, seq);
      if (seq !== this.loadSeq) return false;
      if (first.ok) return true;
      if (first.errorName === 'AbortError') return false;
      if (first.errorName === 'NotAllowedError') {
        this.callbacks.onPlayStateChange?.(false);
        this.emitErrorOnce('Click Play to start audio playback.');
        return false;
      }
    }

    // Tier 2 (Desktop): Transcode to universal 16-bit PCM WAV via ffmpeg / gst-launch-1.0
    if (this.isDesktop && mediaId && caps?.canTranscodeWav) {
      const wavSrc = `/api/desktop/media/${encodeURIComponent(mediaId)}?format=wav`;
      const wavAttempt = await this.tryHtmlAudioSource(wavSrc, startAtSec, autoPlay, seq);
      if (seq !== this.loadSeq) return false;
      if (wavAttempt.ok) return true;
      if (wavAttempt.errorName === 'AbortError') return false;
    }

    // Tier 4: Final clean fallback — if primary desktop URL failed, try original blob URL once
    if (mediaId && track.audioUrl && track.audioUrl !== primarySrc) {
      const blobAttempt = await this.tryHtmlAudioSource(track.audioUrl, startAtSec, autoPlay, seq);
      if (seq !== this.loadSeq) return false;
      if (blobAttempt.ok) return true;
    }

    this.callbacks.onPlayStateChange?.(false);
    this.emitErrorOnce(CODEC_HELP_MSG);
    return false;
  }

  public async play(): Promise<boolean> {
    if (this.useNativeBackend) {
      try {
        await fetch('/api/desktop/audio/play', { method: 'POST' });
        this.nativePlaying = true;
        this.callbacks.onPlayStateChange?.(true);
        this.updateMediaSessionPlaybackState('playing');
        this.startNativePolling(this.loadSeq);
        return true;
      } catch {
        return false;
      }
    }

    if (!this.audio.src) {
      if (this.activeTrack) return this.loadAndPlay(this.activeTrack, 0, true);
      return false;
    }

    await this.ensureAudioGraph(!this.isExternalHttpUrl(this.audio.src));
    this.applyVolumeImmediate();
    try {
      this.suppressHtmlAudioErrors = true;
      await this.audio.play();
      this.suppressHtmlAudioErrors = false;
      return true;
    } catch (err) {
      this.suppressHtmlAudioErrors = false;
      const name = (err as DOMException | undefined)?.name;
      if (name === 'NotSupportedError' && this.activeTrack) {
        return this.loadAndPlay(this.activeTrack, this.audio.currentTime || 0, true);
      }
      this.callbacks.onPlayStateChange?.(false);
      if (name === 'NotAllowedError') {
        this.emitErrorOnce('Click Play to start audio playback.');
      } else if (name && name !== 'AbortError') {
        this.emitErrorOnce(CODEC_HELP_MSG);
      }
      return false;
    }
  }

  public pause() {
    if (this.useNativeBackend) {
      this.nativePlaying = false;
      this.callbacks.onPlayStateChange?.(false);
      this.updateMediaSessionPlaybackState('paused');
      void fetch('/api/desktop/audio/pause', { method: 'POST' }).catch(() => {});
      return;
    }
    this.audio.pause();
  }

  public stop() {
    this.loadSeq++;
    this.activeTrack = null;
    void this.stopNativeBackend();
    this.suppressHtmlAudioErrors = true;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.suppressHtmlAudioErrors = false;
    this.callbacks.onPlayStateChange?.(false);
    this.callbacks.onTimeUpdate?.(0, 0);
  }

  public seek(seconds: number) {
    if (this.useNativeBackend) {
      const clamped = Math.max(0, this.nativeDuration > 0 ? Math.min(seconds, this.nativeDuration) : seconds);
      this.nativePosition = clamped;
      this.callbacks.onTimeUpdate?.(clamped, this.nativeDuration);
      void fetch('/api/desktop/audio/seek', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds: clamped }),
      }).catch(() => {});
      return;
    }
    if (!this.audio.src) return;
    const clamped = Math.max(0, Number.isFinite(this.audio.duration) ? Math.min(seconds, this.audio.duration) : seconds);
    this.audio.currentTime = clamped;
    this.callbacks.onTimeUpdate?.(clamped, Number.isFinite(this.audio.duration) ? this.audio.duration : 0);
  }

  public setVolume(volume: number, muted: boolean) {
    this.baseVolume = Math.max(0, Math.min(1, volume));
    this.isMuted = muted;
    this.applyVolumeImmediate();
    if (this.useNativeBackend) {
      void fetch('/api/desktop/audio/volume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ volume: this.baseVolume, muted: this.isMuted }),
      }).catch(() => {});
    }
  }

  private applyVolumeImmediate() {
    const effective = this.isMuted ? 0 : this.baseVolume;
    if (this.gainNode && this.context && this.context.state === 'running' && this.sourceNode) {
      this.audio.volume = 1;
      this.audio.muted = false;
      this.gainNode.gain.setTargetAtTime(effective, this.context.currentTime, 0.02);
    } else {
      this.audio.volume = effective;
      this.audio.muted = this.isMuted;
    }
  }

  public setPlaybackRate(rate: number) {
    const clamped = Math.max(0.5, Math.min(2, rate));
    this.playbackRate = clamped;
    this.audio.playbackRate = clamped;
    if (this.useNativeBackend) {
      void fetch('/api/desktop/audio/rate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rate: clamped }),
      }).catch(() => {});
    }
  }

  public setCrossfade(seconds: number) {
    this.crossfadeSec = Math.max(0, Math.min(8, seconds));
  }

  public applyDspSettings(settings: AudioDspSettings) {
    this.dspSettings = sanitizeAudioDspSettings(settings);
    if (this.dspGraph && this.context) {
      this.dspGraph.applySettings(this.dspSettings);
    }
    if (this.isDesktop) {
      if (this.dspSyncTimer !== null) {
        window.clearTimeout(this.dspSyncTimer);
      }
      const payload = this.dspSettings;
      this.dspSyncTimer = window.setTimeout(() => {
        this.dspSyncTimer = null;
        void fetch('/api/desktop/audio/dsp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }, 60);
    }
  }

  public applySoundEffects(settings: SoundEffectsSettings) {
    this.soundEffects = sanitizeSoundEffectsSettings(settings);
    if (this.soundFxGraph && this.context) {
      this.soundFxGraph.applySettings(this.soundEffects);
    }
  }

  public scheduleSleepTimer(minutes: number | null, onTrigger?: () => void) {
    if (this.sleepTimerId !== null) {
      window.clearTimeout(this.sleepTimerId);
      this.sleepTimerId = null;
    }
    if (minutes && minutes > 0) {
      this.sleepTimerId = window.setTimeout(() => {
        this.pause();
        this.sleepTimerId = null;
        onTrigger?.();
      }, minutes * 60 * 1000);
    }
  }

  public getFrequencyData(): Uint8Array | null {
    if (!this.analyser || this.useNativeBackend) return null;
    this.analyser.getByteFrequencyData(this.freqBuffer);
    return this.freqBuffer;
  }

  public getWaveformData(): Uint8Array | null {
    if (!this.analyser || this.useNativeBackend) return null;
    this.analyser.getByteTimeDomainData(this.timeBuffer);
    return this.timeBuffer;
  }

  public isPaused(): boolean {
    if (this.useNativeBackend) return !this.nativePlaying;
    return this.audio.paused;
  }

  private bindMediaSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => this.callbacks.onMediaPlayPause?.(true));
      navigator.mediaSession.setActionHandler('pause', () => this.callbacks.onMediaPlayPause?.(false));
      navigator.mediaSession.setActionHandler('nexttrack', () => this.callbacks.onMediaNext?.());
      navigator.mediaSession.setActionHandler('previoustrack', () => this.callbacks.onMediaPrev?.());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') this.seek(details.seekTime);
      });
    } catch {
      // Some browsers restrict specific action handlers
    }
  }

  private updateMediaSessionMetadata(track: Track) {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') {
      return;
    }
    try {
      const artwork = track.artworkUrl
        ? [{ src: track.artworkUrl, sizes: '512x512', type: track.artworkMime || 'image/jpeg' }]
        : [{ src: '/icons/beats-512.png', sizes: '512x512', type: 'image/png' }];
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork,
      });
    } catch {
      // Ignore metadata API errors
    }
  }

  private updateMediaSessionPlaybackState(state: 'playing' | 'paused') {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // Ignore
    }
  }
}

export const audioEngine = new BeatsAudioEngine();
