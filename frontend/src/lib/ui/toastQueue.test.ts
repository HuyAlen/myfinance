import { describe, expect, it } from "vitest";
import { appendToastNotice, normalizeToast, shouldAutoDismissToast, TOAST_LIMIT } from "./toastQueue";

describe("P3 feedback queue", () => {
  it("keeps the original message/description/title fallback and maps destructive errors", () => {
    expect(normalizeToast("Đã lưu", 1)).toEqual({id:1, variant:"info", title:"Thông báo", message:"Đã lưu"});
    expect(normalizeToast({title:"Lưu giao dịch", message:"Không lưu được", variant:"destructive"}, 2))
      .toEqual({id:2, variant:"error", title:"Lưu giao dịch", message:"Không lưu được"});
    expect(normalizeToast({description:"Thông tin"}, 3).message).toBe("Thông tin");
    expect(normalizeToast({title:"Tiêu đề"}, 4).message).toBe("Tiêu đề");
  });
  it("deduplicates repeated messages and keeps the bounded latest queue", () => {
    const rows = Array.from({length:8}, (_, i) => normalizeToast({message:"M-"+i,variant:"success"},i));
    const result = rows.reduce((previous, row) => appendToastNotice(previous,row), [] as typeof rows);
    expect(result.map(row => row.id)).toEqual([5,6,7]);
    expect(result).toHaveLength(TOAST_LIMIT);
    const repeated = appendToastNotice(result,normalizeToast({message:"M-6",variant:"success"},8));
    expect(repeated.map(row => row.id)).toEqual([5,7,8]);
    expect(result.map(row => row.id)).toEqual([5,6,7]);
  });
  it("does not auto-dismiss errors or warnings", () => {
    expect(shouldAutoDismissToast("error")).toBe(false);
    expect(shouldAutoDismissToast("warning")).toBe(false);
    expect(shouldAutoDismissToast("success")).toBe(true);
    expect(shouldAutoDismissToast("info")).toBe(true);
  });
});
