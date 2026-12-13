import { useState, useCallback, useMemo, useRef } from "react";
import { X, CheckCircle2, AlertCircle, Info } from "lucide-react";
import { ToastContext } from "./toast-context";

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const seqRef = useRef(0);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const addToast = useCallback(
    (type, message) => {
      const id = ++seqRef.current;
      setToasts((prev) => [...prev, { id, type, message }]);
      setTimeout(() => {
        removeToast(id);
      }, 3500);
    },
    [removeToast]
  );

  const contextValue = useMemo(
    () => ({
      toast: {
        success: (message) => addToast("success", message),
        error: (message) => addToast("error", message),
        info: (message) => addToast("info", message),
      },
    }),
    [addToast]
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <ToastItem key={t.id} {...t} onClose={() => removeToast(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ type, message, onClose }) {
  const styles = {
    success: "border-l-emerald-600",
    error: "border-l-red-600",
    info: "border-l-[#005EA2]",
  };

  const icons = {
    success: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
    error: <AlertCircle className="w-4 h-4 text-red-600" />,
    info: <Info className="w-4 h-4 text-[#005EA2]" />,
  };

  return (
    <div
      className={`pointer-events-auto min-w-[280px] max-w-sm bg-white border border-slate-200 border-l-4 ${styles[type]} px-4 py-3 rounded-lg shadow-md flex items-start gap-3`}
    >
      <div className="mt-0.5 shrink-0">{icons[type]}</div>
      <p className="flex-1 text-sm font-medium text-slate-800">{message}</p>
      <button
        onClick={onClose}
        className="text-slate-400 hover:text-slate-600 transition-colors"
        aria-label="Close notification"
      >
        <X size={15} />
      </button>
    </div>
  );
}
