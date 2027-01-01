import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import { ConnectionsCard } from "@/components/ConnectionsCard";
import { TelegramCard } from "@/components/TelegramCard";
import { LimitsCard } from "@/components/deal/LimitsCard";
import { StandingOrderButton, StandingOrdersCard, rhythm, standingBody } from "@/components/deal/StandingOrders";
import { ReasonDialogHost } from "@/components/ReasonDialog";

const show = (el: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  <MemoryRouter>{el}<ReasonDialogHost /></MemoryRouter></QueryClientProvider>);
const type = (name: string, value: string) => fireEvent.change(screen.getByTestId(`reason-field-${name}`), { target: { value } });
const confirm = () => fireEvent.click(screen.getByTestId("reason-confirm"));
const gives = (data: unknown) => api.get.mockResolvedValue({ data });

beforeEach(() => {
  for (const f of [...Object.values(api), ...Object.values(toast)]) f.mockReset();
  for (const f of [api.post, api.put, api.delete]) f.mockResolvedValue({ data: {} });
});
afterEach(cleanup);

describe("deal limits", () => {
  const deal = (status = "NEGOTIATING") => ({ deal_id: "D1", status }) as never;
  const now = { sell: 900, buy: 600, quantity_mt: 50, cost_usd: 40000, margin_pct: 11.1 };
  const limits = { min_margin_pct: 10, max_cost_usd: 45000, max_payment_usd: 20000, pay_new_suppliers: false,
    expires_at: "2027-04-29T00:00:00Z", set_by: "ops@portless.test", set_at: "2026-12-30T00:00:00Z", reason: "steady buyer" };

  it("sets limits; without a payment limit every payment still asks", async () => {
    gives({ limits: null, active: false, floor_pct: 8, now, two_people_from_usd: null });
    show(<LimitsCard deal={deal()} />);
    fireEvent.click(await screen.findByTestId("limits-set"));
    type("margin", "10"); type("cost", "45000");
    expect((screen.getByTestId("reason-confirm") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("reason-text"), { target: { value: "steady buyer" } });
    confirm();
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/deals/D1/limits",
      { min_margin_pct: 10, max_cost_usd: 45000, reason: "steady buyer", days: 120 }));
  });

  it("says what runs by itself, and when the deal is outside", async () => {
    gives({ limits, active: true, floor_pct: 8, now: { ...now, margin_pct: 9 }, two_people_from_usd: 50000 });
    show(<LimitsCard deal={deal()} />);
    const card = await screen.findByTestId("deal-limits");
    expect(card.textContent).toContain("except the first one to a supplier we never paid");
    expect(card.textContent).toContain("always need two people");
    expect(screen.getByTestId("limits-now").textContent).toContain("Outside the limits");
  });

  it("shows a failed read and stays away from a finished deal", async () => {
    api.get.mockRejectedValue(new Error("down"));
    show(<LimitsCard deal={deal()} />);
    expect(await screen.findByTestId("limits-error")).toBeTruthy();
    cleanup();
    show(<LimitsCard deal={deal("PAID")} />);
    expect(screen.queryByTestId("deal-limits")).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});

describe("standing orders", () => {
  const order = { order_id: "SO-1", buyer: "Gulf Foods", hs_code: "100630", market: "AE", quantity_mt: 50, every: "month", interval: 1,
    next_date: "2027-01-15", max_orders: 12, opened: 2, buyer_price_usd: null, limits: null, status: "active",
    runs: [{ due: "2026-12-15", at: "", deal_id: null, problem: "No offer sent: no price." }] };

  it("starts one from a completed deal", async () => {
    api.post.mockResolvedValue({ data: order });
    show(<StandingOrderButton dealId="D1" quantityMt={50} />);
    fireEvent.click(screen.getByTestId("standing-order"));
    await screen.findByTestId("reason-dialog");
    type("next", "2027-01-15"); type("price", "905"); confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D1/standing-order",
      { quantity_mt: 50, every: "month", interval: 1, next_date: "2027-01-15", buyer_price_usd: 905 }));
  });

  it("never sends half a set of limits", () => {
    const v = { qty: "50", every: "week-2", next: "2027-01-15", newSupplier: "" };
    expect(standingBody({ ...v, margin: "10" })).toContain("both");
    expect(standingBody({ ...v, payment: "5000" })).toContain("payment limit needs");
    expect(standingBody({ ...v, margin: "10", cost: "45000", payment: "5000", newSupplier: "pay", count: "6", end: "2027-12-31" })).toEqual({
      quantity_mt: 50, every: "week", interval: 2, next_date: "2027-01-15", max_orders: 6, end_date: "2027-12-31",
      limits: { min_margin_pct: 10, max_cost_usd: 45000, max_payment_usd: 5000, pay_new_suppliers: true, reason: "standing order" } });
    expect(rhythm({ every: "month", interval: 5 })).toBe("every 5 months");
  });

  it("lists them with their last problem, and an order that did not open is not called a success", async () => {
    gives([order, { ...order, order_id: "SO-2", status: "ended" }]);
    api.post.mockResolvedValue({ data: order });
    show(<StandingOrdersCard />);
    const row = await screen.findByTestId("standing-SO-1");
    expect(screen.queryByTestId("standing-SO-2")).toBeNull();
    expect(row.textContent).toContain("2 of 12 opened");
    expect(row.textContent).toContain("no price");
    fireEvent.click(within(row).getByText("Open now"));
    await screen.findByTestId("reason-dialog");
    confirm();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No order opened", { description: "No offer sent: no price." }));
    expect(toast.success).not.toHaveBeenCalled();
    fireEvent.click(within(row).getByText("Pause"));
    await waitFor(() => expect(api.post).toHaveBeenLastCalledWith("/deals/standing-orders/SO-1/pause", {}));
  });
});

