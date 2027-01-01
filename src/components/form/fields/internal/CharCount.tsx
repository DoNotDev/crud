import type { CSSProperties, ReactElement } from 'react';

const COUNT_STYLE: CSSProperties = {
  fontSize: 'var(--font-size-xs)',
  textAlign: 'end',
};

/** Share of the limit from which the counter warns. */
const WARNING_RATIO = 0.8;

function countColor(count: number, max: number): string {
  if (count > max) return 'var(--destructive)';
  if (count > max * WARNING_RATIO) return 'var(--warning)';
  return 'var(--muted-foreground)';
}

/** Props of {@link CharCount}. */
export interface CharCountProps {
  /** Id the input points to (`aria-describedby`) */
  id: string;
  /** Characters typed */
  count: number;
  /** Characters allowed */
  max: number;
}

/** "typed/allowed" counter under a text field: warns near the limit, red over it. */
export function CharCount({ id, count, max }: CharCountProps): ReactElement {
  return (
    <div id={id} style={{ ...COUNT_STYLE, color: countColor(count, max) }}>
      {count}/{max}
    </div>
  );
}
