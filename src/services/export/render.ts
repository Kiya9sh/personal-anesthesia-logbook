import type { ReportTable } from '../../domain/reports/period';

/** Escapes one field for CSV: quotes it when it contains a comma, quote or line break, and doubles any quotes. */
export function csvField(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** UTF-8 with a byte-order mark, so spreadsheets open Persian text correctly. Digits are Latin. */
export function toCsv(table: ReportTable): string {
  const lines = [table.columns, ...table.rows].map((row) => row.map(csvField).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function markdownCell(value: string | number): string {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function toMarkdown(table: ReportTable): string {
  const header = `| ${table.columns.map(markdownCell).join(' | ')} |`;
  const divider = `| ${table.columns.map(() => '---').join(' | ')} |`;
  const body = table.rows.map((row) => `| ${row.map(markdownCell).join(' | ')} |`);
  return [`## ${markdownCell(table.title)}`, '', header, divider, ...body, ''].join('\n');
}
