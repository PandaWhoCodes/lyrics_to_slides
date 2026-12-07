import { cn } from '../../lib/utils';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  ...props
}) {
  const baseStyles =
    'group font-ui uppercase tracking-[0.03em] font-semibold rounded-full inline-flex items-center justify-center gap-2 cursor-pointer select-none disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#252122]';

  const variants = {
    primary:
      'bg-[#f1e044] text-[#252122] border-2 border-[#252122] brutal-shadow brutal-press',
    dark:
      'bg-[#252122] text-[#fafafa] border-2 border-[#252122] brutal-shadow-dark hover:bg-[#2a2627] transition-all duration-200',
    secondary:
      'bg-white text-[#252122] border-2 border-[#252122] brutal-shadow-sm brutal-press-sm',
    sky:
      'bg-[#91ceef] text-[#252122] border-2 border-[#252122] brutal-shadow-sm brutal-press-sm',
    danger:
      'bg-[#fc5702] text-[#fafafa] border-2 border-[#252122] brutal-shadow-sm brutal-press-sm',
    ghost:
      'bg-transparent text-[#252122] border-2 border-transparent hover:bg-[#e9dfd7] hover:border-[#252122]/15 transition-colors duration-150',
  };

  const sizes = {
    sm: 'px-4 py-2 text-xs min-h-[36px]',
    md: 'px-6 py-2.5 text-sm min-h-[44px]',
    lg: 'px-8 py-3.5 text-sm md:text-base min-h-[52px]',
  };

  return (
    <button
      className={cn(baseStyles, variants[variant] || variants.primary, sizes[size], className)}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  );
}
