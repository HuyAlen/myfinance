import { isId } from "./familyCare";

/** The "new expense" round trip between Family Care and Transactions. Only ids
 * travel in the URL; amounts and notes never do. */
export type FamilyReturn = { childId: string; recordId: string; categoryId: string };

export function readFamilyReturn(params: { get: (name: string) => string | null }): FamilyReturn | null {
  if (params.get("familyReturn") !== "1") return null;
  const id = (name: string) => { const value = params.get(name); return isId(value) ? value as string : ""; };
  // A finance category id is database text, not a Family Care id.
  const category = params.get("familyCategory") ?? "";
  return { childId: id("familyChild"), recordId: id("familyRecord"), categoryId: category.length <= 80 ? category : "" };
}

export function familyReturnHref({ childId, recordId }: Pick<FamilyReturn, "childId" | "recordId">, txId: string) {
  const query = new URLSearchParams({ tab: "expenses", link: txId });
  if (childId) query.set("familyChild", childId);
  if (recordId) query.set("familyRecord", recordId);
  return `/family-care?${query}`;
}
