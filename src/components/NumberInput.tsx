"use client";

import React, { useEffect, useState } from "react";
import { resolveNumericBlur, sanitizeDigitsDraft } from "@/lib/number-input";

interface NumberInputProps {
  value: number;
  onChange: (value: number) => void;
  fallback: number;
  min?: number;
  max?: number;
  className?: string;
  required?: boolean;
  id?: string;
  "aria-label"?: string;
}

export function NumberInput({
  value,
  onChange,
  fallback,
  min,
  max,
  className,
  required,
  id,
  "aria-label": ariaLabel,
}: NumberInputProps) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { draft: nextDraft, parsed } = sanitizeDigitsDraft(e.target.value);
    setDraft(nextDraft);
    if (parsed !== null && (min === undefined || parsed >= min)) {
      const clamped = max !== undefined ? Math.min(max, parsed) : parsed;
      onChange(clamped);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const resolved = resolveNumericBlur(draft, fallback, min, max);
    setDraft(String(resolved));
    if (resolved !== value) {
      onChange(resolved);
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      className={className}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={handleChange}
      onBlur={handleBlur}
      required={required}
      aria-label={ariaLabel}
    />
  );
}
