import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn() }, toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import { BillOfLadingCard, CargoInsuranceCard, DgftListCard, ExportCertificatesCard, IndiaListsCard } from "@/components/deal/ComplianceCards";
import { ReasonDialogHost } from "@/components/ReasonDialog";

const show = (el: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  {el}<ReasonDialogHost /></QueryClientProvider>);
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const confirm = () => fireEvent.click(screen.getByTestId("reason-confirm"));

beforeEach(() => { for (const f of [api.get, api.post, api.put, toast.success, toast.error]) f.mockReset(); });
afterEach(cleanup);

describe("bill of lading", () => {
  const bill = { number: "MAEU123", booked: true, eta: "2027-01-20T00:00:00", wait_for: [], handover: null };

  it("offers no hand-over while there is a reason to wait", async () => {
    api.get.mockResolvedValue({ data: { ...bill, wait_for: ["the buyer's payment is not complete in escrow"] } });
    show(<BillOfLadingCard dealId="D-1" />);
    expect((await screen.findByTestId("bill-of-lading")).textContent).toContain("Keep it for now: the buyer's payment is not complete in escrow.");
    expect(screen.queryByText("Record the hand-over")).toBeNull();
  });

  it("records the courier and later the arrival", async () => {
    api.get.mockResolvedValue({ data: bill });
    api.post.mockResolvedValue({ data: bill });
    show(<BillOfLadingCard dealId="D-1" />);
    fireEvent.click(await screen.findByText("Record the hand-over"));
    await screen.findByTestId("reason-dialog");
    type(/Sent or released on/, "2027-01-10"); type(/^Courier/, "DHL"); type(/Tracking number/, "77");
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D-1/bill-of-lading/handover",
      { form: "original", sent_on: "2027-01-10", courier: "DHL", tracking: "77" }));
    cleanup();
    api.get.mockResolvedValue({ data: { ...bill, handover: { form: "original", sent_on: "2027-01-10", courier: "DHL", tracking: "77", received_on: null } } });
    show(<BillOfLadingCard dealId="D-1" />);
    fireEvent.click(await screen.findByText("Buyer has them"));
    await screen.findByTestId("reason-dialog");
    type(/Received on/, "2027-01-14"); confirm();
    await waitFor(() => expect(api.post).toHaveBeenLastCalledWith("/deals/D-1/bill-of-lading/received", { received_on: "2027-01-14" }));
  });

  it("says why the server refused, and stays away without a booking", async () => {
    api.get.mockResolvedValue({ data: bill });
    api.post.mockRejectedValue({ response: { status: 409, data: { detail: "not yet: the buyer has a dispute open" } }, isAxiosError: true });
    show(<BillOfLadingCard dealId="D-1" />);
    fireEvent.click(await screen.findByText("Record the hand-over"));
    await screen.findByTestId("reason-dialog");
    type(/Sent or released on/, "2027-01-10"); confirm();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    cleanup();
    api.get.mockResolvedValue({ data: { ...bill, booked: false } });
    show(<BillOfLadingCard dealId="D-1" />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("bill-of-lading")).toBeNull();
  });
});

