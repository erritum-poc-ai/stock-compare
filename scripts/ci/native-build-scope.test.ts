import { describe, expect, it } from 'vitest';

import { MAX_LISTED_FILES, needsNativeBuild } from './native-build-scope.ts';

describe('needsNativeBuild', () => {
  it('skips native builds for documentation-only changes', () => {
    expect(
      needsNativeBuild([
        'docs/design/05-testing-ops.md',
        'README.md',
        'LICENSE',
        'apps/client/README.md',
      ]),
    ).toBe(false);
  });

  it.each([
    '.github/workflows/ci.yml',
    'pnpm-lock.yaml',
    'package.json',
    'apps/client/app.json',
    'apps/client/package.json',
    'apps/client/src/app/index.tsx',
    'packages/core/src/index.ts',
    'apps/api/src/app.ts',
    'scripts/ci/native-build-scope.ts',
    '.nvmrc',
    'docs.ts',
    'apps/client/src/notes.md.ts',
    'LICENSE.txt',
  ])('runs native builds when %s changes', (file) => {
    expect(needsNativeBuild(['README.md', file])).toBe(true);
  });

  it('runs native builds when the file list is empty or unknown', () => {
    expect(needsNativeBuild([])).toBe(true);
    expect(needsNativeBuild(['', '  '])).toBe(true);
  });

  it('runs native builds when the file list may be truncated', () => {
    const files = Array.from(
      { length: MAX_LISTED_FILES },
      (_, index) => `docs/page-${String(index)}.md`,
    );
    expect(needsNativeBuild(files)).toBe(true);
  });
});
