import { describe, expect, it } from 'vitest';

import { formatOsvSummary, summariseOsv } from './osv-summary.ts';

describe('summariseOsv', () => {
  it('passes when there are no results', () => {
    expect(summariseOsv({ results: [] })).toEqual({
      findings: [],
      counts: { critical: 0, high: 0, moderate: 0, low: 0, unrated: 0 },
      failed: false,
    });
  });

  it('rejects invalid reports', () => {
    expect(() => summariseOsv(null)).toThrow('Invalid OSV-Scanner report.');
    expect(() => summariseOsv({})).toThrow('Invalid OSV-Scanner report.');
  });

  it('classifies severities, sorts descending, and fails at CVSS >= 7.0', () => {
    const summary = summariseOsv({
      results: [
        {
          packages: [
            {
              package: { name: 'alpha', version: '1.0.0' },
              groups: [{ ids: ['GHSA-aaaa-bbbb-cccc'], max_severity: '6.9' }],
            },
            {
              package: { name: 'beta', version: '2.0.0' },
              groups: [{ ids: ['CVE-2026-1234'], max_severity: '9.8' }],
            },
            {
              package: { name: 'gamma', version: '3.0.0' },
              groups: [{ ids: ['GHSA-1111-2222-3333'], max_severity: '3.1' }],
            },
            {
              package: { name: 'delta', version: '4.0.0' },
              groups: [{ ids: ['GHSA-4444-5555-6666'], max_severity: '' }],
            },
          ],
        },
      ],
    });

    expect(summary.failed).toBe(true);
    expect(summary.counts).toEqual({ critical: 1, high: 0, moderate: 1, low: 1, unrated: 1 });
    expect(summary.findings.map((f) => f.package)).toEqual(['beta', 'alpha', 'gamma', 'delta']);
  });

  it('passes when findings are below 7.0 or unrated', () => {
    const summary = summariseOsv({
      results: [
        {
          packages: [
            {
              package: { name: 'mod', version: '1.2.3' },
              groups: [{ ids: ['GHSA-aaaa-bbbb-cccc'], max_severity: '6.9' }],
            },
            {
              package: { name: 'unrated-pkg', version: '0.1.0' },
              groups: [{ ids: ['GHSA-dddd-eeee-ffff'] }],
            },
          ],
        },
      ],
    });

    expect(summary.failed).toBe(false);
    expect(summary.counts).toEqual({ critical: 0, high: 0, moderate: 1, low: 0, unrated: 1 });
  });

  it('sanitises untrusted package names, versions, advisory IDs, and out-of-range scores', () => {
    const summary = summariseOsv({
      results: [
        {
          packages: [
            {
              package: { name: 'bad\nname https://evil.example', version: '1.0\n`cmd`' },
              groups: [
                {
                  ids: ['not valid', 'GHSA-1234-5678-90ab'],
                  max_severity: '15.0',
                },
                {
                  ids: ['<script>alert(1)</script>'],
                  max_severity: '-1',
                },
              ],
            },
          ],
        },
      ],
    });

    expect(summary.findings).toEqual([
      {
        package: '(unrecognised package name)',
        version: '?',
        ids: ['GHSA-1234-5678-90ab'],
        score: null,
        band: 'unrated',
      },
      {
        package: '(unrecognised package name)',
        version: '?',
        ids: ['(unrecognised advisory id)'],
        score: null,
        band: 'unrated',
      },
    ]);
  });
});

describe('formatOsvSummary', () => {
  it('formats a Markdown summary table and truncates beyond the limit', () => {
    const summary = summariseOsv({
      results: [
        {
          packages: [
            {
              package: { name: 'pkg-a', version: '1.0.0' },
              groups: [{ ids: ['GHSA-aaaa-bbbb-cccc'], max_severity: '7.0' }],
            },
            {
              package: { name: 'pkg-b', version: '2.0.0' },
              groups: [{ ids: ['CVE-2026-0001'], max_severity: '4.0' }],
            },
          ],
        },
      ],
    });

    const output = formatOsvSummary(summary, 'pnpm-lock.yaml', 1);
    expect(output).toContain('## OSV-Scanner (pnpm-lock.yaml)');
    expect(output).toContain('Result: **Failed**.');
    expect(output).toContain('| 0 | 1 | 1 | 0 | 0 |');
    expect(output).toContain('| `pkg-a@1.0.0` | GHSA-aaaa-bbbb-cccc | 7 |');
    expect(output).not.toContain('pkg-b');
    expect(output).toContain('1 more not shown.');
  });
});
