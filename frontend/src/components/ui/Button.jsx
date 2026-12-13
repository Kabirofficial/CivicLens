import { cn } from "../../lib/utils";

export default function Button({
  className,
  variant = "primary",
  size = "md",
  isLoading = false,
  children,
  ...props
}) {
  const variants = {
    primary:
      "bg-[#006DB7] hover:bg-[#094A7A] text-white shadow-sm hover:shadow transition-all",
    secondary:
      "bg-[#094A7A] hover:bg-[#063559] text-white shadow-sm transition-all",
    outline:
      "bg-white border border-slate-300 text-slate-700 hover:border-[#006DB7] hover:text-[#006DB7] hover:bg-blue-50/40 transition-all",
    ghost:
      "bg-transparent hover:bg-slate-100 text-slate-700 transition-colors",
    danger:
      "bg-red-600 hover:bg-red-700 text-white shadow-sm transition-all",
  };

  const sizes = {
    sm: "px-3.5 py-2 text-xs font-semibold rounded-lg",
    md: "px-5 py-2.5 text-sm font-semibold rounded-xl",
    lg: "px-6 py-3.5 text-base font-semibold rounded-xl",
  };

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 focus:outline-none focus:ring-2 focus:ring-[#006DB7]/30",
        variants[variant],
        sizes[size],
        className
      )}
      disabled={isLoading || props.disabled}
      {...props}
    >
      {isLoading && (
        <svg
          className="animate-spin h-4 w-4 text-current shrink-0"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          />
        </svg>
      )}
      {children}
    </button>
  );
}
