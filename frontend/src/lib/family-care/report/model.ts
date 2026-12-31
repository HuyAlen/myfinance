/** One report, described once. The preview, the printout, the PDF and the spreadsheet
 * are all drawn from this, so their figures cannot differ. */
import { formatVND } from "@/src/services/finance/financeCalculations";
import { fullDate } from "../familyCare";
import { formatNumber } from "../healthLog";

export type ColumnKind = "text" | "number" | "money" | "date";
export type Column = { label: string; kind: ColumnKind };
/** A date cell is "YYYY-MM-DD"; null means nothing was recorded. */
export type Cell = string | number | null;
export type ChartPoint = { x: number; label: string; value: number };
export type Block =
  | { type: "heading"; level: 1 | 2; text: string; newPage?: boolean }
  | { type: "facts"; sheet: string; rows: [string, string][] }
  | { type: "table"; sheet: string; columns: Column[]; rows: Cell[][] }
  | { type: "note"; text: string }
  | { type: "chart"; title: string; unit: string; kind: "line" | "bar"; points: ChartPoint[] }
  | { type: "images"; items: { src: string; caption: string }[] };
export type ReportDoc = { title: string; subtitle: string; generated: string; filename: string; landscape: boolean; blocks: Block[] };

export function cellText(value: Cell, kind: ColumnKind) {
  if (value === null || value === "") return "—";
  if (kind === "money" && typeof value === "number") return formatVND(value);
  if (kind === "number" && typeof value === "number") return formatNumber(value);
  if (kind === "date" && typeof value === "string") return fullDate(value);
  return String(value);
}
