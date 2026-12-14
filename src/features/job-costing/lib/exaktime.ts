// Reads the ExakTime "Employee Exec Summary by Hours Type" JSON export.
// Shape: [{ records: [ [ {field, value}, ... ], ... ] }]
// One record = one employee, one day, one location (job), one hours type.

export interface TimeRow {
  work_date: string;     // YYYY-MM-DD
  employee_raw: string;
  location_raw: string;
  hours_type: string;    // Regular, OT1, ...
  hours: number;
}

const REQUIRED = ['WorkDate', 'Hours Type', 'EmployeeFullName', 'LocationName', 'Hours'];

function toIsoDate(s: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (!m) throw new Error(`Unexpected date "${s}"`);
  return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

function recordsOf(data: unknown): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      // A record is an array of {field, value} pairs
      if (node.length && node.every((p) => p && typeof p === 'object' && 'field' in p && 'value' in p)) {
        const rec: Record<string, string> = {};
        for (const p of node as { field: string; value: unknown }[]) rec[p.field] = String(p.value ?? '');
        out.push(rec);
      } else node.forEach(visit);
    } else if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      if ('records' in o) visit(o.records);
      else if (REQUIRED.every((k) => k in o)) {
        const rec: Record<string, string> = {};
        for (const k of Object.keys(o)) rec[k] = String(o[k] ?? '');
        out.push(rec);
      }
    }
  };
  visit(data);
  return out;
}

export function parseExakTime(jsonText: string): TimeRow[] {
  const recs = recordsOf(JSON.parse(jsonText));
  if (!recs.length) throw new Error('No time records found. Is this the "Employee Exec Summary by Hours Type" JSON export?');
  const missing = REQUIRED.filter((k) => !(k in recs[0]));
  if (missing.length) throw new Error(`The export is missing: ${missing.join(', ')}`);

  // Merge duplicates (same person, day, job, type) so a re-import updates instead of doubling.
  const merged = new Map<string, TimeRow>();
  for (const r of recs) {
    const row: TimeRow = {
      work_date: toIsoDate(r['WorkDate']),
      employee_raw: r['EmployeeFullName'].trim(),
      location_raw: r['LocationName'].trim(),
      hours_type: r['Hours Type'].trim() || 'Regular',
      hours: Number(r['Hours']),
    };
    if (!Number.isFinite(row.hours)) throw new Error(`Bad hours value "${r['Hours']}"`);
    const key = [row.work_date, row.employee_raw, row.location_raw, row.hours_type].join('|');
    const prev = merged.get(key);
    if (prev) prev.hours = Math.round((prev.hours + row.hours) * 100) / 100;
    else merged.set(key, row);
  }
  return [...merged.values()];
}
