"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";

// A password box with a button to show what was typed, which saves wrong tries on a phone keyboard.
export function PasswordField({ hint, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor="password">Password</label>
      <div className="input-icon">
        <Icon name="lock" size={19} />
        <input id="password" name="password" type={shown ? "text" : "password"} autoCapitalize="none" spellCheck={false} aria-describedby={hint ? "password-hint" : undefined} {...props} />
        <button type="button" className="reveal" onClick={() => setShown((s) => !s)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown}>
          <Icon name={shown ? "eyeoff" : "eye"} size={20} />
        </button>
      </div>
      {hint && <span className="hint" id="password-hint">{hint}</span>}
    </div>
  );
}
