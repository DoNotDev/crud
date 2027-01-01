import { useState } from 'react';

interface NumberDraft {
  text: string;
  value: number | null;
}

/** What {@link useNumberDraft} returns. */
export interface UseNumberDraftReturn {
  /** Text the input shows */
  text: string;
  /** Records what was typed and the value reported for it */
  type: (text: string, reported: number | null) => void;
  /** Ends the edit: the input shows the formatted value again */
  end: () => void;
}

/**
 * Text of a number input. While someone types, the text stays as typed (`1.`,
 * `12.50`), as long as the value is still the one reported for it; otherwise (blur,
 * form reset, value set elsewhere) it is the formatted value.
 *
 * @param value - The field's value
 * @param format - Its text when nobody is typing
 * @returns The text to show and the handlers of the input
 */
export function useNumberDraft(
  value: number | null | undefined,
  format: (value: number) => string
): UseNumberDraftReturn {
  const [draft, setDraft] = useState<NumberDraft | null>(null);
  const current = value == null || Number.isNaN(value) ? null : value;
  const formatted = current === null ? '' : format(current);
  return {
    text: draft && draft.value === current ? draft.text : formatted,
    type: (text, reported) => setDraft({ text, value: reported }),
    end: () => setDraft(null),
  };
}
