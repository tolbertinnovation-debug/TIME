"use client";

import { useLayoutEffect, type RefObject } from "react";

// Keeps a message box as tall as its words, and small again once they are sent.
export function useGrow(field: RefObject<HTMLTextAreaElement | null>, text: string, max = 160) {
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "";
    if (text) el.style.height = `${Math.min(el.scrollHeight, max)}px`;
  }, [field, text, max]);
}
