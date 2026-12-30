import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Opportunity, OpportunityProfit } from "@/api/types";
import { clearsBaseFloor, ProfitPanel } from "@/pages/OpportunityRadar";

afterEach(cleanup);

const profit: OpportunityProfit = {
  estimated: true, container_mt: 20, lot_mt: 20, lot_basis: "one container", p_close_basis: [],
  buyer_price_usd_per_mt: 470, supplier_price_usd_per_mt: 370, margin_floor_pct: 8,
  buyer_min_cif_usd_per_mt: 546.97, supplier_max_fob_usd_per_mt: 300.35,
};

it("shows independent price changes to cents even if incentives lift projected margin", () => {
  const p = { ...profit, meets_floor: true };
  render(<ProfitPanel opp={{ profit: p } as Opportunity} />);
  expect(clearsBaseFloor(p)).toBe(false);
  expect(screen.getByText("Raise buyer price by $76.97/MT")).toBeTruthy();
  expect(screen.getByText("Cut supplier price by $69.65/MT")).toBeTruthy();
});

it("includes exact floor prices and excludes missing estimates", () => {
  expect(clearsBaseFloor({ ...profit, buyer_price_usd_per_mt: 546.97 })).toBe(true);
  expect(clearsBaseFloor(null)).toBe(false);
  const legacy = { ...profit, buyer_min_cif_usd_per_mt: undefined };
  render(<ProfitPanel opp={{ profit: legacy } as Opportunity} />);
  expect(screen.queryByTestId("negotiation-targets")).toBeNull();
  expect(clearsBaseFloor(legacy)).toBe(false);
});
