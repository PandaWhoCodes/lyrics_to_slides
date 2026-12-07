import { motion } from 'framer-motion';

export function LoadingSpinner({ size = 'md' }) {
  const sizes = {
    sm: 'w-6 h-6 border-2',
    md: 'w-11 h-11 border-[3px]',
    lg: 'w-14 h-14 border-4',
  };

  return (
    <div className="relative inline-flex items-center justify-center">
      <motion.div
        className={`${sizes[size]} border-[#252122] border-t-[#fc5702] rounded-full`}
        animate={{ rotate: 360 }}
        transition={{ duration: 0.85, repeat: Infinity, ease: 'linear' }}
      />
      <span className="absolute w-3 h-3 rounded-full bg-[#f1e044] border-2 border-[#252122]" />
    </div>
  );
}

export function LoadingOverlay({ message }) {
  return (
    <motion.div
      className="fixed inset-0 bg-[#252122]/70 backdrop-blur-[3px] flex items-center justify-center z-50 p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
    >
      <motion.div
        className="bg-[#f4f0ec] rounded-3xl border-2 border-[#252122] brutal-shadow-lg px-8 py-7 text-center max-w-md w-full"
        initial={{ scale: 0.92, y: 14 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="flex justify-center mb-4">
          <div className="w-16 h-16 rounded-full bg-[#f1e044] border-2 border-[#252122] brutal-shadow-sm flex items-center justify-center">
            <LoadingSpinner size="md" />
          </div>
        </div>
        <p className="font-ui text-[11px] uppercase tracking-[0.16em] font-bold text-[#6e686a] mb-1.5">
          Working on it
        </p>
        <motion.p
          key={message}
          className="text-[#252122] font-semibold text-base leading-snug"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {message}
        </motion.p>
      </motion.div>
    </motion.div>
  );
}
