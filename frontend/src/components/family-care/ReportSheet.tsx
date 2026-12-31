import { Fragment } from "react";
import { chartSvg } from "@/src/lib/family-care/report/chart";
import { cellText, type Block, type ReportDoc } from "@/src/lib/family-care/report/model";

/* A neutral paper theme: arbitrary colours, so the app's dark theme never repaints it. */
const PREVIEW_ROWS = 40;

function TableBlock({ block, full }: { block: Extract<Block, { type: "table" }>; full: boolean }) {
  const rows = full ? block.rows : block.rows.slice(0, PREVIEW_ROWS);
  const right = (i: number) => block.columns[i].kind === "money" || block.columns[i].kind === "number" ? "text-right tabular-nums" : "text-left";
  return <>
    <table className={`w-full border-collapse text-[11px] leading-snug ${full ? "" : "hidden @min-[34rem]:table"}`}>
      <thead><tr className="border-b border-[#94a3b8]">{block.columns.map((c, i) => <th key={i} className={`px-1 py-1 align-bottom font-bold text-[#334155] ${right(i)}`}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((row, r) => <tr key={r} className="border-b border-[#e2e8f0]">{row.map((value, i) =>
        <td key={i} className={`px-1 py-1 align-top text-[#0f172a] [overflow-wrap:anywhere] ${right(i)}`}>{cellText(value, block.columns[i].kind)}</td>)}</tr>)}</tbody>
    </table>
    {/* Narrow screens read each record as a short list instead of scrolling sideways. */}
    {!full && <ul className="grid divide-y divide-[#e2e8f0] @min-[34rem]:hidden">{rows.map((row, r) => <li key={r} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-2 py-1.5 text-xs">
      {row.map((value, i) => value === null || value === "" ? null : <Fragment key={i}>
        <span className="text-[#64748b]">{block.columns[i].label === "±" ? "Thay đổi" : block.columns[i].label}</span>
        <span className="text-[#0f172a] [overflow-wrap:anywhere]">{cellText(value, block.columns[i].kind)}</span>
      </Fragment>)}
    </li>)}</ul>}
    {rows.length < block.rows.length && <p className="text-[11px] font-semibold text-[#475569]">Còn {block.rows.length - rows.length} dòng nữa, có đủ trong PDF, Excel và bản in.</p>}
  </>;
}

function BlockView({ block, index, full }: { block: Block; index: number; full: boolean }) {
  switch (block.type) {
    case "heading": return block.level === 1
      ? <h3 data-new-page={block.newPage && index > 0 ? "" : undefined} className="mt-2 break-after-avoid border-b-2 border-[#0f172a] pb-0.5 text-base font-extrabold text-[#0f172a]">{block.text}</h3>
      : <h4 className="mt-1 break-after-avoid text-xs font-bold uppercase tracking-wide text-[#1d4ed8]">{block.text}</h4>;
    case "note": return <p className="text-[11px] text-[#475569]">{block.text}</p>;
    case "facts": return <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">{block.rows.map(([label, value]) => <Fragment key={label}>
      <dt className="font-semibold text-[#475569]">{label}</dt><dd className="whitespace-pre-line text-[#0f172a] [overflow-wrap:anywhere]">{value}</dd></Fragment>)}</dl>;
    case "table": return <TableBlock block={block} full={full} />;
    case "chart": return <figure className="break-inside-avoid">
      <figcaption className="text-xs font-bold text-[#334155]">{block.title}</figcaption>
      {/* An SVG image cannot run anything written into it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="h-auto w-full max-w-[34rem]" alt={`${block.title}: ${block.points.map(p => `${p.label} ${p.value}`).join(", ")}`} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(chartSvg(block))}`} />
    </figure>;
    case "images": return <div className="grid grid-cols-2 gap-2 @min-[30rem]:grid-cols-3">{block.items.map((item, i) => <figure key={i} className="break-inside-avoid">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="aspect-square w-full rounded-lg object-cover" src={item.src} alt={item.caption} />
      <figcaption className="text-[10px] text-[#475569] [overflow-wrap:anywhere]">{item.caption}</figcaption>
    </figure>)}</div>;
  }
}

/** `full` is the printed copy: every row, always as tables. */
export default function ReportSheet({ report, avatars = [], full = false }: { report: ReportDoc; avatars?: { src: string; name: string }[]; full?: boolean }) {
  return <article className="@container grid min-w-0 grid-cols-1 content-start gap-2 bg-[#ffffff] text-[#0f172a]" data-report-sheet>
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-extrabold text-[#0f172a] [overflow-wrap:anywhere]">{report.title}</h2>
        <p className="text-xs text-[#334155] [overflow-wrap:anywhere]">{report.subtitle}</p>
        <p className="text-[11px] text-[#64748b]">{report.generated}</p>
      </div>
      <div className="flex shrink-0 gap-1">{avatars.map(a =>
        // eslint-disable-next-line @next/next/no-img-element
        <img key={a.name} src={a.src} alt={a.name} className="size-12 rounded-full object-cover" />)}</div>
    </header>
    {report.blocks.map((block, i) => <BlockView key={i} block={block} index={i} full={full} />)}
  </article>;
}
