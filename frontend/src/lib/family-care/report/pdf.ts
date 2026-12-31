/** A4 PDF drawn on the device. pdfmake and its fonts (which cover Vietnamese) are
 * downloaded only when a PDF is asked for. */
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import { chartSvg } from "./chart";
import { cellText, type Block, type ReportDoc } from "./model";

/** Gives a very long unbroken word places to wrap, so it cannot run off the page. */
export const wrappable = (text: string) => text.replace(/\S{24}(?=\S)/g, "$&\u200B");
const usable = (src: string) => /^data:image\/(jpeg|png);base64,/.test(src);

function content(block: Block, index: number): Content {
  switch (block.type) {
    case "heading": return { text: wrappable(block.text), style: block.level === 1 ? "h1" : "h2", headlineLevel: block.level, ...block.newPage && index ? { pageBreak: "before" as const } : {} };
    case "note": return { text: wrappable(block.text), style: "note" };
    case "facts": return { table: { widths: [120, "*"], body: block.rows.map(([label, value]) => [{ text: label, style: "label" }, wrappable(value)]) }, layout: "noBorders" };
    case "table": return {
      table: {
        headerRows: 1, dontBreakRows: true, keepWithHeaderRows: 1,
        widths: block.columns.map(c => c.kind === "text" && c.label !== "±" ? "*" : "auto"),
        body: [block.columns.map(c => ({ text: c.label, style: "label" })),
          ...block.rows.map(row => row.map((value, i) => ({ text: wrappable(cellText(value, block.columns[i].kind)), alignment: block.columns[i].kind === "money" || block.columns[i].kind === "number" ? "right" as const : "left" as const })))],
      },
      layout: "lightHorizontalLines", fontSize: block.columns.length > 6 ? 8 : 9,
    };
    case "chart": return { unbreakable: true, margin: [0, 6, 0, 0], stack: [{ text: block.title, style: "label" }, { svg: chartSvg(block), width: 500 }] };
    case "images": {
      const items = block.items.filter(i => usable(i.src));
      const rows = Array.from({ length: Math.ceil(items.length / 3) }, (_, r) => items.slice(r * 3, r * 3 + 3));
      return rows.map(row => ({ unbreakable: true, columnGap: 8, margin: [0, 6, 0, 0] as [number, number, number, number],
        columns: [0, 1, 2].map(i => row[i] ? { width: "*", stack: [{ image: row[i].src, fit: [160, 160] as [number, number] }, { text: wrappable(row[i].caption), style: "note" }] } : { width: "*", text: "" }) }));
    }
  }
}

export function pdfDefinition(report: ReportDoc): TDocumentDefinitions {
  return {
    pageSize: "A4", pageOrientation: report.landscape ? "landscape" : "portrait", pageMargins: [32, 36, 32, 40],
    info: { title: report.title },
    content: [{ text: report.title, style: "title" }, { text: wrappable(report.subtitle), style: "note" }, { text: report.generated, style: "note" },
      ...report.blocks.map(content)],
    footer: (page, count) => ({ text: `${report.title} · Trang ${page}/${count}`, alignment: "center", fontSize: 8, color: "#64748b", margin: [0, 12, 0, 0] }),
    // A heading is not left alone at the foot of a page.
    pageBreakBefore: (node, nodes) => Boolean(node.headlineLevel) && (node.startPosition.verticalRatio > 0.88 || nodes.getFollowingNodesOnPage().length === 0),
    defaultStyle: { fontSize: 9, color: "#0f172a", lineHeight: 1.15 },
    styles: {
      title: { fontSize: 17, bold: true }, h1: { fontSize: 13, bold: true, margin: [0, 12, 0, 4] }, h2: { fontSize: 10.5, bold: true, margin: [0, 8, 0, 3] },
      label: { bold: true, color: "#334155" }, note: { fontSize: 8, color: "#475569", margin: [0, 2, 0, 0] },
    },
  };
}

export async function buildPdf(report: ReportDoc): Promise<Blob> {
  const [{ default: pdfMake }, { default: fonts }] = await Promise.all([import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts")]);
  pdfMake.addVirtualFileSystem(fonts);
  return pdfMake.createPdf(pdfDefinition(report)).getBlob();
}
