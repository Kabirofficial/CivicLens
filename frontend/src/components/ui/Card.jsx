import { cn } from "../../lib/utils";

export default function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        "bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.05),0_12px_28px_-12px_rgba(0,109,183,0.08)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
