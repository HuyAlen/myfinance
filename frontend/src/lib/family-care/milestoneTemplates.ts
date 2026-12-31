/** Optional observation ideas, translated (unofficially, shortened) from the CDC "Learn the Signs.
 * Act Early." checklists. Each CDC age lists what most children (75% or more) can do by that age.
 * They are reference material, not a screening tool or a requirement, and CDC does not endorse this app.
 * The split of CDC's movement items into gross, fine and self-care groups is this app's own.
 * Source pages updated 16/05/2026, read 31/12/2026. */
import type { DevCategory } from "./development";

export const TEMPLATE_SOURCE = { name: "CDC · Learn the Signs. Act Early.", url: "https://www.cdc.gov/act-early/milestones/index.html", updated: "16/05/2026" };
export const AGE_GROUPS = [
  ["0-6", "0–6 tháng"], ["6-12", "6–12 tháng"], ["12-18", "12–18 tháng"],
  ["18-24", "18–24 tháng"], ["2-3", "2–3 tuổi"], ["3-5", "3–5 tuổi"],
] as const;
export type AgeGroup = typeof AGE_GROUPS[number][0];

export type MilestoneTemplate = { id: string; group: AgeGroup; month: number; category: DevCategory; name: string; url: string };

const PAGE: Record<number, string> = { 2: "2-months", 4: "4-months", 6: "6-months", 9: "9-months", 12: "1-year", 15: "15-months", 18: "18-months", 24: "2-years", 30: "30-months", 36: "3-years", 48: "4-years", 60: "5-years" };
const group = (month: number): AgeGroup => month <= 6 ? "0-6" : month <= 12 ? "6-12" : month <= 18 ? "12-18" : month <= 24 ? "18-24" : month <= 36 ? "2-3" : "3-5";

const ITEMS: readonly (readonly [number, DevCategory, string])[] = [
  [2, "social", "Nhìn vào mặt người đối diện"], [2, "social", "Cười khi được trò chuyện hoặc cười với bé"],
  [2, "language", "Phản ứng với âm thanh lớn"], [2, "gross", "Giữ đầu ngẩng khi nằm sấp"], [2, "fine", "Mở bàn tay trong chốc lát"],
  [4, "language", "Phát âm “ô”, “a” (ê a)"], [4, "language", "Quay đầu về phía giọng nói của người thân"],
  [4, "gross", "Giữ đầu vững khi được bế"], [4, "fine", "Cầm đồ chơi khi đặt vào tay"],
  [6, "social", "Nhận biết người quen"], [6, "language", "Thay phiên phát âm thanh với người lớn"],
  [6, "cognitive", "Với tay lấy đồ chơi mình thích"], [6, "gross", "Lẫy từ nằm sấp sang nằm ngửa"],

  [9, "social", "Quay lại khi được gọi tên"], [9, "social", "Cười khi chơi ú òa"],
  [9, "language", "Phát nhiều âm như “mamama”, “bababa”"], [9, "cognitive", "Tìm đồ vật vừa rơi khuất tầm mắt"],
  [9, "gross", "Ngồi không cần đỡ"], [9, "gross", "Tự chuyển sang tư thế ngồi"], [9, "fine", "Chuyển đồ vật từ tay này sang tay kia"],
  [12, "social", "Chơi trò tương tác, như vỗ tay theo bài hát"], [12, "language", "Vẫy tay chào tạm biệt"],
  [12, "language", "Gọi bố hoặc mẹ bằng một từ riêng"], [12, "cognitive", "Tìm đồ chơi đã thấy bạn giấu"],
  [12, "gross", "Vịn đứng dậy"], [12, "gross", "Đi men theo đồ đạc"], [12, "fine", "Nhặt vật nhỏ bằng ngón cái và ngón trỏ"],

  [15, "social", "Đưa cho bạn xem món đồ bé thích"], [15, "language", "Chỉ tay để xin hoặc nhờ giúp"],
  [15, "cognitive", "Xếp chồng ít nhất hai vật nhỏ"], [15, "gross", "Tự bước vài bước"], [15, "selfcare", "Dùng ngón tay tự bốc ăn"],
  [18, "social", "Chỉ cho bạn xem điều thú vị"], [18, "language", "Cố nói từ ba từ trở lên ngoài “mẹ”, “bố”"],
  [18, "cognitive", "Bắt chước bạn làm việc nhà"], [18, "gross", "Đi mà không cần vịn"], [18, "fine", "Vẽ nguệch ngoạc"], [18, "selfcare", "Thử dùng thìa"],

  [24, "social", "Để ý khi người khác đau hoặc buồn"], [24, "language", "Nói ít nhất hai từ ghép lại"],
  [24, "cognitive", "Chơi nhiều đồ chơi cùng lúc"], [24, "gross", "Chạy"], [24, "gross", "Đá bóng"], [24, "selfcare", "Ăn bằng thìa"],

  [30, "social", "Chơi cạnh và đôi khi chơi cùng bạn"], [30, "language", "Nói được khoảng 50 từ"],
  [30, "cognitive", "Chơi giả vờ, như cho búp bê ăn"], [30, "gross", "Nhảy bật cả hai chân"], [30, "fine", "Lật từng trang sách"], [30, "selfcare", "Tự cởi một số quần áo"],
  [36, "social", "Chú ý đến bạn khác và chơi cùng"], [36, "language", "Trò chuyện qua lại ít nhất hai lượt"],
  [36, "cognitive", "Vẽ hình tròn khi được làm mẫu"], [36, "fine", "Xâu hạt lớn hoặc mì ống"], [36, "selfcare", "Tự mặc một số quần áo"], [36, "selfcare", "Dùng nĩa"],

  [48, "social", "An ủi người đang đau hoặc buồn"], [48, "language", "Nói câu từ bốn từ trở lên"],
  [48, "cognitive", "Gọi tên vài màu sắc"], [48, "gross", "Bắt được bóng lớn trong phần lớn lần thử"], [48, "fine", "Cầm bút bằng các ngón tay và ngón cái"], [48, "selfcare", "Tự lấy thức ăn hoặc rót nước, có người lớn trông"],
  [60, "social", "Làm theo luật hoặc chờ đến lượt khi chơi"], [60, "language", "Kể chuyện có ít nhất hai sự việc"],
  [60, "cognitive", "Đếm đến 10"], [60, "gross", "Nhảy lò cò một chân"], [60, "fine", "Viết được vài chữ trong tên mình"], [60, "selfcare", "Cài được một số cúc áo"],
];

export const MILESTONE_TEMPLATES: readonly MilestoneTemplate[] = ITEMS.map(([month, category, name], index) => ({
  id: `cdc-${month}-${index}`, group: group(month), month, category, name, url: `https://www.cdc.gov/act-early/milestones/${PAGE[month]}.html`,
}));
/** Short examples offered in the form, with no age attached. */
export const EXAMPLE_MILESTONES: readonly (readonly [DevCategory, string])[] = [
  ["gross", "Tự ngồi"], ["gross", "Biết bò"], ["gross", "Tự đứng"], ["gross", "Những bước đi đầu tiên"], ["language", "Nói từ đầu tiên"],
  ["social", "Biết chỉ tay"], ["social", "Biết vẫy tay chào"], ["selfcare", "Tự cầm thìa"], ["cognitive", "Nhận biết người thân"], ["social", "Chơi tương tác"],
];
