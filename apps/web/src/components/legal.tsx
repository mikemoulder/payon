import Link from "next/link";
import type { ReactNode } from "react";
import { DevnetChip } from "./brand";
import { ThemeToggle } from "./theme-toggle";

export const contactEmail = "mike.moulder.dev@gmail.com";

/** The terms and privacy pages: the docs layout without a table of contents. */
export function LegalPage({ title, updated, lead, children }: { title: string; updated: string; lead: string; children: ReactNode }) {
  return <>
    <header className="sitebar">
      <Link href="/business" className="wordmark">PayOn</Link>
      <span className="sitebar__end"><Link href="/docs" className="text-link">Docs</Link><DevnetChip /><ThemeToggle /></span>
    </header>
    <main className="docs-body legal">
      <header className="docs-head">
        <p className="overline">Last updated {updated}</p>
        <h1>{title}</h1>
        <p className="docs-lead">{lead}</p>
      </header>
      {children}
      <section>
        <h2>Contact</h2>
        <p>Questions, deletion requests or reports: <a className="text-link" href={"mailto:" + contactEmail}>{contactEmail}</a>.</p>
      </section>
      <p className="hint"><Link className="text-link" href="/terms">Terms</Link> · <Link className="text-link" href="/privacy">Privacy</Link></p>
    </main>
  </>;
}
