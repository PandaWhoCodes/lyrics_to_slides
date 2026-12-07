import { motion } from 'framer-motion';
import { Check } from 'lucide-react';

const steps = [
  { id: 'input', label: 'Songs' },
  { id: 'select', label: 'Sources' },
  { id: 'review', label: 'Slide Studio' },
];

export function ProgressSteps({ currentStep }) {
  const normalized = currentStep === 'reselect' ? 'select' : currentStep;
  const currentIndex = Math.max(0, steps.findIndex((s) => s.id === normalized));

  return (
    <nav aria-label="Progress" className="mb-8">
      <ol className="flex items-center justify-center gap-2 sm:gap-3">
        {steps.map((step, index) => {
          const isCompleted = index < currentIndex;
          const isCurrent = index === currentIndex;

          return (
            <li key={step.id} className="flex items-center gap-2 sm:gap-3">
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-2 text-xs font-ui uppercase tracking-wider font-bold transition-all ${
                  isCompleted
                    ? 'bg-[#25d572] text-[#252122] border-[#252122]'
                    : isCurrent
                    ? 'bg-[#f1e044] text-[#252122] border-[#252122] brutal-shadow-sm'
                    : 'bg-[#f2e9e2] text-[#6e686a] border-[#d8cec6]'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${
                    isCompleted
                      ? 'bg-[#252122] text-[#25d572]'
                      : isCurrent
                      ? 'bg-[#252122] text-[#f1e044]'
                      : 'bg-[#d7cdc5] text-[#252122]/70'
                  }`}
                >
                  {isCompleted ? (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 450, damping: 20 }}
                    >
                      <Check size={12} strokeWidth={3} />
                    </motion.span>
                  ) : (
                    index + 1
                  )}
                </span>
                <span>{step.label}</span>
              </div>

              {index < steps.length - 1 && (
                <span
                  className={`w-6 sm:w-10 h-[2px] rounded-full transition-colors ${
                    isCompleted ? 'bg-[#252122]' : 'bg-[#d8cec6]'
                  }`}
                  aria-hidden
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
