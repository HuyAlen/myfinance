/** Pictures are redrawn in the browser, which also drops EXIF data such as the location.
 * The original file never leaves the device. */
import { LIMITS } from "./familyCare";

/** Characters of the data URL; the full picture only loads in the viewer. */
export const PHOTO_LIMIT = 400_000;
export const PHOTO_INPUT_LIMIT = 25 * 1024 * 1024;
const THUMB_STEPS = [[320, 0.8], [240, 0.75], [160, 0.7]] as const;
const FULL_STEPS = [[1600, 0.82], [1280, 0.8], [1024, 0.75], [800, 0.7]] as const;

export function photoProblem(file: { type: string; size: number }) {
  if (file.type && !file.type.startsWith("image/")) return "Chỉ chọn được tệp ảnh.";
  if (file.size > PHOTO_INPUT_LIMIT) return "Ảnh quá lớn (tối đa 25 MB).";
  return null;
}

async function decode(file: File) {
  const problem = photoProblem(file);
  if (problem) throw new Error(problem);
  return createImageBitmap(file).catch(() => { throw new Error("Không đọc được ảnh. Hãy chọn tệp ảnh khác."); });
}
function encode(bitmap: ImageBitmap, steps: readonly (readonly [number, number])[], limit: number) {
  for (const [edge, quality] of steps) {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) break;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length <= limit) return data;
  }
  throw new Error("Ảnh quá chi tiết để lưu. Hãy chọn ảnh khác.");
}
export const thumbnail = async (file: File) => encode(await decode(file), THUMB_STEPS, LIMITS.image);
export async function albumPhoto(file: File) {
  const bitmap = await decode(file);
  return { thumb: encode(bitmap, THUMB_STEPS, LIMITS.image), full: encode(bitmap, FULL_STEPS, PHOTO_LIMIT) };
}
