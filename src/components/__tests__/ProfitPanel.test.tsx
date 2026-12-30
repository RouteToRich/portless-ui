import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Opportunity, OpportunityProfit } from "@/api/types";
import { ProfitInputsStatus } from "@/components/ProfitInputs";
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

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { is_portless: false } }) }));

const withQuery = (ui: ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

it("shows an unconfirmed incentive, the index freight and the duty without adding them to the margin", () => {
  const p: OpportunityProfit = {
    ...profit, buyer_price_basis: "india_exports", buyer_price_note: "India shipped 2,407 MT there",
    supplier_price_basis: "supplier_listings", margin_usd_per_mt: 100,
    incentive_potential_usd_per_mt: 31.5, incentive_potential_basis: "RoDTEP 0.9%",
    freight_benchmark_usd_per_mt: 352, freight_benchmark_note: "KCCI Middle East",
    margin_at_freight_benchmark_usd_per_mt: -120,
  };
  const tariff = { note: "US duty on Indian goods 10.9%", extra_duty_pct: 10 };
  withQuery(<ProfitPanel opp={{ profit: p, hs_code: "090422", tariff_data: tariff } as unknown as Opportunity} />);
  expect(screen.getByTestId("incentive-upside").textContent).toContain("$31.50/MT possible");
  expect(screen.queryByText("Confirm we can claim it")).toBeNull();
  expect(screen.getByText("Margin if freight costs the container index")).toBeTruthy();
  expect(screen.getByText("US duty on Indian goods 10.9%")).toBeTruthy();
  expect(screen.getByText(/India shipped 2,407 MT there/)).toBeTruthy();
});

it("names each source of a price refresh and the one that failed", () => {
  render(<ProfitInputsStatus state={{
    running: false, finished_at: new Date().toISOString(), opportunities: 12, changed: 9,
    steps: { listings: { status: "ok", detail: "asking prices for 4 products" }, us_duty: { status: "failed", detail: "no answer" } },
  }} />);
  expect(screen.getByText(/9 of 12 opportunities changed/)).toBeTruthy();
  expect(screen.getByText(/asking prices for 4 products/)).toBeTruthy();
  expect(screen.getByText(/no answer/)).toBeTruthy();
  cleanup();
  render(<ProfitInputsStatus state={{ running: false }} />);
  expect(screen.queryByTestId("profit-inputs")).toBeNull();
});
