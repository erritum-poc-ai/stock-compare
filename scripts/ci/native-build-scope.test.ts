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
    'apps/client/hermes-globals.def',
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

describe('native scope on main', () => {
  it('skips a web deployment plus its docs and workflows', () => {
    const web = diff(
      '.landing-zone.json',
      '.dockerignore',
      '.github/workflows/container-web.yml',
      '.github/workflows/terraform-azure-dev.yml',
      '.github/workflows/publish-ghcr-images.yml',
      'apps/client/Dockerfile',
      'apps/client/nginx.conf.template',
      'infra/dev/tests/onboarding.tftest.hcl',
      'README.md',
    );
    expect(needsNativeBuild(web, 'main')).toBe(false);
    expect(needsNativeBuild(web)).toBe(true);
  });

  it.each([
    'apps/client/src/CompareScreen.tsx',
    'apps/client/app.json',
    'packages/core/src/index.ts',
    'apps/api/src/app.ts',
    'pnpm-lock.yaml',
    'apps/client/hermes-globals.def',
    '.nvmrc',
    '.github/workflows/ci.yml',
    'scripts/ci/native-build-scope.ts',
    'infra/developer/main.tf',
    'apps/client/nginx.conf.template.bak',
    'infra/dev/main.tf ',
    'infra/dev/strange\nname.tf',
  ])('builds when a mixed main push includes %s', (file) => {
    expect(needsNativeBuild(diff('apps/client/nginx.conf.template', file), 'main')).toBe(true);
  });

  it.each(['', '\0', 'infra/dev/main.tf', 'infra/dev/main.tf\0\0'])(
    'builds for empty or incomplete input (%j)',
    (input) => {
      expect(needsNativeBuild(input, 'main')).toBe(true);
    },
  );
});

describe('changesBuildTooling', () => {
  it('requires both native builds even when only the dependency patch changed', () => {
    const input = diff('patches/react-native-gesture-handler@3.5.2.patch');
    expect(needsNativeBuild(input)).toBe(true);
    expect(changesBuildTooling(input)).toBe(true);
  });

  it.each([
    '.github/workflows/ci.yml',
    'scripts/ci/native-build-scope.ts',
    'scripts/package.json',
    'package.json',
    'patches/react-native-svg@15.16.0.patch',
    'apps/client/hermes-globals.def',
    '.nvmrc',
  ])('reports %s as a build tooling change', (file) => {
    expect(changesBuildTooling(diff('apps/api/src/app.ts', file))).toBe(true);
  });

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
