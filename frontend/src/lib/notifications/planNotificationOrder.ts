/** Where personal plan reminders sit in the bell relative to finance alerts. */
type Orderable = { id: string; kind?: string; priority?: string; plan?: { now: boolean } };
export type NotificationSection = "top" | "plan-now" | "finance" | "plan";
const ORDER: readonly NotificationSection[] = ["top", "plan-now", "finance", "plan"];
const LABELS: Record<NotificationSection, string> = { top: "", "plan-now": "Kế hoạch cần làm ngay", finance: "Tài chính", plan: "Kế hoạch sắp tới & cập nhật" };

/** Urgent finance alerts and invitations stay first; overdue and due-today plan items come next. */
export function notificationSection(item: Orderable): NotificationSection {
  if (item.kind === "plan") return item.plan?.now ? "plan-now" : "plan";
  return item.priority === "urgent" || item.id.startsWith("household-invite-") ? "top" : "finance";
}
/** Stable within a section, so the existing newest-first order is kept. */
export function orderBySection<T extends Orderable>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => ORDER.indexOf(notificationSection(a)) - ORDER.indexOf(notificationSection(b)));
}
/** Heading to show above an item. A list without plan reminders gets none. */
export function sectionHeadings(items: readonly Orderable[]): Map<string, { section: NotificationSection; label: string }> {
  const headings = new Map<string, { section: NotificationSection; label: string }>();
  let previous: NotificationSection | null = null, hasPlan = false;
  for (const item of items) {
    const section = notificationSection(item);
    if (section === previous) continue;
    previous = section;
    hasPlan ||= section === "plan-now" || section === "plan";
    if (LABELS[section] && (section !== "finance" || hasPlan)) headings.set(item.id, { section, label: LABELS[section] });
  }
  return headings;
}
