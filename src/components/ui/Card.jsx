import { cn } from '../../lib/utils';

export function Card({ children, className = '', hover = true, ...props }) {
  return (
    <div
      className={cn(
        'bg-white rounded-2xl border-2 border-[#252122] p-5',
        hover && 'cursor-pointer brutal-shadow-sm brutal-press-sm hover:bg-[#fffdf6]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '' }) {
  return <div className={cn('mb-1.5', className)}>{children}</div>;
}

export function CardTitle({ children, className = '' }) {
  return (
    <h3 className={cn('text-base font-bold text-[#252122] leading-snug', className)}>
      {children}
    </h3>
  );
}

export function CardContent({ children, className = '' }) {
  return (
    <div className={cn('text-sm text-[#252122]/70 font-medium leading-relaxed', className)}>
      {children}
    </div>
  );
}
