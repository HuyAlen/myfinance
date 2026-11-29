/** Each illustrated district is a navigation destination, never a financial metric. */
export const FINANCIAL_WORLD_ZONES = [
  { id: "wallets", label: "Ví tiền", href: "/wallets", description: "Quản lý số dư, chuyển tiền và đối soát các ví.", color: "#3E83C5", roof: "#B6D9F5", side: "#245E9B" },
  { id: "savings", label: "Tiết kiệm", href: "/savings", description: "Theo dõi tiền gửi, quỹ dự phòng và tích lũy.", color: "#3A9B87", roof: "#A9DCCC", side: "#236B60" },
  { id: "investments", label: "Đầu tư", href: "/investments", description: "Quản lý danh mục tài sản và tài khoản ngoại hối.", color: "#626DBB", roof: "#C4CBF1", side: "#424B91" },
  { id: "budgets", label: "Ngân sách", href: "/budgets", description: "Lập hạn mức và theo dõi mức chi tiêu.", color: "#BA8B43", roof: "#F4DDA9", side: "#8C652C" },
  { id: "overview", label: "Tổng quan", href: "/", description: "Xem bức tranh tài chính và dòng tiền trong kỳ.", color: "#487AA6", roof: "#B7D5E8", side: "#325B84" },
  { id: "goals", label: "Mục tiêu", href: "/goals", description: "Theo dõi các cột mốc tích lũy và mục tiêu tài chính.", color: "#A567A4", roof: "#E9C5E7", side: "#774478" },
] as const;

export type FinancialWorldZone = (typeof FINANCIAL_WORLD_ZONES)[number];
export type FinancialWorldZoneId = FinancialWorldZone["id"];
export const DEFAULT_FINANCIAL_WORLD_ZONE: FinancialWorldZoneId = "overview";

export function getFinancialWorldZone(id: FinancialWorldZoneId): FinancialWorldZone {
  return FINANCIAL_WORLD_ZONES.find((zone) => zone.id === id) ?? FINANCIAL_WORLD_ZONES[4];
}
