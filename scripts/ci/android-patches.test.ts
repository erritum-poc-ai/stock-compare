import { expect, it } from 'vitest';
import { checkDockerfile, checkPatches } from './android-patches.ts';

it('rejects unpatched upgrades, missing files, orphan patches and unsafe Prefab paths', () => {
  const patches = { '@expo/test@1.0.0': 'test.patch' };
  const files = ['test.patch'];
  const pkg = { name: '@expo/test', version: '1.0.0', path: 'short' };
  checkPatches(patches, files, [pkg]);
  expect(() => checkPatches(patches, files, [pkg, { ...pkg, version: '2.0.0' }])).toThrow(
    /refresh or retire/i,
  );
  expect(() => checkPatches(patches, [], [pkg])).toThrow(/missing/i);
  expect(() => checkPatches({}, files, [pkg])).toThrow(/unregistered/i);
  expect(() => checkPatches(patches, files, [{ ...pkg, path: 'test_patch_hash=abc' }])).toThrow(
    /Prefab/,
  );
});

it('checks container installation order and Expo plugin availability', () => {
  const copy = 'COPY patches patches\n';
  const install = 'RUN pnpm install --frozen-lockfile\n';
  checkDockerfile('api', copy + install);
  expect(() => checkDockerfile('api', install + copy)).toThrow(/before/);
  expect(() => checkDockerfile('client', copy + install)).toThrow(/plugins/);
});
