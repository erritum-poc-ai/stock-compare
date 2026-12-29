// Decides whether to run Android and iOS from changed paths, including both sides of renames.
// A PR skips docs-only changes, then uses Expo fingerprints unless build tooling changed (D28).
// A main push skips only docs and explicitly web-only deployment paths; changes to shared Expo
// sources still need fresh native artifacts. Missing or malformed input means a full build.
//
// CLI: NUL-terminated `git diff --name-only -z` paths on stdin; pass --main for a push to main.

const DOCUMENTATION_ONLY = /^(?:LICENSE|(?:docs\/(?:[^/\r\n]+\/)*)?[^/\r\n]+\.md)$/u;
// Expo fingerprints can miss root tool upgrades and patches to compiled dependencies.
const BUILD_TOOLING =
  /^(?:\.github\/workflows\/ci\.yml|apps\/client\/hermes-globals\.def|package\.json|patches\/.*|scripts\/(?:ci\/.*|package\.json)|\.nvmrc)$/su;
const WEB_DEPLOYMENT_ONLY =
  /^(?:\.landing-zone\.json|\.dockerignore|\.github\/workflows\/(?:container-web|terraform-azure-dev|publish-ghcr-images)\.yml|apps\/client\/(?:Dockerfile|nginx\.conf\.template)|infra\/dev\/[^\r\n]+)$/u;

function changedPaths(diff: string): string[] | undefined {
  if (diff === '' || !diff.endsWith('\0')) {
    return undefined;
  }
  const paths = diff.slice(0, -1).split('\0');
  return paths.some((path) => path === '') ? undefined : paths;
}

export function needsNativeBuild(
  diff: string,
  scope: 'pull-request' | 'main' = 'pull-request',
): boolean {
  const paths = changedPaths(diff);
  if (paths === undefined) {
    return true;
  }
  return paths.some(
    (path) =>
      /\s$/u.test(path) ||
      !(DOCUMENTATION_ONLY.test(path) || (scope === 'main' && WEB_DEPLOYMENT_ONLY.test(path))),
  );
}

export function changesBuildTooling(diff: string): boolean {
  const paths = changedPaths(diff);
  if (paths === undefined) {
    return true;
  }
  return paths.some((path) => BUILD_TOOLING.test(path));
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--main')) {
    throw new Error('Expected no arguments or --main');
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  const diff = Buffer.concat(chunks).toString('utf8');
  const scope = args[0] === '--main' ? 'main' : 'pull-request';
  console.log(`native=${String(needsNativeBuild(diff, scope))}`);
  console.log(`tooling=${String(changesBuildTooling(diff))}`);
}
