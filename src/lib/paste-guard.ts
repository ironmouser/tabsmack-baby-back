import type React from "react";

/**
 * Enforces plain-text-only pasting into single-line or textarea inputs:
 * blocks pasted files/images, strips line breaks & invisible Unicode, and
 * inserts at the cursor while respecting maxLength.
 */
export function handlePlainTextPaste(params: {
  event: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>;
  currentValue: string;
  maxLength: number;
  onChange: (nextValue: string) => void;
  onNonTextRejected: () => void;
}): void {
  const { event, currentValue, maxLength, onChange, onNonTextRejected } = params;
  const clipboard = event.clipboardData;
  if (!clipboard) return;

  const hasFile =
    clipboard.files.length > 0 ||
    Array.from(clipboard.items ?? []).some((item) => item.kind === "file");

  if (hasFile) {
    event.preventDefault();
    onNonTextRejected();
    return;
  }

  const plain = clipboard.getData("text/plain");
  if (!plain) {
    event.preventDefault();
    onNonTextRejected();
    return;
  }

  event.preventDefault();
  const sanitized = plain
    .replace(/[\u200B-\u200D\uFEFF\u202A-\u202E]/g, "")
    .replace(/\r?\n/g, " ");

  const target = event.currentTarget;
  const start = target.selectionStart ?? currentValue.length;
  const end = target.selectionEnd ?? currentValue.length;

  const next = (
    currentValue.slice(0, start) +
    sanitized +
    currentValue.slice(end)
  ).slice(0, maxLength);

  onChange(next);
}
