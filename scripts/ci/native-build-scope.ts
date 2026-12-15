// Decides whether a pull request needs the Android and iOS native builds.
//
// Two checks run on the changed paths (including the old path of a rename):
//
// - `native`: false only when every changed path is a Markdown file at the root or in docs/, or the
//   root LICENSE. Such a pull request skips native builds without further work.
// - `tooling`: true when a path that shapes the native CI build changed (the CI workflow, these CI
//   scripts, or the Node version). The Expo fingerprint does not cover these, so a full build runs.
//
// Otherwise the workflow compares the Expo native fingerprints of the base and the head (D28).
// Anything unexpected, an empty diff, or incomplete input means a full build.
//
// CLI usage: NUL-terminated paths from `git diff --name-only -z` on stdin.

const DOCUMENTATION_ONLY = /^(?:LICENSE|(?:docs\/(?:[^/\r\n]+\/)*)?[^/\r\n]+\.md)$/u;
const BUILD_TOOLING = /^(?:\.github\/workflows\/ci\.yml|scripts\/ci\/.*|\.nvmrc)$/su;

function changedPaths(diff: string): string[] | undefined {
  if (diff === '' || !diff.endsWith('\0')) {
    return undefined;
  }
  return diff.slice(0, -1).split('\0');
}

export function needsNativeBuild(diff: string): boolean {
  const paths = changedPaths(diff);
  if (paths === undefined) {
    return true;
  }
  return paths.some((path) => /\s$/u.test(path) || !DOCUMENTATION_ONLY.test(path));
}

export function changesBuildTooling(diff: string): boolean {
  const paths = changedPaths(diff);
  if (paths === undefined) {
    return true;
  }
  return paths.some((path) => BUILD_TOOLING.test(path));
}

if (import.meta.main) {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  const diff = Buffer.concat(chunks).toString('utf8');
  console.log(`native=${String(needsNativeBuild(diff))}`);
  console.log(`tooling=${String(changesBuildTooling(diff))}`);
}
