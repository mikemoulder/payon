"use client";

export function PrintButton() {
  return <button type="button" className="button primary print-controls" onClick={() => window.print()}>Print or save as PDF</button>;
}
