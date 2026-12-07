import { forwardRef } from 'react';
import { cn } from '../../lib/utils';

export const Input = forwardRef(function Input({ className = '', ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        'w-full px-4 py-3 min-h-[48px] text-[15px] font-medium text-[#252122] bg-white',
        'border-2 border-[#252122] rounded-xl outline-none',
        'transition-all duration-150 ease-out',
        'focus:bg-[#fffef8] focus:shadow-[3px_3px_0_0_#252122] focus:-translate-x-[1px] focus:-translate-y-[1px]',
        'placeholder:text-[#6e686a]/70 placeholder:font-normal',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        className
      )}
      {...props}
    />
  );
});

export const Textarea = forwardRef(function Textarea({ className = '', ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'w-full px-4 py-3 text-[15px] font-medium text-[#252122] bg-white',
        'border-2 border-[#252122] rounded-xl outline-none resize-y',
        'transition-all duration-150 ease-out',
        'focus:bg-[#fffef8] focus:shadow-[3px_3px_0_0_#252122]',
        'placeholder:text-[#6e686a]/70 placeholder:font-normal',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        className
      )}
      {...props}
    />
  );
});
