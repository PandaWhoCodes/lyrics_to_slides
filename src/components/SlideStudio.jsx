import { useEffect, useState } from 'react';
import { Reorder, useDragControls, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Copy,
  Trash2,
  Download,
  ChevronLeft,
  AlertCircle,
  GripVertical,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from './ui/Button';
import { SlideRenderer } from './SlideRenderer';

const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

function splitLyrics(lyrics) {
  if (!lyrics) return [];
  return lyrics
    .split('---SLIDE---')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Flatten per-song extractedSongs into a single ordered list of editable slides. */
function flattenSongs(songs) {
  const out = [];
  for (const song of songs || []) {
    if (!song.success) continue;
    const bodies = splitLyrics(song.lyrics);
    for (const body of bodies) {
      out.push({
        id: uid(),
        body,
        songTitle: song.title || song.songName || 'Untitled',
        songKey: song.songName || song.title || 'Untitled',
      });
    }
  }
  return out;
}

/**
 * Group the flat slides list back into songs by consecutive matching title.
 * Preserves cache metadata from the original song where we can match.
 */
function groupSlidesIntoSongs(slides, originalSongs) {
  const groups = [];
  let current = null;
  for (const slide of slides) {
    const key = (slide.songTitle || '').trim().toLowerCase();
    if (!current || current.key !== key) {
      const original = (originalSongs || []).find(
        (s) => s.songName === slide.songKey || s.title === slide.songTitle
      );
      current = {
        key,
        title: slide.songTitle || 'Untitled',
        songName: slide.songKey || slide.songTitle || 'Untitled',
        artist: original?.artist,
        bodies: [],
        fromCache: original?.fromCache,
        cachedId: original?.cachedId,
        originalUrl: original?.originalUrl,
      };
      groups.push(current);
    }
    current.bodies.push(slide.body);
  }
  return groups.map((g) => ({
    success: true,
    title: g.title,
    artist: g.artist,
    lyrics: g.bodies.join('\n---SLIDE---\n'),
    songName: g.songName,
    fromCache: g.fromCache,
    cachedId: g.cachedId,
    originalUrl: g.originalUrl,
  }));
}

/* ---------- Toolbar primitives ---------- */

function ToolbarButton({ onClick, icon: Icon, label, disabled, danger }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full font-ui text-xs uppercase tracking-wider font-bold transition-colors cursor-pointer ${
        disabled
          ? 'text-[#6e686a]/45 cursor-not-allowed'
          : danger
          ? 'text-[#252122] hover:bg-[#fc5702] hover:text-[#fafafa]'
          : 'text-[#252122] hover:bg-[#f1e044]'
      }`}
    >
      <Icon size={14} strokeWidth={2.5} />
      {label}
    </button>
  );
}

function ToolbarDivider() {
  return <span className="h-5 w-[1.5px] bg-[#d8cec6]" aria-hidden />;
}

function Kbd({ children }) {
  return (
    <span className="inline-flex items-center justify-center min-w-[1.5rem] h-[1.5rem] px-1.5 rounded-md border-[1.5px] border-[#252122] bg-white text-[#252122] text-[10px] font-bold shadow-[1px_2px_0_0_#252122] font-ui">
      {children}
    </span>
  );
}

/* ---------- Sidebar thumbnail row ---------- */

function ThumbnailItem({
  slide,
  index,
  total,
  selected,
  canDelete,
  onSelect,
  onDelete,
  onDuplicate,
}) {
  const dragControls = useDragControls();
  return (
    <Reorder.Item
      value={slide}
      dragListener={false}
      dragControls={dragControls}
      className="relative list-none"
      whileDrag={{ scale: 1.03, zIndex: 20, boxShadow: '0 20px 40px rgba(37,33,34,0.28)' }}
    >
      <div
        onClick={onSelect}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        className={`group relative flex items-center gap-2.5 pl-1.5 pr-2 py-1.5 rounded-xl cursor-pointer transition-all ${
          selected
            ? 'bg-[#f1e044]/45 ring-2 ring-[#252122]'
            : 'hover:bg-[#e8ded6]'
        }`}
      >
        {/* Slide number */}
        <span
          className={`w-6 text-right font-ui text-[11px] font-bold tabular-nums flex-shrink-0 ${
            selected ? 'text-[#252122]' : 'text-[#6e686a]'
          }`}
        >
          {String(index + 1).padStart(2, '0')}
        </span>

        {/* Thumbnail + overlay buttons */}
        <div className="flex-1 min-w-0 relative">
          <SlideRenderer
            title={slide.songTitle}
            body={slide.body}
            index={index}
            total={total}
            size="thumb"
            className={`rounded-lg transition-all ${
              selected
                ? 'ring-2 ring-[#252122] shadow-[2px_3px_0_0_#252122]'
                : 'ring-1 ring-[#252122]/25 group-hover:ring-[#252122]'
            }`}
          />

          {/* Drag handle */}
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              dragControls.start(e);
            }}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-1 left-1 p-1 rounded-md text-[#fafafa] bg-[#252122]/80 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition cursor-grab active:cursor-grabbing"
            title="Drag to reorder"
            aria-label={`Drag slide ${index + 1}`}
          >
            <GripVertical size={11} />
          </button>

          {/* Action buttons */}
          <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition z-10">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate();
              }}
              className="p-1 bg-[#252122]/85 hover:bg-[#91ceef] hover:text-[#252122] rounded-md text-[#fafafa] transition-colors cursor-pointer"
              title="Duplicate slide"
              aria-label={`Duplicate slide ${index + 1}`}
            >
              <Copy size={11} />
            </button>
            {canDelete && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                className="p-1 bg-[#252122]/85 hover:bg-[#fc5702] rounded-md text-[#fafafa] transition-colors cursor-pointer"
                title="Delete slide"
                aria-label={`Delete slide ${index + 1}`}
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>
      </div>
    </Reorder.Item>
  );
}

/* ---------- Main studio ---------- */

export function SlideStudio({
  songs,
  onDownload,
  onBack,
  loading,
  onReselect,
  onManualInput,
  onRemove,
}) {
  const [slides, setSlides] = useState(() => flattenSongs(songs));
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    if (!selectedId && slides.length > 0) setSelectedId(slides[0].id);
    if (selectedId && !slides.some((s) => s.id === selectedId) && slides.length > 0) {
      setSelectedId(slides[0].id);
    }
  }, [slides, selectedId]);

  useEffect(() => {
    setSlides((prev) => {
      const fresh = flattenSongs(songs);
      const used = new Set();
      return fresh.map((f) => {
        const match = prev.find(
          (p) => !used.has(p.id) && p.body === f.body && p.songTitle === f.songTitle
        );
        if (match) {
          used.add(match.id);
          return match;
        }
        return f;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songs]);

  const selectedIdx = slides.findIndex((s) => s.id === selectedId);
  const current = selectedIdx >= 0 ? slides[selectedIdx] : null;
  const total = slides.length;
  const failedSongs = (songs || []).filter((s) => !s.success);

  /* ---- mutations ---- */

  const updateCurrent = (patch) => {
    if (!current) return;
    setSlides((prev) => prev.map((s) => (s.id === current.id ? { ...s, ...patch } : s)));
  };

  const addSlide = () => {
    const afterIdx = selectedIdx >= 0 ? selectedIdx : total - 1;
    const template = slides[afterIdx];
    const newSlide = {
      id: uid(),
      body: '',
      songTitle: template?.songTitle || 'Untitled',
      songKey: template?.songKey || 'Untitled',
    };
    setSlides((prev) => [...prev.slice(0, afterIdx + 1), newSlide, ...prev.slice(afterIdx + 1)]);
    setSelectedId(newSlide.id);
  };

  const duplicateSelected = () => {
    if (!current) return;
    duplicateSlideById(current.id);
  };

  const duplicateSlideById = (id) => {
    const source = slides.find((s) => s.id === id);
    if (!source) return;
    const copy = { ...source, id: uid() };
    setSlides((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
    });
    setSelectedId(copy.id);
  };

  const deleteSelected = () => {
    if (!current || total <= 1) return;
    deleteSlideById(current.id);
  };

  const deleteSlideById = (id) => {
    if (total <= 1) return;
    const idx = slides.findIndex((s) => s.id === id);
    if (idx < 0) return;
    const nextSelectId = slides[idx + 1]?.id || slides[idx - 1]?.id || null;
    setSlides((prev) => prev.filter((s) => s.id !== id));
    if (selectedId === id) setSelectedId(nextSelectId);
  };

  const reorder = (newList) => setSlides(newList);

  /* ---- keyboard shortcuts ---- */

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const meta = e.metaKey || e.ctrlKey;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = slides[Math.min(selectedIdx + 1, total - 1)];
        if (next) setSelectedId(next.id);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = slides[Math.max(selectedIdx - 1, 0)];
        if (prev) setSelectedId(prev.id);
      } else if (meta && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        duplicateSelected();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (meta) {
          e.preventDefault();
          deleteSelected();
        }
      } else if (meta && e.key === 'Enter') {
        e.preventDefault();
        addSlide();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides, selectedIdx, total]);

  const handleDownloadClick = () => {
    const grouped = groupSlidesIntoSongs(slides, songs);
    onDownload(grouped);
  };

  return (
    <div className="fixed inset-0 bg-[#f4f0ec] text-[#252122] flex flex-col z-10">
      {/* Top Studio Header */}
      <header className="flex items-center justify-between px-4 sm:px-6 h-16 border-b-2 border-[#252122] bg-[#f2e9e2] flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-full border-2 border-[#252122] bg-white hover:bg-[#f1e044] flex items-center justify-center text-[#252122] brutal-shadow-sm brutal-press-sm cursor-pointer"
            aria-label="Back"
            title="Back"
          >
            <ChevronLeft size={18} strokeWidth={2.5} />
          </button>

          <div className="h-6 w-[1.5px] bg-[#d8cec6]" aria-hidden />

          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl tracking-wide text-[#252122] leading-none">
              SLIDE STUDIO
            </h1>
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#91ceef] border-[1.5px] border-[#252122] font-ui text-[11px] font-bold uppercase tracking-wider text-[#252122]">
              {total} slide{total !== 1 ? 's' : ''}
            </span>
          </div>
        </div>

        <Button onClick={handleDownloadClick} disabled={loading || total === 0} size="sm">
          <Download size={15} strokeWidth={2.5} />
          Download PPTX
        </Button>
      </header>

      {/* Failed songs banner */}
      {failedSongs.length > 0 && (
        <div className="bg-[#fc5702]/12 border-b-2 border-[#252122] px-5 py-3 flex-shrink-0">
          <div className="flex items-start gap-3 text-sm max-w-6xl mx-auto">
            <AlertCircle size={17} className="text-[#fc5702] mt-0.5 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-[#252122] font-bold text-xs uppercase font-ui tracking-wider mb-1.5">
                Couldn&apos;t extract lyrics for {failedSongs.length} song
                {failedSongs.length !== 1 ? 's' : ''}
              </p>
              <div className="flex flex-col gap-1.5">
                {failedSongs.map((s) => (
                  <div
                    key={s.songName}
                    className="flex flex-wrap items-center gap-2 text-xs bg-white rounded-xl px-3 py-1.5 border-[1.5px] border-[#252122]"
                  >
                    <span className="text-[#252122] font-bold truncate flex-1">{s.songName}</span>
                    <button
                      onClick={() => onReselect(s.songName)}
                      className="px-2.5 py-0.5 rounded-full bg-[#91ceef] border border-[#252122] font-ui font-bold uppercase text-[10px] tracking-wider hover:bg-[#f1e044] transition-colors cursor-pointer"
                    >
                      Try another source
                    </button>
                    <button
                      onClick={() => onManualInput(s.songName)}
                      className="px-2.5 py-0.5 rounded-full bg-[#f4f0ec] border border-[#252122] font-ui font-bold uppercase text-[10px] tracking-wider hover:bg-[#f1e044] transition-colors cursor-pointer"
                    >
                      Paste manually
                    </button>
                    <button
                      onClick={() => onRemove(s.songName)}
                      className="px-2.5 py-0.5 rounded-full bg-white border border-[#252122] font-ui font-bold uppercase text-[10px] tracking-wider hover:bg-[#fc5702] hover:text-white transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Body: sidebar + main */}
      <div className="flex-1 flex min-h-0">
        {/* Left thumbnail rail */}
        <aside className="w-64 sm:w-72 border-r-2 border-[#252122] bg-[#f2e9e2] flex flex-col min-h-0 flex-shrink-0">
          <div className="px-4 h-12 border-b border-[#d8cec6] flex items-center justify-between flex-shrink-0">
            <span className="font-ui text-[11px] font-bold text-[#252122]/75 uppercase tracking-[0.16em]">
              Slides · Drag to reorder
            </span>
            <button
              onClick={addSlide}
              className="w-7 h-7 rounded-full bg-[#f1e044] border-[1.5px] border-[#252122] flex items-center justify-center text-[#252122] hover:bg-[#252122] hover:text-[#f1e044] transition-colors cursor-pointer"
              title="Add slide (⌘↵)"
              aria-label="Add slide"
            >
              <Plus size={14} strokeWidth={2.5} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto py-2.5 px-2">
            {total === 0 ? (
              <p className="text-center text-xs font-medium text-[#6e686a] py-8">
                No slides. Click + to add one.
              </p>
            ) : (
              <Reorder.Group
                axis="y"
                values={slides}
                onReorder={reorder}
                className="flex flex-col gap-1.5"
              >
                <AnimatePresence initial={false}>
                  {slides.map((slide, i) => (
                    <ThumbnailItem
                      key={slide.id}
                      slide={slide}
                      index={i}
                      total={total}
                      selected={slide.id === selectedId}
                      canDelete={total > 1}
                      onSelect={() => setSelectedId(slide.id)}
                      onDelete={() => deleteSlideById(slide.id)}
                      onDuplicate={() => duplicateSlideById(slide.id)}
                    />
                  ))}
                </AnimatePresence>
              </Reorder.Group>
            )}
          </div>
        </aside>

        {/* Main canvas */}
        <main className="flex-1 overflow-y-auto min-w-0 bg-[#f4f0ec]">
          <div className="max-w-5xl mx-auto px-6 md:px-10 py-8 md:py-12">
            {current ? (
              <>
                {/* Editable 16:9 PPTX slide surface */}
                <div
                  className="group/slide relative w-full rounded-2xl border-2 border-[#252122] brutal-shadow-lg bg-black overflow-hidden"
                  style={{ aspectRatio: '16 / 9' }}
                >
                  {/* Editable Song Title */}
                  <input
                    type="text"
                    value={current.songTitle}
                    onChange={(e) => updateCurrent({ songTitle: e.target.value })}
                    placeholder="Song title"
                    spellCheck={false}
                    className="absolute top-4 md:top-6 left-8 right-8 bg-transparent text-center uppercase tracking-[0.2em] font-medium text-white/60 text-sm md:text-base outline-none focus:text-white hover:text-white/80 placeholder-white/25 rounded transition-colors font-sans"
                  />

                  {/* Editable Slide Lyrics */}
                  <textarea
                    value={current.body}
                    onChange={(e) => updateCurrent({ body: e.target.value })}
                    placeholder="Type lyrics for this slide…"
                    spellCheck={false}
                    className="absolute inset-0 pt-14 md:pt-20 pb-12 px-6 md:px-12 bg-transparent text-center whitespace-pre-line leading-relaxed text-white text-2xl md:text-4xl font-medium outline-none resize-none placeholder-white/25 tracking-tight font-sans"
                  />

                  {/* Slide Counter */}
                  <div className="absolute bottom-3 right-5 text-white/45 text-xs md:text-sm font-medium pointer-events-none tabular-nums tracking-wide font-sans">
                    {selectedIdx + 1} / {total}
                  </div>
                </div>

                {/* Floating Pill Toolbar + Shortcuts */}
                <div className="flex items-center justify-between mt-7 gap-4 flex-wrap">
                  <div className="inline-flex items-center rounded-full bg-white border-2 border-[#252122] brutal-shadow-sm p-1 gap-1">
                    <ToolbarButton onClick={addSlide} label="Add" icon={Plus} />
                    <ToolbarDivider />
                    <ToolbarButton onClick={duplicateSelected} label="Duplicate" icon={Copy} />
                    <ToolbarDivider />
                    <ToolbarButton
                      onClick={deleteSelected}
                      label="Delete"
                      icon={Trash2}
                      disabled={total <= 1}
                      danger
                    />
                  </div>

                  <div className="text-xs font-semibold text-[#6e686a] hidden lg:flex items-center gap-1.5">
                    <Kbd>↑</Kbd>
                    <Kbd>↓</Kbd>
                    <span>navigate</span>
                    <span className="mx-1.5 text-[#d8cec6]">·</span>
                    <Kbd>⌘</Kbd>
                    <Kbd>↵</Kbd>
                    <span>add</span>
                    <span className="mx-1.5 text-[#d8cec6]">·</span>
                    <Kbd>⌘</Kbd>
                    <Kbd>D</Kbd>
                    <span>duplicate</span>
                    <span className="mx-1.5 text-[#d8cec6]">·</span>
                    <Kbd>⌘</Kbd>
                    <Kbd>⌫</Kbd>
                    <span>delete</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-center py-24 text-[#6e686a]">
                <Sparkles className="mx-auto mb-3 text-[#252122]" size={32} />
                <p className="font-semibold">No slides yet. Click + in the sidebar to add one.</p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
