import React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("bg-white rounded-[24px] border border-stone-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden transition-all", className)} {...props} />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("px-6 py-5 sm:px-8 sm:py-6 border-b border-stone-50", className)} {...props} />
  );
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3 className={cn("text-xl font-display font-bold text-[#3F5961] tracking-tight", className)} {...props} />
  );
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("p-6 sm:p-8", className)} {...props} />
  );
}

export function Button({
  className, variant = 'primary', size = 'md', ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger',
  size?: 'sm' | 'md' | 'lg'
}) {
  const baseStyles = "inline-flex items-center justify-center rounded-full font-medium transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]";
  const variants = {
    primary: "bg-[#7EACB5] text-white hover:bg-[#6f9ca5] hover:shadow-md hover:shadow-[#7EACB5]/30 focus:ring-[#7EACB5]",
    secondary: "bg-stone-100 text-[#3F5961] hover:bg-stone-200 focus:ring-stone-500",
    outline: "border border-[#7EACB5] bg-white text-[#7EACB5] hover:border-[#7EACB5] hover:bg-[#D7EAED]/70 focus:ring-[#7EACB5]",
    ghost: "bg-transparent text-stone-700 hover:bg-[#D7EAED]/70 hover:text-[#7EACB5] focus:ring-[#7EACB5]",
    danger: "bg-red-50 text-red-600 hover:bg-red-100 focus:ring-red-500",
  };
  const sizes = {
    sm: "h-8 px-4 text-xs",
    md: "h-10 px-5 py-2 text-sm",
    lg: "h-12 px-8 py-3 text-base",
  };

  return (
    <button
      className={cn(baseStyles, variants[variant], sizes[size], className)}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-11 w-full rounded-2xl border border-stone-200 bg-white px-4 py-2 text-sm placeholder:text-stone-400 focus:outline-none focus:ring-4 focus:ring-[#7EACB5]/10 focus:border-[#7EACB5] transition-all disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export function Label({ className, children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-stone-700", className)}
      {...props}
    >
      {children}
    </label>
  );
}

export function Switch({ checked, onChange, className }: { checked: boolean, onChange: (checked: boolean) => void, className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7EACB5] focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-[#7EACB5]" : "bg-stone-200",
        className
      )}
    >
      <span
        data-state={checked ? "checked" : "unchecked"}
        className={cn(
          "pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ease-in-out",
          checked ? "translate-x-5" : "translate-x-0"
        )}
      />
    </button>
  );
}

export function Slider({ value, onChange, className }: { value: number, onChange: (val: number) => void, className?: string }) {
  return (
    <input
      type="range"
      min="0"
      max="100"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={cn("w-full h-2 bg-stone-100 rounded-lg appearance-none cursor-pointer accent-[#7EACB5] hover:accent-[#6f9ca5] transition-all", className)}
    />
  );
}

export function Badge({ className, variant = 'default', children }: { className?: string, variant?: 'default' | 'success' | 'warning' | 'danger', children: React.ReactNode }) {
  const variants = {
    default: "bg-stone-100 text-stone-700 border border-stone-200/60",
    success: "bg-emerald-50 text-emerald-700 border border-emerald-200/60",
    warning: "bg-[#D7EAED]/60 text-[#3F5961] border border-[#7EACB5]/30",
    danger: "bg-red-50 text-red-700 border border-red-200/60",
  };
  return (
    <span className={cn("inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold tracking-wide uppercase", variants[variant], className)}>
      {children}
    </span>
  );
}
