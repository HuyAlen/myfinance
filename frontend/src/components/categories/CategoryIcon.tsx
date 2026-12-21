import {
  Baby,
  Banknote,
  Building2,
  CarFront,
  Droplets,
  Folder,
  Gamepad2,
  Gift,
  HeartPulse,
  House,
  MoreHorizontal,
  ShoppingBag,
  Tag,
  Users,
  Utensils,
  Wifi,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Category } from "@/src/types/finance";

const CATEGORY_ICONS = {
  bonus: Gift,
  salary: Banknote,
  other: MoreHorizontal,
  housing: House,
  electricity: Zap,
  buildingFees: Building2,
  water: Droplets,
  food: Utensils,
  children: Baby,
  transport: CarFront,
  family: Users,
  entertainment: Gamepad2,
  shopping: ShoppingBag,
  internet: Wifi,
  health: HeartPulse,
  income: Tag,
  expense: Folder,
} as const;

type CategoryIconId = keyof typeof CATEGORY_ICONS;
export type CategoryIdentity = Pick<Category, "name" | "type">;

const incomeRules: readonly [CategoryIconId, readonly string[]][] = [
  ["bonus", ["bonus", "thuong", "tien thuong", "reward"]],
  ["salary", ["luong", "tien luong", "salary", "payroll"]],
];

// More specific names precede broad terms so combined categories keep a
// meaningful icon. Matching complete normalized words avoids substring hits.
const expenseRules: readonly [CategoryIconId, readonly string[]][] = [
  ["buildingFees", ["phi quan ly", "quan ly toa nha", "phi chung cu", "management fee"]],
  ["electricity", ["phi dien", "tien dien", "dien nang", "electricity", "electric bill"]],
  ["internet", ["internet", "wifi", "wi fi", "cap quang", "mang internet", "broadband"]],
  ["water", ["phi nuoc", "tien nuoc", "water bill"]],
  ["health", ["y te", "thuoc", "suc khoe", "kham benh", "benh vien", "health", "medical", "medicine"]],
  ["children", ["con cai", "tre em", "em be", "cham soc be", "bim sua", "children", "kids", "baby"]],
  ["family", ["gia dinh", "family"]],
  ["housing", ["nha o", "tien nha", "thue nha", "nha thue", "housing", "rent", "mortgage"]],
  ["food", ["an uong", "sinh hoat", "thuc pham", "an sang", "an trua", "an toi", "do an", "groceries", "food", "dining"]],
  ["transport", ["di lai", "giao thong", "xang xe", "gui xe", "taxi", "transport", "travel", "parking"]],
  ["entertainment", ["giai tri", "xem phim", "game", "entertainment", "leisure"]],
  ["shopping", ["mua sam", "tieu dung", "quan ao", "shopping"]],
];

export function getCategoryIconId(category: CategoryIdentity): CategoryIconId {
  const normalized = " " + category.name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim() + " ";
  const name = normalized.trim();
  if (["khac", "other", "thu nhap khac", "chi phi khac", "chi tieu khac", "danh muc khac"].includes(name)) return "other";
  if (category.type === "expense") {
    // Common standalone categories should also work without a "phí" prefix.
    if (name === "dien") return "electricity";
    if (name === "nuoc") return "water";
    if (name === "nha") return "housing";
  }
  const rules = category.type === "income" ? incomeRules : expenseRules;
  return rules.find(([, aliases]) =>
    aliases.some((alias) => normalized.includes(" " + alias + " ")),
  )?.[0] ?? category.type;
}

/** Semantic category artwork; its surrounding tile retains the planning-group color. */
export function CategoryIcon({
  category, size = "card",
}: {
  category?: CategoryIdentity | null;
  size?: "inline" | "card";
}) {
  if (!category) return null;
  const id = getCategoryIconId(category);
  const Icon = CATEGORY_ICONS[id];
  return <Icon data-category-icon={id} aria-hidden="true" className={size === "inline" ? "size-3.5 shrink-0" : "size-4 sm:size-5 shrink-0"} strokeWidth={2} />;
}

/** Same glyph beside a category name across dense lists, reports and charts. */
export function CategoryLabel({
  category, label, wrap = false,
}: {
  category?: CategoryIdentity | null;
  label?: ReactNode;
  wrap?: boolean;
}) {
  return (
    <span title={category?.name} className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle">
      <CategoryIcon category={category} size="inline" />
      <span className={wrap ? "min-w-0 whitespace-normal break-words" : "min-w-0 truncate"}>{label ?? category?.name ?? "Danh mục"}</span>
    </span>
  );
}

/** Preserve native select semantics while previewing its actual selected category. */
export function CategorySelectPreview({
  category, children,
}: {
  category?: CategoryIdentity | null;
  children: ReactNode;
}) {
  return (
    <span data-category-select-preview="true" className="flex w-full min-w-0 items-center gap-2 [&>select]:min-w-0 [&>select]:flex-1">
      {category ? <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><CategoryIcon category={category} size="inline" /></span> : null}
      {children}
    </span>
  );
}
