import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

// Bundle weight regression: a list page's first load must not carry form controls or
// react-hook-form just to resolve reference labels or to show the filters. The scan follows
// the relative STATIC imports of a file (dynamic `import()` and `import type` are skipped,
// they add nothing to the entry chunk) and reports every file importing react-hook-form.

const SRC = resolve(__dirname, '../..');
const STATIC_IMPORT = /^(?:import|export)\s+(?!type\b)[^;]*?from\s+'([^']+)'/gm;

function resolveRelative(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier);
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(
    existsSync
  );
}

/** Files (relative to src) in the static import graph of `entry` that import react-hook-form. */
function reactHookFormImporters(entry: string): string[] {
  const seen = new Set<string>();
  const importers: string[] = [];
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const [, specifier] of source.matchAll(STATIC_IMPORT)) {
      if (specifier === 'react-hook-form') {
        importers.push(file.slice(SRC.length + 1));
      } else if (specifier.startsWith('.')) {
        const next = resolveRelative(file, specifier);
        if (next) visit(next);
      }
    }
  };
  visit(resolve(SRC, entry));
  return importers;
}

describe('static imports carry no react-hook-form', () => {
  it('useReferenceResolver (reference labels need no form control)', () => {
    expect(reactHookFormImporters('hooks/useReferenceResolver.ts')).toEqual([]);
  });

  it('EntityFilters (the filters and their Filters button)', () => {
    expect(reactHookFormImporters('components/EntityFilters.tsx')).toEqual([]);
  });
});
