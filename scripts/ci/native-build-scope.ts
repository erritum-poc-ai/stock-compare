// Decides whether a pull request needs the Android and iOS native builds.
//
// The allowlist is deliberately narrow: a change can skip native compilation only when every changed
// path (including the old path of a rename) is a Markdown file at the root or in docs/, or the
// root LICENSE. Anything else, an empty diff, or incomplete input means a full build.
//
// CLI usage: NUL-terminated paths from `git diff --name-only -z` on stdin.

const DOCUMENTATION_ONLY = /^(?:LICENSE|(?:docs\/(?:[^/\r\n]+\/)*)?[^/\r\n]+\.md)$/u;

export function needsNativeBuild(diff: string): boolean {
  if (diff === '' || !diff.endsWith('\0')) {
    return true;
  }
  const paths = diff.slice(0, -1).split('\0');
  return paths.some((path) => /\s$/u.test(path) || !DOCUMENTATION_ONLY.test(path));
}

if (import.meta.main) {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  const diff = Buffer.concat(chunks).toString('utf8');
  console.log(`native=${String(needsNativeBuild(diff))}`);
}
