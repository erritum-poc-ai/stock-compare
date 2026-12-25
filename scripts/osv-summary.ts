import { appendFileSync, readFileSync } from 'node:fs';

// Summarise an OSV-Scanner v2 JSON report without echoing advisory text, URLs or other
// untrusted scanner output. Only validated package names, versions, advisory IDs and numeric
// severities are printed. High/critical (CVSS >= 7.0) fails, matching `pnpm security:audit`.
export const failAtSeverity = 7;
const safeName = /^[@a-z0-9][\w.@/-]{0,213}$/i;
const safeVersion = /^[\w.+-]{1,64}$/;
const safeId = /^[A-Z][A-Z0-9]{1,15}-[\w-]{1,48}$/;

export type SeverityBand = 'critical' | 'high' | 'moderate' | 'low' | 'unrated';

export interface OsvFinding {
  package: string;
  version: string;
  ids: string[];
  score: number | null;
  band: SeverityBand;
}

export interface OsvSummary {
  findings: OsvFinding[];
  counts: Record<SeverityBand, number>;
  failed: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function band(score: number | null): SeverityBand {
  if (score === null) return 'unrated';
  if (score >= 9) return 'critical';
  if (score >= 7) return 'high';
  if (score >= 4) return 'moderate';
  return 'low';
}

export function summariseOsv(report: unknown): OsvSummary {
  if (!isRecord(report) || !Array.isArray(report.results)) {
    throw new Error('Invalid OSV-Scanner report.');
  }
  const findings: OsvFinding[] = [];
  for (const result of report.results) {
    if (!isRecord(result) || !Array.isArray(result.packages)) continue;
    for (const entry of result.packages) {
      if (!isRecord(entry) || !Array.isArray(entry.groups)) continue;
      const pkg = isRecord(entry.package) ? entry.package : undefined;
      const name = typeof pkg?.name === 'string' ? pkg.name : '';
      const version = typeof pkg?.version === 'string' ? pkg.version : '';
      for (const group of entry.groups) {
        if (!isRecord(group)) continue;
        const rawIds = Array.isArray(group.ids) ? group.ids : [];
        const ids = rawIds.filter((id): id is string => typeof id === 'string' && safeId.test(id));
        const rawSeverity = group.max_severity;
        const parsed =
          typeof rawSeverity === 'string' || typeof rawSeverity === 'number'
            ? Number.parseFloat(String(rawSeverity))
            : Number.NaN;
        const score = Number.isFinite(parsed) && parsed >= 0 && parsed <= 10 ? parsed : null;
        findings.push({
          package: safeName.test(name) ? name : '(unrecognised package name)',
          version: safeVersion.test(version) ? version : '?',
          ids: ids.length ? ids : ['(unrecognised advisory id)'],
          score,
          band: band(score),
        });
      }
    }
  }
  findings.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.package.localeCompare(b.package));
  const counts: Record<SeverityBand, number> = {
    critical: 0,
    high: 0,
    moderate: 0,
    low: 0,
    unrated: 0,
  };
  for (const finding of findings) counts[finding.band] += 1;
  return {
    findings,
    counts,
    failed: findings.some(({ score }) => score !== null && score >= failAtSeverity),
  };
}

export function formatOsvSummary(
  { findings, counts, failed }: OsvSummary,
  target = 'lockfiles',
  limit = 25,
): string {
  const lines = [
    `## OSV-Scanner (${target})`,
    '',
    `Gate: fails on CVSS >= ${failAtSeverity.toFixed(1)} (high/critical). Result: **${failed ? 'Failed' : 'Passed'}**.`,
    '',
    '| Critical | High | Moderate | Low | Unrated |',
    '| ---: | ---: | ---: | ---: | ---: |',
    `| ${counts.critical} | ${counts.high} | ${counts.moderate} | ${counts.low} | ${counts.unrated} |`,
  ];
  if (findings.length) {
    lines.push('', '| Package | Advisories | Max CVSS |', '| --- | --- | ---: |');
    for (const finding of findings.slice(0, limit)) {
      lines.push(
        `| \`${finding.package}@${finding.version}\` | ${finding.ids.join(', ')} | ${finding.score ?? 'unrated'} |`,
      );
    }
    if (findings.length > limit) lines.push('', `${findings.length - limit} more not shown.`);
  }
  return `${lines.join('\n')}\n`;
}

if (import.meta.main) {
  const [reportPath, exitCodeText, target = 'pnpm-lock.yaml'] = process.argv.slice(2);
  // OSV-Scanner exits 0 (no findings) or 1 (findings); anything else is a scanner error.
  if (exitCodeText !== '0' && exitCodeText !== '1') {
    console.error(`OSV-Scanner did not complete (exit ${Number(exitCodeText) || 'unknown'}).`);
    process.exit(1);
  }
  if (!reportPath) {
    console.error('OSV-Scanner report path is missing.');
    process.exit(1);
  }
  const summary = summariseOsv(JSON.parse(readFileSync(reportPath, 'utf8')) as unknown);
  if (exitCodeText === '1' && !summary.findings.length) {
    throw new Error('OSV-Scanner reported findings that could not be summarised.');
  }
  const text = formatOsvSummary(summary, target);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  console.log(text);
  if (summary.failed) process.exit(1);
}
