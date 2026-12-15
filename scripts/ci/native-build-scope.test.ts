import { describe, expect, it } from 'vitest';

import { changesBuildTooling, needsNativeBuild } from './native-build-scope.ts';

function diff(...paths: string[]): string {
  return `${paths.join('\0')}\0`;
}

describe('needsNativeBuild', () => {
  it('skips native builds for root and docs Markdown plus the root licence', () => {
    expect(
      needsNativeBuild(
        diff('docs/design/05-testing-ops.md', 'docs/quick start.md', 'README.md', 'LICENSE'),
      ),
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
    'docs/example.ts',
    'apps/client/src/notes.md',
    'LICENSE.txt',
    'LICENSE ',
  ])('runs native builds when %s changes', (file) => {
    expect(needsNativeBuild(diff('README.md', file))).toBe(true);
  });

  it('runs native builds when a source file is renamed to a docs path', () => {
    expect(needsNativeBuild(diff('apps/client/src/app/index.tsx', 'docs/index.md'))).toBe(true);
  });

  it('does not split filenames at newlines', () => {
    expect(needsNativeBuild(diff('docs/before.md\nREADME.md'))).toBe(true);
  });

  it.each(['', '\0', 'README.md\0LICENSE', 'README.md\0\0'])(
    'rejects an empty or incomplete diff (%j)',
    (input) => {
      expect(needsNativeBuild(input)).toBe(true);
    },
  );
});

describe('changesBuildTooling', () => {
  it.each(['.github/workflows/ci.yml', 'scripts/ci/native-build-scope.ts', '.nvmrc'])(
    'reports %s as a build tooling change',
    (file) => {
      expect(changesBuildTooling(diff('apps/api/src/app.ts', file))).toBe(true);
    },
  );

  it.each([
    'apps/api/src/app.ts',
    'apps/client/src/CompareScreen.tsx',
    'apps/client/package.json',
    'pnpm-lock.yaml',
    '.github/workflows/codeql.yml',
    'scripts/ci-notes.md',
    'docs/scripts/ci/x.ts',
  ])('leaves %s to the fingerprint comparison', (file) => {
    expect(changesBuildTooling(diff(file))).toBe(false);
  });

  it.each(['', '\0x', 'apps/api/src/app.ts'])(
    'rejects an empty or incomplete diff (%j)',
    (input) => {
      expect(changesBuildTooling(input)).toBe(true);
    },
  );
});
