import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import { CompositionPanel, legActions, offerChoices } from "@/components/deal/CompositionPanel";
import { CombinationView, OtherCombinations } from "@/components/deal/CombinationView";
import { DealCard } from "@/pages/DealBoard";
import { ReasonDialogHost } from "@/components/ReasonDialog";

const leg = (id: string, quantity: number) => ({ supplier_id: id, company_name: `${id} Mills`, quantity_mt: quantity,
  price_usd_per_mt: 500, port: "Mundra", verified: true, cost_usd_per_mt: 600, margin_usd: quantity * 100, margin_pct: 14.3 });
const combo = (...legs: ReturnType<typeof leg>[]) => ({ buyer_id: "B1", buyer_name: "Gulf Foods", buyer_price_usd_per_mt: 700,
  incoterm: "CIF", destination_port: "Jebel Ali", buyer_quantity_mt: 1000, quantity_mt: 1000, legs, revenue_usd: 700000,
  cost_usd: 600000, margin_usd: 100000, margin_pct: 14.3, probability: 0.62, expected_margin_usd: 62000 });
const later = new Date(Date.now() + 5 * 86400000).toISOString();
const offers = [
  { offer_id: "O1", side: "buyer", counterparty_id: "B1", company_name: "Gulf Foods", price_usd_per_mt: 700, quantity_mt: 1000, valid_until: later, verified: true, source: "reply", origin_deal_id: "D1" },
  { offer_id: "O2", side: "supplier", counterparty_id: "SA", company_name: "SA Mills", price_usd_per_mt: 500, quantity_mt: 800, valid_until: later, verified: false, source: "derived", origin_deal_id: "D1" },
];
const view = (over = {}) => ({ enabled: true, state: {}, live_offers: offers, legs: [], qc: null,
  thread_bounds: { "buyer:B1": { min_offer_usd_per_mt: 655 }, "supplier:SA": { max_fob_usd_per_mt: 540 } },
  result: { decision: "close_now", decision_reason: "an offer in it expires soon", best: combo(leg("SA", 800), leg("SB", 200)),
    best_single: null, alternatives: [], rejected: [], pending_quotes: 0, expected_gain_usd: 0, what_would_change: [] }, ...over });
const settings = { enabled: true, source: "console", updated_by: "ops", updated_at: "2026-12-30T10:00:00Z", max_suppliers: 3 };
const deal = (over = {}) => ({ deal_id: "D1", status: "MATCHING", buyer_candidates: [{ candidate_id: "B1", legal_name: "Gulf Foods", status: "interested" }],
  supplier_offers: [{ supplier_id: "SA", company_name: "SA Mills" }], ...over }) as never;

let current: unknown;
const show = (d = deal()) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  <MemoryRouter><CompositionPanel deal={d} /><ReasonDialogHost /></MemoryRouter></QueryClientProvider>);
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });
const confirm = () => fireEvent.click(screen.getByTestId("reason-confirm"));

beforeEach(() => {
  current = view();
  api.get.mockReset().mockImplementation(async (url: string) => ({ data: url.endsWith("/settings") ? settings : current }));
  api.post.mockReset().mockResolvedValue({ data: {} });
  api.put.mockReset().mockResolvedValue({ data: settings });
  for (const t of Object.values(toast)) t.mockReset();
});
afterEach(cleanup);

