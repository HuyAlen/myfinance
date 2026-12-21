import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Category } from "@/src/types/finance";
import { CategoryIcon, getCategoryIconId } from "./CategoryIcon";

const categories: [string, Category["type"], string][] = [
  ["Bonus", "income", "bonus"],
  ["Khác", "income", "other"],
  ["Lương", "income", "salary"],
  ["Nhà Ở", "expense", "housing"],
  ["Phí Điện", "expense", "electricity"],
  ["Phí Quản Lý / Nước / Gửi Xe", "expense", "buildingFees"],
  ["Ăn Uống + Sinh Hoạt", "expense", "food"],
  ["Con Cái (Sữa + Tã + Phát Sinh)", "expense", "children"],
  ["Đi Lại", "expense", "transport"],
  ["Gia Đình Phát Sinh", "expense", "family"],
  ["Giải Trí Linh Hoạt", "expense", "entertainment"],
  ["Mua Sắm Tiêu Dùng", "expense", "shopping"],
  ["Phí Internet", "expense", "internet"],
  ["Y Tế Thuốc", "expense", "health"],
];

describe("semantic category icon presentation", () => {
  it.each(categories)("renders a distinct semantic icon for %s", (name, type, id) => {
    const category = { name, type };
    expect(getCategoryIconId(category)).toBe(id);
    const html = renderToStaticMarkup(<CategoryIcon category={category} />);
    expect(html).toContain("<svg");
    expect(html).toContain('data-category-icon="' + id + '"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("size-4 sm:size-5");
  });

  it("has a different icon identity for all fourteen visible categories", () => {
    expect(new Set(categories.map(([name, type]) => getCategoryIconId({ name, type }))).size).toBe(categories.length);
  });

  it("normalizes diacritics, punctuation, capitalization and complete words", () => {
    expect(getCategoryIconId({ name: "  PHÍ---ĐIỆN ", type: "expense" })).toBe("electricity");
    expect(getCategoryIconId({ name: "Tien nuoc", type: "expense" })).toBe("water");
    expect(getCategoryIconId({ name: "Điện", type: "expense" })).toBe("electricity");
    expect(getCategoryIconId({ name: "Chi phí khác", type: "expense" })).toBe("other");
    expect(getCategoryIconId({ name: "THUONG tet", type: "income" })).toBe("bonus");
    expect(getCategoryIconId({ name: "Điện thoại", type: "expense" })).toBe("expense");
    expect(getCategoryIconId({ name: "Khác biệt tùy chỉnh", type: "expense" })).toBe("expense");
    expect(getCategoryIconId({ name: "Thẻ gamecard", type: "expense" })).toBe("expense");
  });

  it("keeps a safe type-specific fallback for custom category names", () => {
    expect(getCategoryIconId({ name: "Dự án ABC", type: "income" })).toBe("income");
    expect(getCategoryIconId({ name: "Dự án ABC", type: "expense" })).toBe("expense");
    expect(getCategoryIconId({ name: "Lương", type: "expense" })).toBe("expense");
  });

  it("uses the icon on individual category cards while retaining planning-group colors", () => {
    const source = readFileSync(path.resolve(__dirname, "CategoriesPage.tsx"), "utf8");
    const start = source.indexOf("{filteredCategories.map((category) => {");
    const end = source.indexOf("{/* FINANCE-DATA-1B", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const cards = source.slice(start, end);
    expect(cards).toContain("<CategoryIcon category={category} />");
    expect(cards).toContain("${meta.iconBg}");
    expect(cards).not.toContain("<Tag size={16} />");
    expect(cards).not.toContain("<Folder size={16} />");
    expect(cards).toContain("<CategoryDefaultWallet category={category} wallets={wallets} />");
  });
});