describe("cargo insurance", () => {
  const open = { arrangement: { needed: true, channel: "redkik", not_ready: null, todo: "The cover was not bought: too dear.", sum_insured_usd: 110000 },
    cover: { channel: "redkik", status: "waiting", can_accept: true, premium_usd: 900, problem: "too dear" } };

  it("buys above the allowed price only after a second look", async () => {
    api.get.mockResolvedValue({ data: open });
    api.post.mockResolvedValue({ data: { status: "insured" } });
    show(<CargoInsuranceCard dealId="D-1" />);
    fireEvent.click(await screen.findByText(/^Buy for/));
    expect((await screen.findByTestId("reason-dialog")).textContent).toContain("too dear");
    expect(api.post).not.toHaveBeenCalled();
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D-1/insurance/arrange", { max_premium_usd: 900 }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Insured"));
  });

  it("offers no purchase the insurer refused, and records a certificate by hand", async () => {
    api.get.mockResolvedValue({ data: { ...open, cover: { ...open.cover, can_accept: false } } });
    api.post.mockResolvedValue({ data: {} });
    show(<CargoInsuranceCard dealId="D-1" />);
    fireEvent.click(await screen.findByText("Record a certificate"));
    expect(screen.queryByText(/^Buy for/)).toBeNull();
    await screen.findByTestId("reason-dialog");
    type(/Certificate number/, "MC-1"); type(/What it cost/, "120"); confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D-1/insurance/declaration",
      { certificate_no: "MC-1", insurer: undefined, sum_insured_usd: 110000, premium_usd: 120 }));
  });

  it("says what is missing before it can go by itself, and shows the finished cover", async () => {
    api.get.mockResolvedValue({ data: { arrangement: { ...open.arrangement, channel: "email", todo: null, not_ready: "set INSURER_DECLARATION_EMAIL" } } });
    show(<CargoInsuranceCard dealId="D-1" />);
    expect((await screen.findByTestId("cargo-insurance")).textContent).toContain("To let this happen by itself: set INSURER_DECLARATION_EMAIL.");
    expect(screen.queryByText("Send to the insurer")).toBeNull();
    cleanup();
    api.get.mockResolvedValue({ data: { ...open, cover: { ...open.cover, booking_id: "b" },
      declaration: { certificate_no: "RK-1", insurer: "Redkik", sum_insured_usd: 110000, premium_usd: 335 } } });
    show(<CargoInsuranceCard dealId="D-1" />);
    expect((await screen.findByTestId("cargo-insurance")).textContent).toContain("certificate RK-1 · Redkik");
    expect(screen.getByText("Download the certificate")).toBeTruthy();
    cleanup();
    api.get.mockResolvedValue({ data: { arrangement: { ...open.arrangement, needed: false } } });
    show(<CargoInsuranceCard dealId="D-1" />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
    expect(screen.queryByTestId("cargo-insurance")).toBeNull();
  });
});

describe("shipping papers", () => {
  it("puts a paper aside only with a reason", async () => {
    api.get.mockResolvedValue({ data: { required: [
      { kind: "eway_bill", label: "E-way bill", certificate: null }, { kind: "insurance", label: "Marine insurance certificate", certificate: null },
      { kind: "fumigation", label: "Fumigation", certificate: { number: "", issued_on: null, issuer: null, not_needed: "No wood in the packing" } }],
      missing: ["eway_bill", "insurance"], enforced: true, after_booking: ["insurance"] } });
    api.post.mockResolvedValue({ data: {} });
    show(<ExportCertificatesCard dealId="D-1" />);
    const card = await screen.findByTestId("export-certificates");
    expect(card.textContent).toContain("not needed: No wood in the packing");
    expect(card.textContent).toContain("Marine insurance certificate (after the booking, before the ship leaves)");
    fireEvent.click(screen.getAllByText("Not needed")[0]);
    await screen.findByTestId("reason-dialog");
    fireEvent.change(screen.getByTestId("reason-text"), { target: { value: "short" } });
    expect((screen.getByTestId("reason-confirm") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("reason-text"), { target: { value: "Unbranded grain needs none" } });
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/D-1/export-certificates",
      { kind: "eway_bill", not_needed: "Unbranded grain needs none" }));
  });
});

describe("warning lists", () => {
  it("records a DGFT look-up", async () => {
    api.get.mockResolvedValue({ data: { loaded: false, stale: false } });
    api.put.mockResolvedValue({ data: {} });
    show(<DgftListCard />);
    fireEvent.click(await screen.findByText("Record a look-up"));
    await screen.findByTestId("reason-dialog");
    type(/Exporter code/, "aabcd1234e"); confirm();
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/deals/compliance/dgft-denied/AABCD1234E", { denied: false, note: null }));
  });

  it("shows what was read and reads again", async () => {
    const row = { key: "individuals", label: "listed terrorists", count: 80, read_at: "2026-12-31T00:00:00Z", problem: null };
    api.get.mockResolvedValue({ data: { current: false, lists: [{ ...row, count: 0, read_at: null, problem: "503" }] } });
    api.post.mockResolvedValue({ data: { current: true, lists: [row] } });
    show(<IndiaListsCard />);
    expect((await screen.findByTestId("india-lists")).textContent).toContain("not read yet · last try failed: 503");
    fireEvent.click(screen.getByText("Read now"));
    await waitFor(() => expect(screen.getByTestId("india-lists").textContent).toContain("80 listed terrorists · read 2026-12-31"));
  });
});
