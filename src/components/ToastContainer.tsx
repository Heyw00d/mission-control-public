"use client";

import { useState, useEffect, useCallback } from "react";

export interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

let toastCounter = 0;
let toastListeners: ((toast: Toast) => void)[] = [];

// Global toast functions
export const showToast = (toast: Omit<Toast, 'id'>) => {
  const id = `toast-${++toastCounter}`;
  const fullToast: Toast = { id, duration: 10000, ...toast };
  toastListeners.forEach(listener => listener(fullToast));
};

export const showSuccessToast = (message: string, action?: Toast['action']) => {
  showToast({ message, type: 'success', action });
};

export const showErrorToast = (message: string, action?: Toast['action']) => {
  showToast({ message, type: 'error', action });
};

export const showInfoToast = (message: string, action?: Toast['action']) => {
  showToast({ message, type: 'info', action });
};

export const showWarningToast = (message: string, action?: Toast['action']) => {
  showToast({ message, type: 'warning', action });
};

export function ToastContainer() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = useCallback((toast: Toast) => {
    setToasts(prev => [...prev, toast]);
    
    // Auto-remove after duration
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== toast.id));
    }, toast.duration);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  useEffect(() => {
    toastListeners.push(addToast);
    return () => {
      toastListeners = toastListeners.filter(l => l !== addToast);
    };
  }, [addToast]);

  const getToastStyles = (type: Toast['type']) => {
    switch (type) {
      case 'success':
        return 'bg-green-900/90 border-green-500/50 text-green-100';
      case 'error':
        return 'bg-red-900/90 border-red-500/50 text-red-100';
      case 'warning':
        return 'bg-yellow-900/90 border-yellow-500/50 text-yellow-100';
      case 'info':
      default:
        return 'bg-blue-900/90 border-blue-500/50 text-blue-100';
    }
  };

  const getToastIcon = (type: Toast['type']) => {
    switch (type) {
      case 'success': return '✅';
      case 'error': return '❌';
      case 'warning': return '⚠️';
      case 'info': return 'ℹ️';
      default: return '📌';
    }
  };

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 space-y-2 max-w-sm">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`${getToastStyles(toast.type)} border rounded-lg shadow-2xl backdrop-blur-sm animate-in slide-in-from-bottom-4 duration-300`}
        >
          <div className="p-4">
            <div className="flex items-start gap-3">
              <span className="text-lg flex-shrink-0 mt-0.5">
                {getToastIcon(toast.type)}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm leading-relaxed">
                  {toast.message}
                </p>
                {toast.action && (
                  <button
                    onClick={toast.action.onClick}
                    className="mt-2 px-3 py-1 bg-white/20 hover:bg-white/30 rounded text-xs font-medium transition-colors"
                  >
                    {toast.action.label}
                  </button>
                )}
              </div>
              <button
                onClick={() => removeToast(toast.id)}
                className="text-white/60 hover:text-white text-sm flex-shrink-0"
              >
                ✕
              </button>
            </div>
          </div>
          {/* Progress bar */}
          <div className="h-1 bg-white/20 rounded-b-lg overflow-hidden">
            <div 
              className="h-full bg-white/40 animate-[shrink_var(--duration,10s)_linear_forwards]"
              style={{ '--duration': `${toast.duration}ms` } as any}
            />
          </div>
        </div>
      ))}
      
      <style jsx>{`
        @keyframes shrink {
          from { width: 100%; }
          to { width: 0%; }
        }
      `}</style>
    </div>
  );
}