import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";

const { api, approvals, record } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
  approvals: { rows: [] as unknown[] },
  record: vi.fn(),
}));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("@/api/hooks", async (orig) => ({
  ...(await orig<object>()),
  useApprovals: () => ({ data: approvals.rows }),
  useDealmakerDocuments: () => ({ data: { pi: { pi_id: "PI-1", status: "SENT" } } }),
  useNegotiationSessions: () => ({ data: [{ negotiation_id: "NEG-1" }] }),
  useDealCompliance: () => ({ data: { trade: null, shipment: null, payer: null, loading: null, bl_seal_numbers: ["X1"], holds: ["seal_mismatch"], cleared_holds: [] } }),
  useComplianceActions: () => ({ recheck: { mutateAsync: vi.fn(), isPending: false }, recordLoading: { mutateAsync: record, isPending: false } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { CompliancePanel } from "@/components/deal/CompliancePanel";
import { BuyerSaidPanel, canRetry, ManualFreightButton, NextStepCard, RecordPayoutButton, ShipSpaceCard } from "@/components/deal/StepPanels";
import { SupplierDocuments } from "@/components/directory/SupplierDocuments";
import { ReasonDialogHost } from "@/components/ReasonDialog";
import { RegistrationsCard } from "@/components/RegistrationsCard";

const deal = (status: string) => ({ deal_id: "D1", status, hs_code: "100630" }) as never;
const show = (node: ReactNode) => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter>{node}<ReasonDialogHost /></MemoryRouter></QueryClientProvider>);
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });
const confirm = () => fireEvent.click(screen.getByTestId("reason-confirm"));

beforeEach(() => {
  for (const m of [api.get, api.post, api.put]) m.mockReset().mockResolvedValue({ data: { detail: "moved on" } });
  record.mockReset().mockResolvedValue({});
  approvals.rows = [];
});
afterEach(cleanup);

describe("carrying a deal forward from the console", () => {
  it("only an approved action that failed or was lost can be run again", () => {
    expect(canRetry({ status: "APPROVED", callback_state: "FAILED" })).toBe(true);
    expect(canRetry({ status: "AUTO_APPROVED", callback_state: "LOST" })).toBe(true);
    expect(canRetry({ status: "APPROVED", callback_state: "DONE" })).toBe(false);
    expect(canRetry({ status: "REJECTED", callback_state: "FAILED" })).toBe(false);
    expect(canRetry({ status: "PENDING" })).toBe(false);
  });

  it("continues a deal, and runs its failed action again", async () => {
    approvals.rows = [{ approval_id: "A1", deal_id: "D1", action: "BOOK_FREIGHT", status: "APPROVED", callback_state: "FAILED", callback_error: "carrier refused" },
      { approval_id: "A2", deal_id: "OTHER", action: "ISSUE_PO", status: "APPROVED", callback_state: "FAILED" }];
    show(<NextStepCard deal={deal("QC_PASSED")} />);
    fireEvent.click(screen.getByTestId("resume-deal"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D1/resume", {}));
    expect(screen.getByText("carrier refused")).toBeTruthy();
    expect(screen.queryByTestId("cancel-deal")).toBeNull();
    fireEvent.click(screen.getByText("Run again"));
    await screen.findByTestId("reason-dialog");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/hitl-approval/approvals/A1/retry", {}));
  });

  it("shows nothing on a finished deal", () => {
    show(<NextStepCard deal={deal("PAID")} />);
    expect(screen.queryByTestId("next-step")).toBeNull();
  });

  it("records an acceptance given by phone", async () => {
    show(<BuyerSaidPanel deal={deal("PI_SENT")} />);
    fireEvent.click(screen.getByTestId("accept-pi"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "called us at noon and agreed");
    type("reason-field-by", "Ms Weber");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/dealmaker/pi/PI-1/accept", { accepted_by: "Ms Weber", notes: "called us at noon and agreed" }));
  });

  const space = { held: true, carrier: "MAERSK", booking_reference: "BK-1", booking_status: null, vessel: "MSC AURORA", voyage: "12W", etd: "2027-02-01",
    eta: null, given_back: null, tell_carrier: false, cancel_fee_usd: null };

  it("reserves ship space by hand while the goods are not loaded", async () => {
    api.get.mockResolvedValue({ data: { space: null } });
    show(<ShipSpaceCard dealId="D1" waiting />);
    fireEvent.click(await screen.findByText("Record space reserved elsewhere"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "forwarder mail"); type("reason-field-carrier", "Maersk"); type("reason-field-ref", "BK-1");
    type("reason-field-etd", "2027-02-01");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/shield-link/deals/D1/space",
      expect.objectContaining({ carrier: "Maersk", booking_reference: "BK-1", etd: "2027-02-01", evidence: "forwarder mail" })));
  });

  it("cancels ship space and records what the carrier charged", async () => {
    api.get.mockResolvedValue({ data: { space } });
    show(<ShipSpaceCard dealId="D1" waiting />);
    fireEvent.click(await screen.findByText("Cancel the space"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "goods are late");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/shield-link/deals/D1/space/cancel", { reason: "goods are late", fee_usd: undefined }));
    cleanup();
    api.get.mockResolvedValue({ data: { space: { ...space, held: false, given_back: "the goods failed", tell_carrier: true, cancel_fee_usd: 50 } } });
    show(<ShipSpaceCard dealId="D1" waiting={false} />);
    expect((await screen.findByTestId("ship-space")).textContent).toContain("cancel this booking at the carrier yourself");
    fireEvent.click(screen.getByText("Record the carrier's fee"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "invoice 77"); type("reason-field-fee", "150");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/shield-link/deals/D1/space/fee", { fee_usd: 150, evidence: "invoice 77" }));
  });

  it("records freight and a bank payment made outside PortLess", async () => {
    show(<><ManualFreightButton dealId="D1" /><RecordPayoutButton dealId="D1" payoutId="P1" amount={900} /></>);
    fireEvent.click(screen.getByTestId("manual-freight"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "forwarder mail of 12 Jan");
    type("reason-field-carrier", "Maersk");
    type("reason-field-ref", "BK-77");
    type("reason-field-containers", "MSKU1234565, MSKU7654321");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/shield-link/deals/D1/freight/manual",
      expect.objectContaining({ carrier: "Maersk", booking_reference: "BK-77", container_numbers: ["MSKU1234565", "MSKU7654321"] })));
    fireEvent.click(screen.getByTestId("record-payout"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "seen on the bank statement");
    type("reason-field-ref", "UTR12345");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/escrow-guard/payouts/P1/record",
      { outcome: "COMPLETED", reference: "UTR12345", reason: "seen on the bank statement" }));
  });

  it("the loading record carries one survey per container, and a seal hold can be cleared", async () => {
    show(<CompliancePanel deal={deal("QC_PASSED")} />);
    fireEvent.click(screen.getByText("Record loading + seal"));
    fireEvent.change(screen.getByPlaceholderText("MSKU1234565"), { target: { value: "msku1234565 MSKU7654321" } });
    fireEvent.change(screen.getByPlaceholderText("SGS-778899"), { target: { value: "S1 S2" } });
    fireEvent.change(screen.getByLabelText("Empty containers surveyed by"), { target: { value: "QIMA" } });
    fireEvent.change(screen.getByLabelText("Containers rejected (if any)"), { target: { value: "MSKU7654321" } });
    fireEvent.click(screen.getByText("Record loading"));
    await waitFor(() => expect(record).toHaveBeenCalled());
    expect(record.mock.calls[0][0].container_surveys).toEqual([
      { container: "MSKU1234565", status: "passed", surveyor: "QIMA" }, { container: "MSKU7654321", status: "rejected", surveyor: "QIMA" }]);
    await waitFor(() => expect(screen.queryByText("Supervised loading")).toBeNull());
    fireEvent.click(screen.getByTestId("clear-seal"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "customs opened and re-sealed the box");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D1/compliance/holds/seal_mismatch/clear",
      { reason: "customs opened and re-sealed the box", evidence_ref: undefined }));
  });

  it("records a registration", async () => {
    api.get.mockResolvedValue({ data: { held: {}, kinds: ["iec", "lut"] } });
    show(<RegistrationsCard />);
    fireEvent.click(await screen.findByText("Add or update"));
    await screen.findByTestId("reason-dialog");
    type("reason-field-kind", "lut");
    type("reason-field-number", "AD330");
    type("reason-field-until", "2027-03-31");
    confirm();
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/deals/compliance/registrations/lut", { number: "AD330", expires_on: "2027-03-31" }));
  });

  it("a bank account is checked only against a cheque or bank letter on file", async () => {
    const { unmount } = show(<SupplierDocuments id="supplier:x" documents={[]} />);
    expect((screen.getByText("Bank account checked") as HTMLButtonElement).disabled).toBe(true);
    unmount();
    show(<SupplierDocuments id="supplier:x" documents={[{ doc_id: "SDOC-001", kind: "cancelled_cheque", filename: "cheque.pdf" }]} />);
    fireEvent.click(screen.getByText("Bank account checked"));
    await screen.findByTestId("reason-dialog");
    type("reason-text", "compared name and IFSC");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/trade-min/suppliers/supplier%3Ax/bank-verified", { doc_id: "SDOC-001", note: "compared name and IFSC" }));
  });
});
