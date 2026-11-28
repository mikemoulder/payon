"use client";
import { useEffect, useState } from "react";
import { adoptHandoff } from "@/components/auth";

/** Where the Android app opens the website: it switches this browser to the app's account first. */
export default function Handoff() {
  const [error, setError] = useState("");
  useEffect(() => {
    const fragment = window.location.hash;
    // The code is single use: drop it from the address bar and history straight away.
    window.history.replaceState(null, "", window.location.pathname);
    adoptHandoff(fragment).then(({ next }) => window.location.replace(next), (cause: Error) => setError(cause.message));
  }, []);
  return <main className="docs-body legal">
    {error ? <><h1>Could not open your store</h1><p role="alert" className="notice error">{error}</p><p><a className="text-link" href="/dashboard">Sign in on the website instead</a></p></>
      : <p role="status" className="auth-loading"><span className="spinner" aria-hidden="true" />Opening your store…</p>}
  </main>;
}
