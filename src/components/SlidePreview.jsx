import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Save, CheckCircle, Pencil, Check } from 'lucide-react';
import { Button } from './ui/Button';

function splitIntoSlides(lyrics) {
  if (!lyrics) return [];
  return lyrics
    .split('---SLIDE---')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function joinSlides(slides) {
  return slides.join('\n---SLIDE---\n');
}

const backdrop = { hidden: { opacity: 0 }, visible: { opacity: 1 } };
const modal = {
  hidden: { opacity: 0, scale: 0.95, y: 10 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
  },
  exit: { opacity: 0, scale: 0.96, transition: { duration: 0.14 } },
};

export function SlidePreview({
  isOpen,
  onClose,
  title,
  lyrics,
  startIndex = 0,
  onLyricsChange,
  onSave,
  saveState = 'idle',
  saveLabel,
}) {
  const slides = useMemo(() => splitIntoSlides(lyrics), [lyrics]);
  const [index, setIndex] = useState(startIndex);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (isOpen) {
      const safe = Math.max(
        0,
        Math.min(startIndex, Math.max(0, splitIntoSlides(lyrics).length - 1))
      );
      setIndex(safe);
      setEditing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, lyrics, startIndex]);

  useEffect(() => {
    if (!isOpen || editing) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, slides.length - 1));
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, editing, slides.length, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [isOpen]);

  const total = slides.length;
  const current = slides[index] || '';
  const canEdit = typeof onLyricsChange === 'function';

  const enterEdit = () => {
    setDraft(current);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setDraft('');
  };

  const applyEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === current) {
      cancelEdit();
      return;
    }
    const next = slides.map((s, i) => (i === index ? trimmed : s));
    onLyricsChange(joinSlides(next));
    setEditing(false);
    setDraft('');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 bg-[#252122]/70 flex items-center justify-center z-50 p-4 backdrop-blur-[3px]"
          variants={backdrop}
          initial="hidden"
          animate="visible"
          exit="hidden"
          onClick={editing ? undefined : onClose}
        >
          <motion.div
            className="bg-[#f4f0ec] rounded-3xl border-2 border-[#252122] brutal-shadow-lg w-full max-w-5xl flex flex-col max-h-[92vh] overflow-hidden"
            variants={modal}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b-2 border-[#252122] bg-[#f2e9e2]">
              <div className="min-w-0">
                <h2 className="font-display text-2xl text-[#252122] line-clamp-1 leading-tight">
                  {title}
                </h2>
                <p className="font-ui text-xs uppercase tracking-wider font-bold text-[#6e686a] mt-0.5">
                  {editing
                    ? `Editing slide ${index + 1} of ${total}`
                    : `Slide preview · ${total} slide${total !== 1 ? 's' : ''}`}
                </p>
              </div>
              <button
                onClick={editing ? cancelEdit : onClose}
                aria-label={editing ? 'Cancel edit' : 'Close preview'}
                className="close-spin w-10 h-10 rounded-full border-2 border-[#252122] bg-white hover:bg-[#f1e044] flex items-center justify-center text-[#252122] flex-shrink-0 cursor-pointer"
              >
                <X size={18} strokeWidth={2.5} />
              </button>
            </div>

            {/* Slide canvas */}
            <div className="p-6 bg-[#f4f0ec] flex-1 overflow-y-auto">
              {total === 0 ? (
                <div className="text-center text-[#6e686a] font-semibold py-16">
                  No slides to preview.
                </div>
              ) : (
                <div className="relative">
                  <div
                    className="relative w-full rounded-2xl border-2 border-[#252122] brutal-shadow overflow-hidden bg-black"
                    style={{ aspectRatio: '16 / 9' }}
                  >
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={`${index}-${editing ? 'edit' : 'view'}`}
                        initial={{ opacity: 0, x: editing ? 0 : 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: editing ? 0 : -16 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 flex flex-col"
                      >
                        <div className="pt-6 px-8 text-center">
                          <p className="text-white/70 text-sm md:text-base uppercase tracking-wider font-medium line-clamp-1 font-sans">
                            {title}
                          </p>
                        </div>

                        <div className="flex-1 flex items-center justify-center px-6 md:px-12 py-4">
                          {editing ? (
                            <textarea
                              autoFocus
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                  e.preventDefault();
                                  applyEdit();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelEdit();
                                }
                              }}
                              spellCheck={false}
                              className="w-full h-full bg-transparent text-white text-center whitespace-pre-line leading-relaxed text-xl md:text-3xl font-medium resize-none outline-none focus:ring-2 focus:ring-[#f1e044] rounded-md px-2 font-sans"
                              placeholder="Lyrics for this slide..."
                            />
                          ) : (
                            <div className="text-white text-center whitespace-pre-line leading-relaxed text-2xl md:text-4xl font-medium font-sans">
                              {current}
                            </div>
                          )}
                        </div>

                        <div className="absolute bottom-3 right-5 text-white/60 text-sm md:text-base font-medium font-sans">
                          {index + 1} / {total}
                        </div>

                        {!editing && canEdit && (
                          <button
                            onClick={enterEdit}
                            aria-label="Edit this slide"
                            title="Edit this slide"
                            className="absolute top-3 right-3 p-2 bg-white/15 hover:bg-[#f1e044] hover:text-[#252122] text-white rounded-full transition-colors cursor-pointer"
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  {!editing && total > 1 && (
                    <>
                      <button
                        onClick={() => setIndex((i) => Math.max(i - 1, 0))}
                        disabled={index === 0}
                        aria-label="Previous slide"
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white hover:bg-[#f1e044] border-2 border-[#252122] brutal-shadow-sm flex items-center justify-center text-[#252122] disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                      >
                        <ChevronLeft size={20} strokeWidth={2.5} />
                      </button>
                      <button
                        onClick={() => setIndex((i) => Math.min(i + 1, total - 1))}
                        disabled={index === total - 1}
                        aria-label="Next slide"
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white hover:bg-[#f1e044] border-2 border-[#252122] brutal-shadow-sm flex items-center justify-center text-[#252122] disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                      >
                        <ChevronRight size={20} strokeWidth={2.5} />
                      </button>
                    </>
                  )}

                  {!editing && total > 1 && (
                    <div className="flex justify-center gap-1.5 mt-4">
                      {slides.map((_, i) => (
                        <button
                          key={i}
                          onClick={() => setIndex(i)}
                          aria-label={`Go to slide ${i + 1}`}
                          className={`h-2.5 rounded-full border border-[#252122] transition-all cursor-pointer ${
                            i === index
                              ? 'bg-[#f1e044] w-7'
                              : 'bg-[#d7cdc5] hover:bg-[#91ceef] w-2.5'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t-2 border-[#252122] bg-[#f2e9e2]">
              <p className="font-ui text-xs font-semibold uppercase tracking-wider text-[#6e686a] hidden md:block">
                {editing
                  ? '⌘ / Ctrl + Enter to apply · Esc to cancel'
                  : 'Use ← → arrow keys · Esc to close'}
              </p>
              <div className="flex gap-3 ml-auto">
                {editing ? (
                  <>
                    <Button variant="secondary" onClick={cancelEdit} size="sm">
                      Cancel
                    </Button>
                    <Button
                      onClick={applyEdit}
                      size="sm"
                      disabled={!draft.trim() || draft.trim() === current}
                    >
                      <Check size={15} strokeWidth={2.5} /> Apply Edit
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="secondary" onClick={onClose} size="sm">
                      Close
                    </Button>
                    {onSave && (
                      <Button
                        onClick={onSave}
                        disabled={saveState === 'saving' || saveState === 'saved'}
                        size="sm"
                      >
                        {saveState === 'saved' ? (
                          <>
                            <CheckCircle size={15} strokeWidth={2.5} /> Saved
                          </>
                        ) : (
                          <>
                            <Save size={15} strokeWidth={2.5} />
                            {saveLabel || (saveState === 'saving' ? 'Saving…' : 'Save to Library')}
                          </>
                        )}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
