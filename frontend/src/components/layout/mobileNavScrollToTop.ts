/** Reset the persistent authenticated scroll owner, not the locked document. */
export function scrollMobileNavigationToTop(
  root: { querySelector(selector: string): Pick<Element, "scrollTo"> | null } = document,
) {
  root.querySelector("main.finance-main")?.scrollTo({
    top: 0,
    behavior: "instant",
  });
}
