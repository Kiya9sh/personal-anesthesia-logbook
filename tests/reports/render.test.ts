import { describe, expect, it } from 'vitest';
import { toReportTable } from '../../src/domain/reports/period';
import { csvField, toCsv, toMarkdown } from '../../src/services/export/render';

describe('CSV export', () => {
  const table = toReportTable('Hospitals', 'medicalCenter', [
    { label: 'Central, Main', key: 'a', count: 3 },
    { label: 'Say "hi"', key: 'b', count: 1 },
  ]);

  it('quotes fields with commas and doubles embedded quotes', () => {
    expect(csvField('Central, Main')).toBe('"Central, Main"');
    expect(csvField('Say "hi"')).toBe('"Say ""hi"""');
    expect(csvField(7)).toBe('7');
  });

  it('starts with a byte-order mark and uses CRLF line endings', () => {
    const csv = toCsv(table);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('\r\n');
    expect(csv).toContain('Medical center,Count');
  });

  it('keeps Persian text unchanged', () => {
    const persian = toReportTable('بیمارستان', 'medicalCenter', [{ label: 'مرکز یک', key: 'x', count: 2 }]);
    expect(toCsv(persian)).toContain('مرکز یک,2');
  });
});

describe('Markdown export', () => {
  it('writes a heading, a header row and one row per entry, escaping pipes', () => {
    const table = toReportTable('Procedures', 'procedure', [{ label: 'A | B', key: 'p', count: 4 }]);
    const markdown = toMarkdown(table);
    expect(markdown).toContain('## Procedures');
    expect(markdown).toContain('| Procedure | Count |');
    expect(markdown).toContain('| A \\| B | 4 |');
  });
});
