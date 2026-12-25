"use client";

import { useEffect } from "react";

const LONG = 26;

// On a phone, tables of three or more columns are shown as a card for each row (see globals.css).
// This writes each column's heading on its cells, so every value in a card says what it is.
export function TableCards() {
  useEffect(() => {
    const label = () => {
      for (const table of document.querySelectorAll<HTMLTableElement>("main table")) {
        const heads = [...(table.tHead?.rows[0]?.cells ?? [])].map((h) => h.textContent?.trim() ?? "");
        if (heads.length < 3) continue;
        for (const body of table.tBodies) for (const row of body.rows) {
          let column = 0;
          for (const cell of row.cells) {
            // A cell across several columns speaks for itself.
            const head = cell.colSpan > 1 ? "" : heads[column] ?? "";
            column += cell.colSpan;
            if (cell.dataset.label !== head) cell.dataset.label = head;
            const wide = (cell.textContent?.trim().length ?? 0) > LONG || !!cell.querySelector("form, input:not([type=checkbox]), select, .btn");
            if (("wide" in cell.dataset) !== wide) { if (wide) cell.dataset.wide = ""; else delete cell.dataset.wide; }
          }
        }
      }
    };
    label();
    let waiting = 0;
    const seen = new MutationObserver(() => { waiting ||= requestAnimationFrame(() => { waiting = 0; label(); }); });
    seen.observe(document.getElementById("main") ?? document.body, { childList: true, subtree: true });
    return () => { seen.disconnect(); cancelAnimationFrame(waiting); };
  }, []);
  return null;
}
