// Exports of the work search log: a PDF per week laid out like a TWC work
// search log, a workbook for the whole benefit year, and a JSON backup.
// Only confirmed activities are exported. The SSN line is always left blank.
import type { Activity, LogData, LogSettings } from './types';
import { METHOD_LABELS } from './types';
import { addDays, shortDate, weekLabel, weekStart } from './weeks';

const exportable = (rows: Activity[]) => rows.filter((a) => a.status === 'confirmed').sort((a, b) => a.date.localeCompare(b.date));

export function activitiesInWeek(rows: Activity[], start: string, settings: LogSettings): Activity[] {
  return exportable(rows).filter((a) => weekStart(a.date, settings.weekStartsOn) === start);
}

const employerCell = (a: Activity) => [a.employer, a.employerAddress, a.employerWebsite].filter(Boolean).join('\n');

const COLUMNS = ['Date', 'Employer or resource, and address', 'Person contacted', 'Type of job sought', 'How', 'Result'];
const rowCells = (a: Activity) => [shortDate(a.date), employerCell(a), a.contactPerson ?? '', a.jobTitle, METHOD_LABELS[a.method] ?? a.method, a.result];

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One page (or more) per week: name, blank SSN line, week, required count, then the activities. */
export async function downloadWeekPdf(data: LogData, starts: string[]): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'landscape' });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 36;
  const widths = [62, 196, 110, 130, 78, W - 2 * M - 62 - 196 - 110 - 130 - 78];
  const lineH = 11;

  const header = (start: string, done: number, cont: boolean) => {
    pdf.setFont('helvetica', 'bold').setFontSize(15).text(`Work Search Log${cont ? ' (continued)' : ''}`, M, M + 6);
    pdf.setFont('helvetica', 'normal').setFontSize(10);
    const y = M + 28;
    pdf.text(`Name: ${data.settings.name || '____________________________'}`, M, y);
    pdf.text('SSN: ____________________', M + 300, y);
    pdf.text(`Week of: ${weekLabel(start)}`, M, y + 16);
    pdf.text(`Work search activities required: ${data.settings.requiredPerWeek}    Logged: ${done}`, M + 300, y + 16);
    return y + 34;
  };

  const tableHead = (y: number) => {
    pdf.setFillColor(235, 235, 235).rect(M, y, W - 2 * M, 18, 'F');
    pdf.setFont('helvetica', 'bold').setFontSize(8.5);
    let x = M;
    COLUMNS.forEach((c, i) => {
      pdf.text(c, x + 4, y + 12);
      x += widths[i];
    });
    pdf.setFont('helvetica', 'normal').setFontSize(8.5);
    return y + 18;
  };

  starts.forEach((start, wi) => {
    if (wi > 0) pdf.addPage();
    const rows = activitiesInWeek(data.activities, start, data.settings);
    let y = tableHead(header(start, rows.length, false));
    // Blank rows up to the requirement, so short weeks can be filled in by hand.
    const cells: string[][] = [...rows.map(rowCells), ...Array.from({ length: Math.max(0, data.settings.requiredPerWeek - rows.length) }, () => ['', '', '', '', '', ''])];
    for (const r of cells) {
      const wrapped = r.map((t, i) => pdf.splitTextToSize(t, widths[i] - 8) as string[]);
      const h = Math.max(26, Math.max(...wrapped.map((w) => w.length)) * lineH + 10);
      if (y + h > H - M) {
        pdf.addPage();
        y = tableHead(header(start, rows.length, true));
      }
      let x = M;
      wrapped.forEach((lines, i) => {
        pdf.rect(x, y, widths[i], h);
        pdf.text(lines, x + 4, y + 13);
        x += widths[i];
      });
      y += h;
    }
  });

  const name = starts.length === 1 ? `Work search log ${starts[0]}.pdf` : `Work search log ${starts[0]} to ${addDays(starts[starts.length - 1], 6)}.pdf`;
  pdf.save(name);
}

/** The whole benefit year: a summary tab, then one tab per week. */
export async function downloadWorkbook(data: LogData, starts: string[]): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const summary = [
    ['Name', data.settings.name],
    ['Required per week', data.settings.requiredPerWeek],
    [],
    ['Week of', 'Logged', 'Required', 'Short by'],
    ...starts.map((s) => {
      const n = activitiesInWeek(data.activities, s, data.settings).length;
      return [weekLabel(s), n, data.settings.requiredPerWeek, Math.max(0, data.settings.requiredPerWeek - n)];
    }),
  ];
  const sum = XLSX.utils.aoa_to_sheet(summary);
  sum['!cols'] = [{ wch: 28 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, sum, 'Summary');

  for (const s of starts) {
    const rows = activitiesInWeek(data.activities, s, data.settings).map((a) => [
      shortDate(a.date),
      a.employer,
      a.employerAddress ?? '',
      a.employerWebsite ?? '',
      a.contactPerson ?? '',
      a.jobTitle,
      METHOD_LABELS[a.method] ?? a.method,
      a.result,
    ]);
    const sheet = XLSX.utils.aoa_to_sheet([
      [`Week of ${weekLabel(s)}`],
      ['Date', 'Employer or resource', 'Address', 'Website', 'Person contacted', 'Type of job sought', 'How', 'Result'],
      ...rows,
    ]);
    sheet['!cols'] = [{ wch: 11 }, { wch: 26 }, { wch: 34 }, { wch: 24 }, { wch: 20 }, { wch: 28 }, { wch: 14 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, sheet, `Week of ${s}`);
  }
  XLSX.writeFile(wb, `Work search log ${starts[0] ?? ''} to ${starts.length ? addDays(starts[starts.length - 1], 6) : ''}.xlsx`);
}

export function downloadBackup(data: LogData): void {
  const body = JSON.stringify({ kind: 'twc-work-search-log', version: 1, exportedAt: new Date().toISOString(), ...data }, null, 2);
  download(new Blob([body], { type: 'application/json' }), `Work search log backup ${new Date().toISOString().slice(0, 10)}.json`);
}
