/** Kept apart from pdf.ts: the worker imports that file, and a file that starts the
 *  worker it is bundled into makes the production build loop forever. */
import { buildPdf } from "./pdf";
import type { ReportDoc } from "./model";

/** The same PDF built in a worker; aborting stops the work itself. */
export function buildPdfInWorker(report: ReportDoc, signal: AbortSignal) {
  return new Promise<Blob>((resolve, reject) => {
    const worker = new Worker(new URL("./pdf.worker.ts", import.meta.url), { type: "module" });
    const finish = (blob: Blob | null) => {
      worker.terminate();
      signal.removeEventListener("abort", abort);
      if (blob) resolve(blob); else reject(new Error("Không tạo được PDF."));
    };
    const abort = () => finish(null);
    signal.addEventListener("abort", abort);
    worker.onmessage = ({ data }: MessageEvent<{ blob: Blob | null }>) => finish(data.blob);
    // A browser that cannot start the worker still gets its PDF, on the main thread.
    worker.onerror = () => { worker.terminate(); buildPdf(report).then(blob => finish(signal.aborted ? null : blob), () => finish(null)); };
    if (signal.aborted) abort(); else worker.postMessage(report);
  });
}
