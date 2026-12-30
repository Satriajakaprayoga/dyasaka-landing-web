"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { XIcon } from "./icons";

export type SnackbarTone = "error" | "info" | "success";

type SnackbarItem = {
  id: number;
  message: string;
  tone: SnackbarTone;
};

type SnackbarContextValue = {
  /** Show a short notification at the bottom of the admin panel. */
  showSnackbar: (message: string, tone?: SnackbarTone) => void;
};

const SnackbarContext = createContext<SnackbarContextValue | null>(null);

export function useSnackbar() {
  const ctx = useContext(SnackbarContext);
  if (!ctx) {
    throw new Error("useSnackbar harus dipakai di dalam SnackbarProvider");
  }
  return ctx;
}

const DURATION_MS = 4000;
const MAX_VISIBLE = 3;

/**
 * Small snackbar/toast layer for the admin panel. No external library:
 * a fixed stack at the bottom center, auto-dismissed after 4 seconds,
 * with a close button. Error items use `role="alert"`, others `status`.
 */
export default function SnackbarProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [items, setItems] = useState<SnackbarItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const remove = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showSnackbar = useCallback(
    (message: string, tone: SnackbarTone = "info") => {
      const id = ++nextId.current;
      setItems((prev) => [...prev.slice(-(MAX_VISIBLE - 1)), { id, message, tone }]);
      timers.current.set(
        id,
        setTimeout(() => remove(id), DURATION_MS),
      );
    },
    [remove],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  return (
    <SnackbarContext.Provider value={{ showSnackbar }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-100 flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-card px-3 py-2.5 text-sm shadow-lg ${
              item.tone === "error"
                ? "border-destructive/40 text-destructive"
                : "border-border text-foreground"
            }`}
          >
            <span className="min-w-0 flex-1">{item.message}</span>
            <button
              type="button"
              onClick={() => remove(item.id)}
              aria-label="Tutup notifikasi"
              className="-mr-1 mt-0.5 shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </SnackbarContext.Provider>
  );
}
