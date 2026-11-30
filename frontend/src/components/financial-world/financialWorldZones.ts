/** A single landscape: each region links to its authoritative finance page. */
export const FINANCIAL_WORLD_ZONES = [
  { id: "overview", label: "Tài sản ròng", href: "/", description: "Tổng tài sản hiện tại trừ nợ phải trả.", anchor: { x: 500, y: 47, point: [500, 108], side: "center" } },
  { id: "wallets", label: "Thanh khoản", href: "/wallets", description: "Tiền trong ví, ngân hàng và ví điện tử có thể sử dụng ngay.", anchor: { x: 118, y: 145, point: [332, 237], side: "left" } },
  { id: "savings", label: "Tiết kiệm", href: "/savings", description: "Số dư tiết kiệm hiện tại, gồm cả quỹ dự phòng.", anchor: { x: 118, y: 280, point: [351, 322], side: "left" } },
  { id: "investments", label: "Đầu tư", href: "/investments", description: "Giá trị danh mục hiện tại, bao gồm Forex.", anchor: { x: 882, y: 262, point: [684, 264], side: "right" } },
  { id: "cashflow", label: "Dòng tiền trong kỳ", href: "/transactions", description: "Thu nhập trừ chi phí thực; không tính chuyển tiền nội bộ hay vốn luân chuyển.", anchor: { x: 500, y: 477, point: [507, 417], side: "center" } },
  { id: "budgets", label: "Ngân sách", href: "/budgets", description: "Theo dõi các hạn mức ngân sách tháng đã thiết lập.", anchor: { x: 882, y: 389, point: [725, 354], side: "right" } },
  { id: "debts", label: "Nợ phải trả", href: "/debts", description: "Dư nợ hiện tại, không phụ thuộc kỳ giao dịch.", anchor: { x: 118, y: 407, point: [304, 374], side: "left" } },
  { id: "goals", label: "Mục tiêu", href: "/goals", description: "Tiến độ tích lũy theo tổng số tiền mục tiêu.", anchor: { x: 882, y: 132, point: [675, 158], side: "right" } },
] as const;

export type FinancialWorldZone = (typeof FINANCIAL_WORLD_ZONES)[number];
export type FinancialWorldZoneId = FinancialWorldZone["id"];
export const DEFAULT_FINANCIAL_WORLD_ZONE: FinancialWorldZoneId = "overview";

export function getFinancialWorldZone(id: FinancialWorldZoneId): FinancialWorldZone {
  return FINANCIAL_WORLD_ZONES.find((zone) => zone.id === id) ?? FINANCIAL_WORLD_ZONES[0];
}
