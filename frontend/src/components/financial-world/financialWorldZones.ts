/** A single landscape: each region links to its authoritative finance page. */
export const FINANCIAL_WORLD_ZONES = [
  { id: "overview", label: "Tài sản ròng", href: "/", description: "Tổng tài sản hiện tại trừ nợ phải trả.", position: "xl:col-start-2 xl:row-start-1", marker: "1" },
  { id: "wallets", label: "Thanh khoản", href: "/wallets", description: "Tiền trong ví, ngân hàng và ví điện tử có thể sử dụng ngay.", position: "xl:col-start-1 xl:row-start-1", marker: "2" },
  { id: "savings", label: "Tiết kiệm", href: "/savings", description: "Số dư tiết kiệm hiện tại, gồm cả quỹ dự phòng.", position: "xl:col-start-1 xl:row-start-2", marker: "3" },
  { id: "investments", label: "Đầu tư", href: "/investments", description: "Giá trị danh mục hiện tại, bao gồm Forex.", position: "xl:col-start-3 xl:row-start-1", marker: "4" },
  { id: "cashflow", label: "Dòng tiền trong kỳ", href: "/transactions", description: "Thu nhập trừ chi phí thực; không tính chuyển tiền nội bộ hay vốn luân chuyển.", position: "xl:col-start-2 xl:row-start-3", marker: "5" },
  { id: "budgets", label: "Ngân sách", href: "/budgets", description: "Theo dõi các hạn mức ngân sách tháng đã thiết lập.", position: "xl:col-start-3 xl:row-start-3", marker: "6" },
  { id: "debts", label: "Nợ phải trả", href: "/debts", description: "Dư nợ hiện tại, không phụ thuộc kỳ giao dịch.", position: "xl:col-start-1 xl:row-start-3", marker: "7" },
  { id: "goals", label: "Mục tiêu", href: "/goals", description: "Tiến độ tích lũy theo tổng số tiền mục tiêu.", position: "xl:col-start-3 xl:row-start-2", marker: "8" },
] as const;

export type FinancialWorldZone = (typeof FINANCIAL_WORLD_ZONES)[number];
export type FinancialWorldZoneId = FinancialWorldZone["id"];
export const DEFAULT_FINANCIAL_WORLD_ZONE: FinancialWorldZoneId = "overview";

export function getFinancialWorldZone(id: FinancialWorldZoneId): FinancialWorldZone {
  return FINANCIAL_WORLD_ZONES.find((zone) => zone.id === id) ?? FINANCIAL_WORLD_ZONES[0];
}
