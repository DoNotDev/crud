import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/** `packages/features/crud/src` */
const SRC = resolve(__dirname, '..');

/** What a page that only displays values needs: nothing here may reach an editor. */
const DISPLAY_ENTRY_POINTS = [
  'components/DisplayFieldRenderer.tsx',
  'fieldTypeRegistry.ts',
  'FieldRegistry.ts',
  'registerBuiltinFieldTypes.tsx',
  'lazyFieldEditors.ts',
];

const EXTENSIONS = ['.ts', '.tsx', '/index.ts', '/index.tsx'];

/** Value (not type-only) module specifiers of a source file, `import()` excluded. */
function staticSpecifiers(source: string): string[] {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const specifiers: string[] = [];
  const statement =
    /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?\s*from\s*)?['"]([^'"]+)['"]/g;
  for (const [, typeOnly, specifier] of code.matchAll(statement)) {
    if (!typeOnly && specifier) specifiers.push(specifier);
  }
  return specifiers;
}

function resolveRelative(from: string, specifier: string): string {
  const base = resolve(dirname(from), specifier);
  const found = [base, ...EXTENSIONS.map((ext) => base + ext)].find(
    (candidate) => /\.tsx?$/.test(candidate) && existsSync(candidate)
  );
  if (!found) throw new Error(`Cannot resolve "${specifier}" from ${from}`);
  return found;
}

/** Every module statically reachable from `entries` inside src, and the packages they import. */
function staticGraph(entries: string[]) {
  const modules = new Set<string>();
  const packages = new Set<string>();
  const queue = entries.map((entry) => join(SRC, entry));
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (modules.has(file)) continue;
    modules.add(file);
    for (const specifier of staticSpecifiers(readFileSync(file, 'utf8'))) {
      if (specifier.startsWith('.'))
        queue.push(resolveRelative(file, specifier));
      else packages.add(specifier);
    }
  }
  return {
    modules: [...modules].map((file) => relative(SRC, file)),
    packages: [...packages],
  };
}

describe('displaying values imports no editor', () => {
  const { modules, packages } = staticGraph(DISPLAY_ENTRY_POINTS);

  it('scans the display entry points and their sources', () => {
    expect(modules).toEqual(
      expect.arrayContaining([
        ...DISPLAY_ENTRY_POINTS,
        'components/DisplayThumbnail.tsx',
      ])
    );
  });

  it('does not import react-hook-form', () => {
    expect(
      packages.filter((name) => name.startsWith('react-hook-form'))
    ).toEqual([]);
  });

  it('does not import a controlled editor or a form field component', () => {
    expect(
      modules.filter(
        (file) =>
          file.startsWith('components/controlled/') ||
          file.startsWith('components/form/fields/') ||
          file === 'uncontrolledFieldAdapters.tsx'
      )
    ).toEqual([]);
  });
});
