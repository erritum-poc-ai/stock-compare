import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function checkPatches(
  patches: Record<string, string>,
  files: string[],
  installed: { name: string; version: string; path: string }[],
) {
  const unused = new Set(files);
  for (const [id, file] of Object.entries(patches)) {
    const name = id.slice(0, id.lastIndexOf('@'));
    const matches = installed.filter((pkg) => pkg.name === name);
    if (!matches.length || matches.some((pkg) => `${name}@${pkg.version}` !== id)) {
      throw new Error(
        `${file}: expected ${id}, found ${matches.map((pkg) => pkg.version).join(', ') || 'no client dependency'}. Refresh or retire the patch and regenerate pnpm-lock.yaml.`,
      );
    }
    if (!unused.delete(file)) throw new Error(`Missing or reused patch for ${id}: ${file}`);
    if (matches.some((pkg) => pkg.path.includes('patch_hash='))) {
      throw new Error(
        `${id}: shorten virtualStoreDirMaxLength to keep patch_hash= out of Prefab paths`,
      );
    }
  }
  if (unused.size) throw new Error(`Unregistered patches: ${[...unused].join(', ')}`);
}

export function checkDockerfile(app: string, contents: string) {
  const install = contents.search(/^RUN pnpm install\b/m);
  const copy = contents.search(/^COPY patches patches\s*$/m);
  if (copy < 0 || copy >= install)
    throw new Error(`${app}/Dockerfile must copy patches before pnpm install`);
  if (
    app === 'client' &&
    !/^COPY apps\/client\/plugins apps\/client\/plugins\s*$/m.test(contents)
  ) {
    throw new Error('client/Dockerfile must include Expo plugins for web export');
  }
}

if (import.meta.main) {
  const pnpm = (...args: string[]) => execFileSync('pnpm', args, { encoding: 'utf8' }).trim();
  const patches = JSON.parse(pnpm('config', 'get', 'patchedDependencies', '--json')) as Record<
    string,
    string
  >;
  const files = readdirSync('patches')
    .filter((file) => file.endsWith('.patch'))
    .map((file) => resolve('patches', file));
  const names = Object.keys(patches).map((id) => id.slice(0, id.lastIndexOf('@')));
  const installed = pnpm(
    'list',
    '--filter',
    '@stock-compare/client',
    '--depth',
    'Infinity',
    '--parseable',
  )
    .split(/\r?\n/)
    .filter((path) => names.some((name) => path.endsWith(join('node_modules', name))))
    .map((path) => {
      const { name, version } = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')) as {
        name: string;
        version: string;
      };
      return { name, version, path };
    });
  checkPatches(patches, files, installed);
  for (const app of ['api', 'client'])
    checkDockerfile(app, readFileSync(`apps/${app}/Dockerfile`, 'utf8'));
}
