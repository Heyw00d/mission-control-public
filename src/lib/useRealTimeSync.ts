import { useEffect, useRef } from 'react';

export function useRealTimeSync(callback: () => void, intervalMs: number = 30000) {
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const callbackRef = useRef(callback);

  // Update callback ref when it changes
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    // Set up polling interval
    intervalRef.current = setInterval(() => {
      callbackRef.current();
    }, intervalMs);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [intervalMs]);

  // Return a function to manually trigger sync
  return {
    triggerSync: () => callbackRef.current(),
    stopSync: () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }
  };
}