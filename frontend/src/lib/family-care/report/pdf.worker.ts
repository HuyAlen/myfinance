/** Draws the PDF off the main thread, so the page stays responsive and can cancel. */
import { buildPdf } from "./pdf";
import type { ReportDoc } from "./model";

self.onmessage = async ({ data }: MessageEvent<ReportDoc>) => {
  try { self.postMessage({ blob: await buildPdf(data) }); }
  catch { self.postMessage({ blob: null }); }
};
