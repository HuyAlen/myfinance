/** Hands a generated file to the device. The object URL lives only long enough to start the save. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export const canShare = (file: File) => typeof navigator.share === "function" && Boolean(navigator.canShare?.({ files: [file] }));
/** Only ever on a tap; the parent picks where it goes in the system sheet. */
export async function share(file: File) {
  await navigator.share({ files: [file] }).catch((e: unknown) => { if ((e as { name?: string }).name !== "AbortError") throw e; });
}
