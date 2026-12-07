/**
 * SlideRenderer — pure 16:9 PPTX-style slide rendering.
 * Black background, white text, song title top, slide number bottom-right.
 * No state, no interactivity. Wrap in your own container for sizing.
 *
 * Props:
 *   title: song title shown at top
 *   body: slide body text (supports newlines via whitespace-pre-line)
 *   index, total: for the "N / M" indicator (optional)
 *   size: 'lg' (default) | 'sm' | 'thumb' — tunes typography
 *   className, style: forwarded to the root
 */
export function SlideRenderer({
  title,
  body,
  index,
  total,
  size = 'lg',
  className = '',
  style,
}) {
  const typography = {
    lg: {
      title: 'text-sm md:text-base',
      body: 'text-2xl md:text-4xl',
      number: 'text-sm md:text-base',
      pad: 'pt-6 px-8',
      contentPad: 'px-6 md:px-12',
    },
    sm: {
      title: 'text-xs md:text-sm',
      body: 'text-base md:text-xl',
      number: 'text-xs md:text-sm',
      pad: 'pt-4 px-4',
      contentPad: 'px-4',
    },
    thumb: {
      title: 'text-[8px] md:text-[9px]',
      body: 'text-[10px] md:text-[11px]',
      number: 'text-[8px] md:text-[9px]',
      pad: 'pt-1.5 px-2',
      contentPad: 'px-2',
    },
  }[size];

  return (
    <div
      className={`relative w-full bg-black overflow-hidden ${className}`}
      style={{ aspectRatio: '16 / 9', ...style }}
    >
      {/* Song title (top) */}
      <div className={`absolute top-0 left-0 right-0 text-center ${typography.pad}`}>
        <p className={`text-white/70 uppercase tracking-wider font-medium line-clamp-1 ${typography.title}`}>
          {title || '\u00a0'}
        </p>
      </div>

      {/* Body (center) */}
      <div className={`absolute inset-0 flex items-center justify-center ${typography.contentPad}`}>
        <div
          className={`text-white text-center whitespace-pre-line leading-relaxed font-medium ${typography.body} ${
            size === 'thumb' ? 'line-clamp-5' : ''
          }`}
        >
          {body || <span className="text-white/40 italic">Empty slide</span>}
        </div>
      </div>

      {/* Slide number (bottom-right) */}
      {typeof index === 'number' && typeof total === 'number' && total > 0 && (
        <div className={`absolute bottom-1.5 right-3 text-white/50 font-medium ${typography.number}`}>
          {index + 1} / {total}
        </div>
      )}
    </div>
  );
}
