"use client";

import { useEffect, useRef, useState } from "react";
import { formatDate, parseDisplayDate } from "@/lib/dateFormat";

/** Date field that always shows วัน/เดือน/ปี. A native <input type="date">
 * renders in the device's locale — an English Windows PC shows MM/DD/YYYY —
 * and there's no attribute to force the order. So the visible box is plain
 * text in DD/MM/YYYY, and the 📅 button opens the browser's own calendar from
 * a hidden native input. `value`/`onChange` stay "YYYY-MM-DD" like before, and
 * `name` lives on the hidden input so FormData still sees the ISO value. */
export default function DateInput({
  value,
  onChange,
  className = "",
  required,
  disabled,
  min,
  max,
  name,
  id,
  title,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  min?: string;
  max?: string;
  name?: string;
  id?: string;
  title?: string;
}) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(formatDate(value));

  // Follow outside changes (e.g. a "today" reset or snap-to-Monday).
  useEffect(() => {
    setText(formatDate(value));
  }, [value]);

  function inRange(iso: string) {
    return (!min || iso >= min) && (!max || iso <= max);
  }

  function handleType(raw: string) {
    // Typing digits only fills in the slashes; typed slashes are kept as-is.
    let next = raw;
    if (!raw.includes("/")) {
      const digits = raw.replace(/\D/g, "").slice(0, 8);
      next = digits.length > 4 ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}` : digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
    }
    setText(next);
    const iso = parseDisplayDate(next);
    if (iso && inRange(iso) && iso !== value) onChange(iso);
    else if (next === "" && !required && value !== "") onChange("");
  }

  function openCalendar() {
    const picker = pickerRef.current;
    if (!picker || disabled) return;
    try {
      picker.showPicker();
    } catch {
      picker.focus();
      picker.click();
    }
  }

  return (
    <span className="relative inline-flex items-center">
      <input
        type="text"
        inputMode="numeric"
        placeholder="วว/ดด/ปปปป"
        autoComplete="off"
        id={id}
        title={title}
        value={text}
        required={required}
        disabled={disabled}
        onChange={(e) => handleType(e.target.value)}
        // Leaving a half-typed date restores the last real one instead of keeping junk.
        onBlur={() => setText(formatDate(value))}
        className={`${className} ${/(^|\s)w-/.test(className) ? "" : "w-[9.5rem]"} pr-9 tabular-nums`}
      />
      <button
        type="button"
        onClick={openCalendar}
        disabled={disabled}
        aria-label="เลือกวันที่จากปฏิทิน"
        className="absolute right-1 grid h-7 w-7 place-items-center rounded-md text-base text-gray-500 hover:bg-gray-100 disabled:opacity-40"
      >
        📅
      </button>
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden
        name={name}
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="pointer-events-none absolute bottom-0 right-0 h-px w-px opacity-0"
      />
    </span>
  );
}
