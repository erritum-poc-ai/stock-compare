// Decides whether a pull request needs the Android and iOS native builds.
//
// The allowlist is deliberately narrow: a change can skip native compilation only when every changed
// path (including the old path of a rename) is documentation that cannot reach the app bundle or the
// native projects. Anything else, an empty list, or a truncated file list means a full build.
//
// CLI usage: newline-separated paths on stdin; prints `native=true` or `native=false`.

const DOCUMENTATION_ONLY = [/^docs\//, /\.md$/, /^LICENSE$/] as const;

/** GitHub's pull request files API returns at most 3000 files. */
export const MAX_LISTED_FILES = 3000;

export function needsNativeBuild(paths: readonly string[]): boolean {
  const files = paths.map((path) => path.trim()).filter((path) => path !== '');
  if (files.length === 0 || files.length >= MAX_LISTED_FILES) {
    return true;
  }
  return files.some((file) => !DOCUMENTATION_ONLY.some((pattern) => pattern.test(file)));
}

if (import.meta.main) {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  const paths = Buffer.concat(chunks).toString('utf8').split('\n');
  console.log(`native=${String(needsNativeBuild(paths))}`);
}
