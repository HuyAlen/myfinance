/** Minimal SpreadsheetML. Text is written as inline strings and no cell is ever a formula,
 * so nothing a parent typed can run when the file is opened. */
import type { Block, Cell, ColumnKind, ReportDoc } from "./model";
import { zipWriter } from "./zip";

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const xml = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
  .replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const excelDate = (date: string) => Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

/* cellXfs: 0 wrapped text, 1 header, 2 VND, 3 date, 4 number. */
const STYLES = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0\\ &quot;₫&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="5"><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf fontId="1" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="165" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf applyAlignment="1"><alignment vertical="top"/></xf></cellXfs></styleSheet>`;

type Value = { value: Cell; kind: ColumnKind | "header" };
const column = (i: number): string => (i >= 26 ? column(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + i % 26);
function cell({ value, kind }: Value, ref: string) {
  if (value === null || value === "") return "";
  if (kind === "date" && typeof value === "string") return `<c r="${ref}" s="3"><v>${excelDate(value)}</v></c>`;
  if (typeof value === "number" && kind !== "header") return `<c r="${ref}" s="${kind === "money" ? 2 : 4}"><v>${value}</v></c>`;
  return `<c r="${ref}" t="inlineStr" s="${kind === "header" ? 1 : 0}"><is><t xml:space="preserve">${xml(String(value).slice(0, 32_000))}</t></is></c>`;
}
function worksheet(rows: Value[][]) {
  const widths: number[] = [];
  for (const row of rows) row.forEach((c, i) => {
    const length = c.kind === "money" ? 16 : c.kind === "date" ? 12 : String(c.value ?? "").length + 2;
    widths[i] = Math.min(60, Math.max(widths[i] ?? 10, length));
  });
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const data = rows.map((row, r) => `<row r="${r + 1}">${row.map((c, i) => cell(c, column(i) + (r + 1))).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols ? `<cols>${cols}</cols>` : ""}<sheetData>${data}</sheetData></worksheet>`;
}

/** Excel allows 31 characters, none of []:*?/\\ and no two sheets alike. */
function sheetName(wanted: string, taken: Set<string>) {
  const base = wanted.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Trang";
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
  taken.add(name.toLowerCase());
  return name;
}

export function reportSheets(report: ReportDoc) {
  const info: Value[][] = [[{ value: report.title, kind: "header" }], [{ value: report.subtitle, kind: "text" }], [{ value: report.generated, kind: "text" }]];
  const sheets = new Map<string, Value[][]>();
  const add = (name: string, rows: Value[][]) => {
    const existing = sheets.get(name);
    if (existing) existing.push([], ...rows); else sheets.set(name, rows);
  };
  for (const block of report.blocks as Block[]) {
    if (block.type === "note") info.push([{ value: block.text, kind: "text" }]);
    if (block.type === "facts") add(block.sheet, block.rows.map(([label, value]) => [{ value: label, kind: "header" }, { value, kind: "text" }]));
    if (block.type === "table") add(block.sheet, [block.columns.map(c => ({ value: c.label, kind: "header" as const })),
      ...block.rows.map(row => row.map((value, i) => ({ value, kind: block.columns[i].kind })))]);
  }
  const taken = new Set<string>();
  return [["Thông tin", info] as const, ...sheets].map(([name, rows]) => ({ name: sheetName(name, taken), rows }));
}

export function buildXlsx(report: ReportDoc): Blob {
  const sheets = reportSheets(report);
  const zip = zipWriter();
  const head = '<?xml version="1.0" encoding="UTF-8"?>';
  zip.add("[Content_Types].xml", `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  zip.add("_rels/.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.add("xl/workbook.xml", `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
  zip.add("xl/_rels/workbook.xml.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.add("xl/styles.xml", STYLES);
  sheets.forEach((s, i) => zip.add(`xl/worksheets/sheet${i + 1}.xml`, worksheet(s.rows)));
  return zip.finish(XLSX_TYPE);
}
