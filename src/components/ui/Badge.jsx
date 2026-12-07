import { motion } from 'framer-motion';
import { cn } from '../../lib/utils';

export function Badge({ children, variant = 'default', className = '' }) {
  const variants = {
    default: 'bg-[#d7cdc5] text-[#252122] border-[#252122]',
    yellow: 'bg-[#f1e044] text-[#252122] border-[#252122]',
    sky: 'bg-[#91ceef] text-[#252122] border-[#252122]',
    info: 'bg-[#91ceef] text-[#252122] border-[#252122]',
    success: 'bg-[#25d572] text-[#252122] border-[#252122]',
    warning: 'bg-[#fc5702] text-[#fafafa] border-[#252122]',
    error: 'bg-[#fc5702] text-[#fafafa] border-[#252122]',
    pink: 'bg-[#f380e7] text-[#252122] border-[#252122]',
    dark: 'bg-[#252122] text-[#fafafa] border-[#252122]',
  };

  return (
    <motion.span
      className={cn(
        'inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-ui uppercase tracking-wider text-xs font-bold border-[1.5px]',
        variants[variant] || variants.default,
        className
      )}
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.span>
  );
}
