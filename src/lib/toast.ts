"use client";

import { useSyncExternalStore } from "react";

export type ToastAction = { label: string; onClick: () => void };
export type Toast = { id: number; message: string; kind: "info" | "error" | "success"; actions?: ToastAction[] };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function dismissToast(id: number) {
  if (!toasts.some((t) => t.id === id)) return;
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toast(message: string, kind: Toast["kind"] = "info", opts?: { actions?: ToastAction[]; duration?: number }) {
  const id = nextId++;
  const actions = opts?.actions?.length ? opts.actions : undefined;
  toasts = [...toasts, { id, message, kind, actions }];
  emit();
  // Düğmeli bildirim, basılabilsin diye daha uzun kalır
  setTimeout(() => dismissToast(id), opts?.duration ?? (actions ? 7000 : 3800));
  return id;
}

const EMPTY: Toast[] = [];

export function useToasts() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => toasts,
    () => EMPTY,
  );
}