describe("approve from Telegram", () => {
  const on = { bot_token_set: true, chat_id_set: true, public_address_ok: true, buttons_on: true, bot_username: "b", people: [],
    me_linked: false, last_error: null, waiting_updates: 0 };

  it("names what is missing and cannot connect before", async () => {
    gives({ ...on, bot_token_set: false, buttons_on: false });
    show(<TelegramCard />);
    expect((await screen.findByTestId("telegram")).textContent).toContain("@BotFather");
    expect((screen.getByTestId("telegram-connect") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId("telegram-link")).toBeNull();
  });

  it("gives a personal link, and unlinks a lost phone", async () => {
    gives({ ...on, people: [{ email: "cfo@portless.test", telegram_name: "CFO", linked_at: null }] });
    api.post.mockResolvedValue({ data: { url: "https://t.me/b?start=abc", expires_at: "" } });
    show(<TelegramCard />);
    fireEvent.click(await screen.findByTestId("telegram-link"));
    expect((await screen.findByTestId("telegram-open")).getAttribute("href")).toBe("https://t.me/b?start=abc");
    fireEvent.click(screen.getByText("Unlink"));
    await screen.findByTestId("reason-dialog");
    confirm();
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/hitl-approval/telegram/link", { params: { email: "cfo@portless.test" } }));
  });
});

describe("connections", () => {
  const row = { id: "qima", name: "QIMA", gives: "Inspections", settings: [{ name: "QIMA_ACCOUNT", where: "your sign-in", set: true, for: "connect" }],
    webhook: { address: null, secret_name: "X_SECRET", secret_set: false, called_at: null, refused_at: null }, note: null, can_test: true, last_test: null, state: "untested" };

  it("checks a sign-in and shows the provider's refusal", async () => {
    gives({ public_address: null, sandbox: false, providers: [row, { ...row, id: "maersk", name: "Maersk", state: "missing", can_test: false,
      settings: [{ name: "MAERSK_CONSUMER_KEY", where: "their portal", set: false, for: "connect" }] }] });
    api.post.mockResolvedValue({ data: { ...row, state: "refused", last_test: { ok: false, detail: "403 bad account", at: "2026-12-30T10:00:00Z", by: "o", seconds: 1 } } });
    show(<ConnectionsCard />);
    const maersk = await screen.findByTestId("connection-maersk");
    expect(maersk.textContent).toContain("MAERSK_CONSUMER_KEY");
    expect((within(maersk).getByText("Check sign-in") as HTMLButtonElement).disabled).toBe(true);
    const qima = screen.getByTestId("connection-qima");
    expect(qima.textContent).toContain("Set X_SECRET");
    fireEvent.click(within(qima).getByText("Check sign-in"));
    await waitFor(() => expect(screen.getByTestId("connection-qima").textContent).toContain("403 bad account"));
    expect(api.post).toHaveBeenCalledWith("/health/connections/qima/test", {});
  });

  it("is green only for what has really worked", async () => {
    gives({ public_address: null, sandbox: false, providers: [
      { ...row, id: "mail_in", state: "connected", working: true },
      { ...row, id: "tazapay", state: "connected", working: false, test_system: true },
      { ...row, id: "maersk", state: "proven", working: true, used_at: "2026-12-30T10:00:00Z" },
      { ...row, id: "mail_out", state: "refused", working: false, problem: "the mailbox refused the sign-in" }] });
    show(<ConnectionsCard />);
    expect((await screen.findByTestId("connections")).textContent).toContain("2 of 4 needed ones working");
    expect(screen.getByTestId("connection-tazapay").textContent).toContain("sign-in works, no real order yet");
    expect(screen.getByTestId("connection-tazapay").textContent).toContain("their test system");
    expect(screen.getByTestId("connection-maersk").textContent).toContain("Last real use");
    expect(screen.getByTestId("connection-mail_out").textContent).toContain("the mailbox refused the sign-in");
  });
});
