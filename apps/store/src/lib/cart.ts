"use client";
// From Hubit (github.com/mikemoulder/Hubit, MIT), without its agent.
// The cart holds only what was chosen. Every price is worked out by the server, so nothing here can change what is charged.
import { useSyncExternalStore } from "react";

export type CartLine = { id: string; size: string; qty: number };
export const MAX_QTY = 10;
const KEY = "tollmark.cart.v1";
const EMPTY: CartLine[] = [];
let lines: CartLine[] = EMPTY, loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try { const saved: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]"); lines = Array.isArray(saved) ? saved as CartLine[] : EMPTY; } catch { lines = EMPTY; }
}
function commit(next: CartLine[]) {
  lines = next;
  try { window.localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* A private window can refuse storage; the cart still works in this tab. */ }
  for (const listener of listeners) listener();
}
const same = (line: CartLine, id: string, size: string) => line.id === id && line.size === size;

export function addLine(id: string, size: string) {
  load();
  commit(lines.some((l) => same(l, id, size)) ? lines.map((l) => (same(l, id, size) ? { ...l, qty: Math.min(MAX_QTY, l.qty + 1) } : l)) : [...lines, { id, size, qty: 1 }]);
}
export function setQty(id: string, size: string, qty: number) {
  load();
  commit(qty <= 0 ? lines.filter((l) => !same(l, id, size)) : lines.map((l) => (same(l, id, size) ? { ...l, qty: Math.min(MAX_QTY, qty) } : l)));
}
export const clearCart = () => commit([]);
function getLines() { load(); return lines; }
function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => { if (event.key === KEY) { loaded = false; load(); listener(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}
export const useCart = () => useSyncExternalStore(subscribe, getLines, () => EMPTY);
