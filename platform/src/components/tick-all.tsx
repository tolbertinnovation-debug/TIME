"use client";

import { useEffect, useRef, useState } from "react";

const boxesOf = (form: string) => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${form}"][name="ids"]`)];

// A checkbox that ticks or unticks every checkbox of one form.
export function TickAll({ form, label }: { form: string; label: string }) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const update = () => {
      const all = boxesOf(form);
      const ticked = all.filter((b) => b.checked).length;
      if (ref.current) {
        ref.current.checked = all.length > 0 && ticked === all.length;
        ref.current.indeterminate = ticked > 0 && ticked < all.length;
      }
    };
    update();
    document.addEventListener("change", update);
    return () => document.removeEventListener("change", update);
  }, [form]);

  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      onChange={(e) => {
        for (const b of boxesOf(form)) b.checked = e.currentTarget.checked;
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}

// How many classes are ticked, next to the buttons.
export function TickedCount({ form }: { form: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const update = () => setN(boxesOf(form).filter((b) => b.checked).length);
    update();
    document.addEventListener("change", update);
    return () => document.removeEventListener("change", update);
  }, [form]);
  return <span className="muted" aria-live="polite">{n === 0 ? "No classes ticked" : `${n} ${n === 1 ? "class" : "classes"} ticked`}</span>;
}
