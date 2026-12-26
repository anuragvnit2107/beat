import {
  Clock,
  Download,
  Eye,
  Music2,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LyricDocument, LyricLine, Track } from '../types/music';
import {
  findActiveLyricIndex,
  formatLrcTimestamp,
  parseLrc,
  serializeLrc,
} from '../utils/lrcParser';

interface LyricsPanelProps {
  track: Track | null;
  lyricDoc: LyricDocument | null;
  currentTime: number;
  fontSize: 'sm' | 'md' | 'lg';
  onClose: () => void;
  onSeek: (seconds: number) => void;
  onSaveLyrics: (trackId: string, doc: LyricDocument) => Promise<void>;
  onImportLrcFile: (track: Track, file: File) => Promise<void>;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const FONT_CLASS_MAP = {
  sm: { base: 'text-[13px]', active: 'text-[14px]' },
  md: { base: 'text-[14px]', active: 'text-[15.5px]' },
  lg: { base: 'text-[15.5px]', active: 'text-[17px]' },
};

export function LyricsPanel({
  track,
  lyricDoc,
  currentTime,
  fontSize,
  onClose,
  onSeek,
  onSaveLyrics,
  onImportLrcFile,
  onNotify,
}: LyricsPanelProps) {
  const [editing, setEditing] = useState(false);
  const [rawMode, setRawMode] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [draftLines, setDraftLines] = useState<LyricLine[]>([]);
  const [draftRaw, setDraftRaw] = useState('');
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset editor state when switching tracks
  useEffect(() => {
    setEditing(false);
    setPreviewMode(false);
    setDirty(false);
    setConfirmDiscard(false);
  }, [track?.id]);

  const activeIndex = useMemo(() => {
    if (!lyricDoc || !lyricDoc.isSynced) return -1;
    return findActiveLyricIndex(lyricDoc.lines, currentTime, lyricDoc.offsetMs);
  }, [lyricDoc, currentTime]);

  const previewActiveIndex = useMemo(() => {
    if (!previewMode) return -1;
    const lines = rawMode ? parseLrc(draftRaw).lines : draftLines;
    return findActiveLyricIndex(lines, currentTime, lyricDoc?.offsetMs || 0);
  }, [previewMode, rawMode, draftRaw, draftLines, currentTime, lyricDoc?.offsetMs]);

  useEffect(() => {
    if (!editing && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex, editing]);

  const enterEditor = () => {
    if (!track) {
      onNotify('Select a track first to edit lyrics.', 'info');
      return;
    }
    if (lyricDoc && lyricDoc.lines.length > 0) {
      setDraftLines(lyricDoc.lines.map((l) => ({ ...l })));
      setDraftRaw(lyricDoc.rawText || serializeLrc(lyricDoc.lines, { title: track.title, artist: track.artist }));
    } else {
      const initial: LyricLine[] = [
        { id: `edit-${Date.now()}-0`, timeMs: null, text: '' },
      ];
      setDraftLines(initial);
      setDraftRaw('');
    }
    setDirty(false);
    setPreviewMode(false);
    setEditing(true);
  };

  const requestCancelEdit = () => {
    if (dirty) {
      setConfirmDiscard(true);
    } else {
      setEditing(false);
      setPreviewMode(false);
    }
  };

  const handleSave = async () => {
    if (!track) return;
    let finalLines: LyricLine[];
    let finalRaw: string;
    let isSynced: boolean;
    let offsetMs = lyricDoc?.offsetMs || 0;

    if (rawMode) {
      const parsed = parseLrc(draftRaw);
      finalLines = parsed.lines;
      finalRaw = draftRaw;
      isSynced = parsed.isSynced;
      offsetMs = parsed.offsetMs;
    } else {
      const cleaned = draftLines.filter((l) => l.text.trim().length > 0);
      finalLines = cleaned.map((l, idx) => ({
        id: l.id || `lyr-${idx}-${l.timeMs ?? 'plain'}`,
        timeMs: l.timeMs,
        text: l.text.trim(),
      }));
      isSynced = finalLines.some((l) => l.timeMs !== null);
      finalRaw = serializeLrc(finalLines, {
        title: track.title,
        artist: track.artist,
        album: track.album,
        offsetMs,
      });
    }

    const doc: LyricDocument = {
      trackId: track.id,
      rawText: finalRaw,
      lines: finalLines,
      isSynced,
      isManual: true, // Protected from folder rescan overwrites
      offsetMs,
      sourceName: 'Manual editor',
      updatedAt: Date.now(),
    };

    await onSaveLyrics(track.id, doc);
    setDirty(false);
    setEditing(false);
    setPreviewMode(false);
    onNotify('Lyrics saved permanently.', 'success');
  };

  const handleExportLrc = () => {
    if (!track || !lyricDoc || lyricDoc.lines.length === 0) {
      onNotify('No lyrics available to export.', 'info');
      return;
    }
    const content = lyricDoc.rawText?.trim()
      ? lyricDoc.rawText
      : serializeLrc(lyricDoc.lines, {
          title: track.title,
          artist: track.artist,
          album: track.album,
          offsetMs: lyricDoc.offsetMs,
        });
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${track.title.replace(/[\\/:*?"<>|]/g, '_')}.lrc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Exported .lrc lyrics file.', 'success');
  };

  const handleStampLine = (index: number) => {
    const timeMs = Math.round(currentTime * 1000);
    setDraftLines((prev) =>
      prev.map((line, i) => (i === index ? { ...line, timeMs } : line))
    );
    setDirty(true);
  };

  const handleLineTextChange = (index: number, text: string) => {
    setDraftLines((prev) =>
      prev.map((line, i) => (i === index ? { ...line, text } : line))
    );
    setDirty(true);
  };

  const handleAddLine = () => {
    setDraftLines((prev) => [
      ...prev,
      { id: `edit-${Date.now()}-${prev.length}`, timeMs: null, text: '' },
    ]);
    setDirty(true);
  };

  const handleDeleteLine = (index: number) => {
    setDraftLines((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  };

  const sizes = FONT_CLASS_MAP[fontSize];
  const syncStatus = !track
    ? 'No track selected'
    : !lyricDoc || lyricDoc.lines.length === 0
      ? 'No lyrics'
      : lyricDoc.isSynced
        ? lyricDoc.isManual
          ? 'Synced · Custom'
          : 'Synced LRC'
        : lyricDoc.isManual
          ? 'Plain text · Custom'
          : 'Plain text';

  return (
    <aside
      aria-label="Synchronized lyrics panel"
      className="w-[300px] lg:w-[320px] shrink-0 h-full flex flex-col glass-panel border-y-0 border-r-0 rounded-none max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:shadow-2xl max-lg:bg-[var(--bg-surface-strong)]"
    >
      {/* Header matching mockup */}
      <div className="flex items-start justify-between px-4 pt-4 pb-3 border-b border-[var(--border-subtle)] gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Music2 size={16} className="text-[var(--text-primary)] shrink-0" aria-hidden="true" />
            <h2 className="text-[15px] font-bold text-[var(--text-primary)]">Lyrics</h2>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
            {track ? `${track.title} · ${syncStatus}` : syncStatus}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Close lyrics panel"
          aria-label="Close lyrics panel"
          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      {/* Hidden LRC import file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".lrc,.txt"
        className="sr-only"
        aria-label="Import LRC lyrics file"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && track) {
            await onImportLrcFile(track, file);
          } else if (file && !track) {
            onNotify('Select a track before importing lyrics.', 'info');
          }
        }}
      />

      {/* Body: Editor or Synced Display */}
      {editing ? (
        <div className="flex-1 flex flex-col min-h-0 px-3 py-3 gap-2">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  if (rawMode) {
                    const parsed = parseLrc(draftRaw);
                    setDraftLines(
                      parsed.lines.length > 0
                        ? parsed.lines
                        : [{ id: `edit-${Date.now()}`, timeMs: null, text: '' }]
                    );
                  }
                  setRawMode(false);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  !rawMode
                    ? 'bg-white dark:bg-[#222222] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Lines
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!rawMode && track) {
                    setDraftRaw(serializeLrc(draftLines, { title: track.title, artist: track.artist }));
                  }
                  setRawMode(true);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  rawMode
                    ? 'bg-white dark:bg-[#222222] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Raw LRC
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPreviewMode((p) => !p)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                previewMode
                  ? 'active-nav-item'
                  : 'text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Eye size={12} />
              <span>Preview</span>
            </button>
          </div>

          {confirmDiscard && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-700/50 text-[11.5px] text-amber-900 dark:text-amber-100">
              <p className="font-medium">Discard unsaved lyrics changes?</p>
              <div className="flex items-center gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDiscard(false);
                    setEditing(false);
                    setPreviewMode(false);
                    setDirty(false);
                  }}
                  className="px-2.5 py-1 rounded-md bg-amber-600 text-white font-semibold"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-600"
                >
                  Keep editing
                </button>
              </div>
            </div>
          )}

          {previewMode ? (
            <div className="flex-1 overflow-y-auto beats-scroll space-y-2 px-1 py-2">
              {(rawMode ? parseLrc(draftRaw).lines : draftLines).map((line, i) => (
                <div
                  key={`${line.id}-${i}`}
                  className={`px-3 py-1.5 rounded-full text-[13px] transition-all ${
                    i === previewActiveIndex
                      ? 'active-lyric-pill font-semibold'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {line.text || '...'}
                </div>
              ))}
            </div>
          ) : rawMode ? (
            <textarea
              value={draftRaw}
              onChange={(e) => {
                setDraftRaw(e.target.value);
                setDirty(true);
              }}
              placeholder="[00:05.00]Paste or write LRC lyrics here..."
              aria-label="Raw LRC lyrics editor"
              className="flex-1 w-full rounded-xl p-3 text-[12.5px] font-mono leading-relaxed bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[var(--text-primary)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/50"
            />
          ) : (
            <div className="flex-1 overflow-y-auto beats-scroll space-y-1.5 pr-1">
              {draftLines.map((line, idx) => (
                <div key={line.id} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStampLine(idx)}
                    title={`Stamp current playback time (${formatLrcTimestamp(currentTime)})`}
                    aria-label={`Stamp timestamp for line ${idx + 1}`}
                    className="shrink-0 w-[68px] h-8 px-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-strong)] text-[10.5px] font-mono tabular-nums text-[var(--text-secondary)] hover:text-accent hover:border-[var(--accent-border)] flex items-center justify-center gap-1"
                  >
                    <Clock size={10} />
                    <span>{line.timeMs !== null ? formatLrcTimestamp(line.timeMs / 1000) : 'Stamp'}</span>
                  </button>
                  <input
                    type="text"
                    value={line.text}
                    onChange={(e) => handleLineTextChange(idx, e.target.value)}
                    placeholder={`Lyric line ${idx + 1}`}
                    aria-label={`Lyric line ${idx + 1}`}
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteLine(idx)}
                    aria-label={`Delete lyric line ${idx + 1}`}
                    className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={handleAddLine}
                className="w-full py-1.5 mt-1 rounded-lg border border-dashed border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] flex items-center justify-center gap-1"
              >
                <Plus size={13} />
                <span>Add line</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={handleSave}
              className="accent-btn flex-1 py-2 px-3 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1.5"
            >
              <Save size={13} />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={requestCancelEdit}
              className="glass-btn py-2 px-3 rounded-full text-[12px] font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-3 py-4 beats-scroll">
            {!track ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 text-[var(--text-secondary)]">
                <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">No lyrics available</p>
                <p className="text-[12px] text-[var(--text-muted)] mt-1">
                  Play a song to view synchronized .LRC lyrics or add your own.
                </p>
              </div>
            ) : !lyricDoc || lyricDoc.lines.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <p className="text-[14px] font-semibold text-[var(--text-primary)]">No lyrics available</p>
                <p className="text-[12px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Add lyrics manually or import a timestamped .LRC file for this song.
                </p>
                <div className="flex flex-col gap-2 mt-4 w-full max-w-[190px]">
                  <button
                    type="button"
                    onClick={enterEditor}
                    className="accent-btn py-2 px-3 rounded-full text-[12px] font-semibold"
                  >
                    Add lyrics manually
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="glass-btn py-2 px-3 rounded-full text-[12px] font-semibold"
                  >
                    Import .LRC file
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 py-2">
                {lyricDoc.lines.map((line, idx) => {
                  const isActive = lyricDoc.isSynced && idx === activeIndex;
                  const isPast = lyricDoc.isSynced && activeIndex >= 0 && idx < activeIndex;
                  return (
                    <button
                      key={line.id}
                      ref={isActive ? activeLineRef : null}
                      type="button"
                      onClick={() => {
                        if (line.timeMs !== null) {
                          onSeek(Math.max(0, (line.timeMs - (lyricDoc.offsetMs || 0)) / 1000));
                        }
                      }}
                      className={`cursor-spotlight w-full text-left px-3.5 py-2 rounded-2xl transition-all duration-200 leading-snug focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                        isActive
                          ? `active-lyric-pill font-semibold shadow-xs ${sizes.active}`
                          : isPast
                            ? `text-[var(--text-muted)] hover:text-[var(--text-primary)] ${sizes.base}`
                            : `text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] ${sizes.base}`
                      } ${line.timeMs !== null ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {line.text}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Edit / Import / Export buttons matching mockup */}
          <div className="px-3 py-3 border-t border-[var(--border-subtle)] flex items-center gap-2">
            <button
              type="button"
              onClick={enterEditor}
              disabled={!track}
              className="glass-btn flex-1 py-1.5 px-2.5 rounded-full text-[11.5px] font-semibold flex items-center justify-center gap-1 disabled:opacity-45 whitespace-nowrap"
            >
              <Pencil size={12} />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!track) {
                  onNotify('Select a track first to import an .LRC file.', 'info');
                  return;
                }
                fileInputRef.current?.click();
              }}
              disabled={!track}
              className="glass-btn flex-1 py-1.5 px-2.5 rounded-full text-[11.5px] font-semibold flex items-center justify-center gap-1 disabled:opacity-45 whitespace-nowrap"
            >
              <Upload size={12} />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={handleExportLrc}
              disabled={!track || !lyricDoc || lyricDoc.lines.length === 0}
              className="glass-btn flex-1 py-1.5 px-2.5 rounded-full text-[11.5px] font-semibold flex items-center justify-center gap-1 disabled:opacity-45 whitespace-nowrap"
            >
              <Download size={12} />
              <span>Export</span>
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
