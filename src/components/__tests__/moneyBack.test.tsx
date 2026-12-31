import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { api, toast } = vi.hoisted(() => ({ api: { get: vi.fn(), post: vi.fn() }, toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import type { EscrowRecord, MoneyBack } from "@/api/types";
import { MoneyBackSection, moneyBackText } from "@/components/deal/MoneyBackSection";
import { ReasonDialogHost } from "@/components/ReasonDialog";

const item = (over: Partial<MoneyBack>): MoneyBack => ({
  money_back_id: "MB-1", kind: "partly_bad", status: "ASKED", amount: 2000, supplier_amount: 0, quantity_mt: 2, ordered_mt: 100,
  loaded_mt: 100, reason: "Some bags are wet", created_at: "2026-12-31T00:00:00Z", ...over,
});
const show = (items: MoneyBack[], over: Partial<EscrowRecord> = {}, isStaff = true) =>
  render(<QueryClientProvider client={new QueryClient()}>
    <MoneyBackSection dealId="D-1" isStaff={isStaff} escrow={{ escrow_id: "E-1", currency: "USD", money_back: items, ...over } as EscrowRecord} />
    <ReasonDialogHost />
  </QueryClientProvider>);
const type = (name: string, value: string) => fireEvent.change(screen.getByTestId(`reason-field-${name}`), { target: { value } });
const why = (text: string) => fireEvent.change(screen.getByRole("dialog").querySelector("textarea")!, { target: { value: text } });
const confirm = () => fireEvent.click(screen.getByTestId("reason-confirm"));
const posted = (path: string, body: object) => waitFor(() => expect(api.post).toHaveBeenCalledWith(`/escrow-guard/escrows/E-1/money-back${path}`, body));

beforeEach(() => { api.post.mockReset().mockResolvedValue({ data: {} }); toast.error.mockReset(); });
afterEach(cleanup);

describe("money back to the buyer", () => {
  it("shows nothing when there is nothing to decide", () => {
    show([]);
    expect(screen.queryByTestId("money-back")).toBeNull();
  });

  it("explains a short load and offers no button while the approval waits", () => {
    show([item({ kind: "short_loaded", loaded_mt: 99, quantity_mt: 1, amount: 1000, supplier_amount: 777 })]);
    const text = screen.getByTestId("money-back-MB-1").textContent;
    expect(text).toContain("Less loaded: 99 of 100 MT");
    expect(text).toContain("needs your approval");
    expect(text).toContain("$777.00 less");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("changes the figures and keeps empty fields out", async () => {
    show([item({})]);
    fireEvent.click(screen.getByText("Change figures"));
    type("amount", "1500"); why("agreed by phone"); confirm();
    await posted("/MB-1/change", { reason: "agreed by phone", amount: 1500, quantity_mt: undefined, supplier_amount: undefined, leg_id: undefined });
  });

  it("relays the buyer's answer", async () => {
    show([item({ status: "OFFERED" })]);
    fireEvent.click(screen.getByText("Buyer refuses"));
    why("by phone today"); confirm();
    await posted("/MB-1/answer", { agrees: false, reason: "by phone today" });
  });

  it("records a payment made elsewhere and says when it was refused", async () => {
    api.post.mockRejectedValueOnce(new Error("needs a money approver"));
    show([item({ status: "PAYING" })]);
    fireEvent.click(screen.getByText("Record how it was paid"));
    type("reference", "UTR-1234"); why("seen in the bank account"); confirm();
    await posted("/MB-1/record", { outcome: "escrow", reference: "UTR-1234", reason: "seen in the bank account" });
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it("takes a complaint by phone only after delivery and only from staff", async () => {
    show([], { inspection_opened_at: "2026-12-30T00:00:00Z" });
    fireEvent.click(screen.getByText("Buyer reports bad goods"));
    type("quantity", "2"); why("wet bags, by phone"); confirm();
    await posted("", { reason: "wet bags, by phone", quantity_mt: 2 });
    cleanup();
    show([], { inspection_opened_at: "2026-12-30T00:00:00Z" }, false);
    expect(screen.queryByTestId("money-back")).toBeNull();
  });

  const failed = (over: Partial<MoneyBack> = {}) => item({ kind: "failed_goods", inspection: "QC-2", can_replace: true, reason: "Moisture 16 %", ...over });

  it("records what the buyer chose after the goods failed again", async () => {
    show([failed({ status: "OFFERED" })]);
    const text = screen.getByTestId("money-back-MB-1").textContent;
    expect(text).toContain("failed the final inspection again");
    expect(text).toContain("waiting for the buyer's choice");
    expect(text).toContain("Moisture 16 %");
    expect(screen.queryByText("Buyer accepts")).toBeNull();
    fireEvent.click(screen.getByText("Record the buyer's choice"));
    type("choice", "other_supplier"); why("by phone today"); confirm();
    await posted("/MB-1/answer", { choice: "other_supplier", reason: "by phone today" });
  });

  it("offers only what is possible", () => {
    show([failed({ status: "OFFERED", amount: 0, can_replace: false })]);
    fireEvent.click(screen.getByText("Record the buyer's choice"));
    const options = [...screen.getByTestId("reason-field-choice").querySelectorAll("option")].map((o) => o.value).filter(Boolean);
    expect(options).toEqual(["cancel"]);
  });

  it("changes the lower price before the buyer hears of it", async () => {
    show([failed()]);
    fireEvent.click(screen.getByText("Change the lower price"));
    type("supplier", "0"); why("we bear it"); confirm();
    await posted("/MB-1/change", { reason: "we bear it", amount: undefined, supplier_amount: 0 });
  });

  it("keeps money that was paid out before a cancellation on the list until the bank transfer is recorded", async () => {
    show([failed({ status: "AGREED", inspection: null, choice: "cancel" })]);
    expect(screen.getByTestId("money-back-MB-1").textContent).toContain("still owed to the buyer");
    fireEvent.click(screen.getByText("Record how it was paid"));
    type("reference", "UTR-9"); why("seen in the bank account"); confirm();
    await posted("/MB-1/record", { outcome: "bank", reference: "UTR-9", reason: "seen in the bank account" });
  });

  it("says what the buyer chose", () => {
    expect(moneyBackText(failed({ status: "REFUSED", choice: "other_supplier" }))).toContain("another supplier");
    expect(moneyBackText(failed({ status: "REFUSED", choice: "cancel" }))).toContain("cancels");
  });

  it("has words for every state", () => {
    for (const status of ["NEEDS_FACTS", "ASKED", "OFFERED", "AGREED", "PAYING", "PAID", "REFUSED", "WITHDRAWN"] as const) {
      expect(moneyBackText(item({ status, paid_by: "bank" }))).not.toBe("");
    }
  });
});
