"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark";

/** Switches the light and dark themes. The choice is kept under the homepage's key, so the site and the app agree. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => { setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"); }, []);
  const next: Theme = theme === "light" ? "dark" : "light";
  return <button type="button" className="theme-toggle" aria-pressed={theme === "light"}
    aria-label={`Switch to ${next} theme`} onClick={() => {
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("payon-theme", next); } catch { /* The choice lasts for this page only. */ }
      setTheme(next);
    }}>
    {theme === "light"
      ? <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="10" cy="10" r="3.6" /><path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M4.2 15.8l1.4-1.4M14.4 5.6l1.4-1.4" strokeLinecap="round" /></svg>
      : <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M16.5 12.3A7 7 0 0 1 7.7 3.5 7 7 0 1 0 16.5 12.3Z" strokeLinejoin="round" /></svg>}
  </button>;
}