describe("the suppliers of one order", () => {
  const share = (id: string, over = {}) => ({ leg_id: `LEG-${id}`, supplier_id: id, company_name: `${id} Mills`, quantity_mt: 60,
    price_usd_per_mt: 500, status: "confirmed", rest_mt: 0, ...over });
  const order = () => show(deal({ status: "PO_ISSUED", market: "AE", supplier_legs: [{ leg_id: "LEG-SA", status: "confirmed" }] }));
  beforeEach(() => {
    current = view({ legs: [share("SA", { rest_mt: 40 }), share("SB", { rest_deal_id: "D9", rest_mt: 30 }), share("SC", { status: "declined", rest_mt: 50 })], result: null });
    api.get.mockImplementation(async (url: string) => ({ data: url.endsWith("/containers")
      ? { usd: 3000, suppliers: [{ leg_id: "LEG-SA", boxes: { "20DRY": 2, "40HC": 1 }, usd: 3000, usd_per_mt: 50, fill_pct: 71, fill_suggestion_mt: 16 }] }
      : current }));
  });

  it("names the cheapest containers of each supplier", async () => {
    order();
    expect((await screen.findByTestId("leg-containers")).textContent)
      .toBe("Cheapest containers: 2 × 20 ft + 1 × 40 ft high, $3,000.00 freight, 71 % full · room for 16 MT more at no extra freight");
  });

  it("looks for a second buyer once, and only for a supplier that is still in", async () => {
    api.post.mockResolvedValue({ data: { deal_id: "D7", buyers: 2, introductions: 1, quantity_mt: 40 } });
    order();
    fireEvent.click(await screen.findByText("Sell the other 40 MT"));
    await screen.findByTestId("reason-dialog");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D1/legs/LEG-SA/sell-rest", { market: "AE" }));
    expect(screen.queryByText("Sell the other 30 MT")).toBeNull();
    expect(screen.queryByText("Sell the other 50 MT")).toBeNull();
    expect(screen.getByText("A buyer for the rest is being looked for").getAttribute("href")).toBe("/deals/D9");
  });

  it("shows each supplier on the deal card", () => {
    render(<DealCard deal={deal({ status: "PO_ISSUED", hs_code: "100630", created_at: new Date().toISOString(),
      parties: [{ role: "buyer", legal_name: "Gulf Foods", country: "AE" }, { role: "supplier", legal_name: "SA Mills", country: "IN" }] })}
      suppliers={[{ name: "SA Mills", quantity_mt: 60, state: "inspection failed", problem: true }, { name: "SB Mills", quantity_mt: 40, state: "order sent", problem: false }]}
      onClick={() => {}} />, { wrapper: ({ children }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider> });
    expect(screen.getByTestId("card-suppliers").textContent).toBe("SA Mills · 60 MTinspection failedSB Mills · 40 MTorder sent");
    expect(screen.queryByText("↔")).toBeNull();
  });
});

describe("several suppliers for one buyer", () => {
  it("explains itself while off, and is switched on with a reason", async () => {
    current = view({ enabled: false, result: null });
    show();
    expect(await screen.findByText(/^Off\./)).toBeTruthy();
    expect(screen.queryByTestId("add-offer")).toBeNull();
    fireEvent.click(screen.getByTestId("composition-switch"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "large orders");
    confirm();
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/deals/composition/settings", { enabled: true, reason: "large orders" }));
  });

  it("shows offers with their limits and the best mix", async () => {
    show();
    const best = await screen.findByTestId("combination");
    expect(within(best).getByText("SA Mills")).toBeTruthy();
    expect(within(best).getByText("SB Mills")).toBeTruthy();
    expect(best.textContent).toContain("62%");
    expect(screen.getByTestId("other-combinations").textContent).toContain("No single supplier");
    expect(screen.getByTestId("offers-buyer").textContent).toContain("we can sell from $655.00");
    expect(screen.getByTestId("offers-supplier").textContent).toContain("we can pay up to $540.00");
    expect(screen.getByTestId("offers-supplier").textContent).toContain("not verified");
  });

  it("says when the approval is ready", async () => {
    api.post.mockResolvedValue({ data: { decision: "close_now", reason: "why", approval_id: "A1" } });
    show();
    fireEvent.click(await screen.findByTestId("recompose"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Ready for your approval", { description: "why" }));
  });

  it("records an offer heard by phone", async () => {
    show();
    fireEvent.click(await screen.findByTestId("add-offer"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "Mr Rao called");
    type("reason-field-who", "supplier:SA");
    type("reason-field-price", "490");
    type("reason-field-qty", "750");
    type("reason-field-until", "2027-01-20");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D1/firm-offers", expect.objectContaining({
      side: "supplier", counterparty_id: "SA", price_usd_per_mt: 490, quantity_mt: 750, valid_until: "2027-01-20T23:59:59Z" })));
    expect(api.post.mock.calls[0][1]).not.toHaveProperty("verified");
  });

  it("follows each supplier after the approval and sends an unsent request again", async () => {
    current = view({ result: null, live_offers: [], legs: [
      { leg_id: "L1", supplier_id: "SA", company_name: "SA Mills", quantity_mt: 800, price_usd_per_mt: 500, status: "requested", request_delivered: false, note: "request not sent: no trade mailbox" },
      { leg_id: "L2", supplier_id: "SB", company_name: "SB Mills", quantity_mt: 200, price_usd_per_mt: 510, status: "confirmed", po_id: "PO-2", po_ack: "awaiting", paid_usd: null },
    ] });
    api.post.mockResolvedValue({ data: { sent: false } });
    show(deal({ status: "NEGOTIATING", supplier_legs: [{ leg_id: "L1", status: "requested" }] }));
    const first = await screen.findByTestId("leg-L1");
    expect(first.textContent).toContain("request not sent");
    expect(screen.queryByTestId("composition-switch")).toBeNull();
    fireEvent.click(within(first).getByText("Send request again"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    fireEvent.click(within(first).getByText("Said no"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "no stock left");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D1/legs/L1/answer", { answer: "declined", reason: "no stock left" }));
    const second = screen.getByTestId("leg-L2");
    expect(second.textContent).toContain("paid unknown");
    expect(within(second).getByText("Accepted the PO")).toBeTruthy();
  });

  it("stays away from a one-supplier deal", () => {
    show(deal({ status: "NEGOTIATING" }));
    expect(screen.queryByTestId("composition-panel")).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("offers only what a share still allows", () => {
    expect(legActions({ status: "declined" })).toEqual({ answer: false, poAck: false, cancel: false });
    expect(legActions({ status: "confirmed", po_id: "P", po_ack: "acknowledged" }).poAck).toBe(false);
    expect(offerChoices(deal({ buyer_candidates: [{ candidate_id: "B2", legal_name: "No", status: "declined" }] })).map((c) => c.value)).toEqual(["supplier:SA"]);
  });

  it("warns when the mix delivers less than the buyer asked", () => {
    render(<><CombinationView combination={{ ...combo(leg("SA", 900)), quantity_mt: 900 }} />
      <OtherCombinations best={combo(leg("SA", 900))} single={null} alternatives={[combo(leg("SC", 1000))]} /></>);
    expect(screen.getByTestId("combination").textContent).toContain("asked for 1,000 MT");
    expect(screen.getByTestId("other-combinations").textContent).toContain("Next best: Gulf Foods with SC Mills");
  });
});
