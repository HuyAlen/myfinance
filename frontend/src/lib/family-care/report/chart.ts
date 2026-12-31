import type { Block } from "./model";
import { formatNumber } from "../healthLog";

const escape = (text: string) => text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const short = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 });
export const CHART_WIDTH = 520;
export const CHART_HEIGHT = 190;

/** A single-series chart on white, legible on screen and on paper. */
export function chartSvg(chart: Extract<Block, { type: "chart" }>) {
  const { points, kind } = chart;
  const left = 54, right = 12, top = 20, bottom = 28;
  const width = CHART_WIDTH - left - right, height = CHART_HEIGHT - top - bottom;
  const values = points.map(p => p.value);
  const high = Math.max(...values), low = kind === "bar" ? 0 : Math.min(...values);
  const pad = kind === "bar" ? 0 : (high - low || 1) * 0.15;
  const min = Math.max(0, low - pad), max = (high + (kind === "bar" ? high * 0.08 : pad)) || 1;
  const y = (v: number) => top + height - (v - min) / (max - min) * height;
  const first = points[0]?.x ?? 0, span = (points.at(-1)?.x ?? 0) - first;
  const x = (p: { x: number }, i: number) => kind === "bar" ? left + width * (i + 0.5) / points.length
    : left + (span ? (p.x - first) / span * width : width / 2);
  const text = (tx: number, ty: number, value: string, anchor = "middle") =>
    `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-family="Roboto, sans-serif" font-size="13" fill="#475569" text-anchor="${anchor}">${escape(value)}</text>`;
  const grid = [0, 0.5, 1].map(f => {
    const v = min + (max - min) * f;
    return `<line x1="${left}" x2="${left + width}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#e2e8f0"/>` +
      text(left - 6, y(v) + 3, v >= 10_000 ? short.format(v) : formatNumber(Math.round(v * 10) / 10), "end");
  }).join("");
  const marks = kind === "bar"
    ? points.map((p, i) => {
      const w = Math.min(28, width / points.length * 0.6);
      return `<rect x="${(x(p, i) - w / 2).toFixed(1)}" y="${y(p.value).toFixed(1)}" width="${w.toFixed(1)}" height="${(top + height - y(p.value)).toFixed(1)}" fill="#2563eb"/>`;
    }).join("")
    : `<polyline fill="none" stroke="#2563eb" stroke-width="2" points="${points.map((p, i) => `${x(p, i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")}"/>` +
      points.map((p, i) => `<circle cx="${x(p, i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3" fill="#2563eb"/>` +
        (points.length <= 8 ? text(x(p, i), y(p.value) - 7, formatNumber(p.value)) : "")).join("");
  // Only as many date labels as fit without colliding.
  const step = Math.max(1, Math.ceil(points.length / 6));
  let lastX = -Infinity;
  const labels = points.map((p, i) => {
    const at = x(p, i);
    if (i % step || at - lastX < 68) return "";
    lastX = at;
    return text(Math.min(Math.max(at, left + 24), left + width - 24), CHART_HEIGHT - 8, p.label);
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}">${grid}${marks}${labels}</svg>`;
}
