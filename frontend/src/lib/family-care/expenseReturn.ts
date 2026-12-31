import { isId } from "./familyCare";

/** The "new expense" round trip between Family Care and Transactions. Only ids
 * travel in the URL; amounts and notes never do. */
export type FamilyReturn = { childId: string; recordId: string };

export function readFamilyReturn(params: { get: (name: string) => string | null }): FamilyReturn | null {
  if (params.get("familyReturn") !== "1") return null;
  const id = (name: string) => { const value = params.get(name); return isId(value) ? value as string : ""; };
  return { childId: id("familyChild"), recordId: id("familyRecord") };
}

export function familyReturnHref({ childId, recordId }: FamilyReturn, txId: string) {
  const query = new URLSearchParams({ tab: "expenses", link: txId });
  if (childId) query.set("familyChild", childId);
  if (recordId) query.set("familyRecord", recordId);
  return `/family-care?${query}`;
}
