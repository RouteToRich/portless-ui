import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn() }, toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import { Today } from "@/pages/Today";
import { BuyerRequestsCard } from "@/components/BuyerRequestsCard";
import { AgreementsCard, agreementBody } from "@/components/deal/Agreements";
import { PrivatePagesCard } from "@/components/deal/PrivatePagesCard";
import { ReasonDialogHost } from "@/components/ReasonDialog";

const show = (el: ReactElement) => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  {el}<ReasonDialogHost /></QueryClientProvider></MemoryRouter>);
const confirm = async () => { await screen.findByTestId("reason-confirm"); fireEvent.click(screen.getByTestId("reason-confirm")); };

beforeEach(() => { for (const f of [api.get, api.post, toast.success, toast.error]) f.mockReset(); });
afterEach(cleanup);

describe("Today", () => {
  const item = { id: "A-1", kind: "approval", title: "Pay the supplier", why: "All steps done", deal_id: "D-1", money_usd: 77000, answer: "approve",
    suggestion: "There is no warning on it.", path: "/approvals/A-1", since: "2026-12-30T00:00:00Z", until: null };
  const list = (over = {}) => ({ data: { generated_at: "", total: 2, to_approve: 1, not_read: [], items: [item, { ...item, id: "X", money_usd: null, answer: "look", deal_id: null, path: "/prospects" }], ...over } });

  it("shows the money, the suggestion and where to go, in the order it came", async () => {
    api.get.mockResolvedValue(list()); show(<Today />);
    const row = await screen.findByTestId("today-A-1");
    expect(row.textContent).toContain("77,000"); expect(row.textContent).toContain("There is no warning on it.");
    expect(row.querySelector('a[href="/approvals/A-1"]')).toBeTruthy();
    expect(screen.getByTestId("today-X").textContent).toContain("no amount");
    expect(screen.getByTestId("today").textContent).toContain("2 waiting, 1 of them without any warning");
  });

  it("never says nothing waits when a part could not be read", async () => {
    api.get.mockResolvedValue(list({ total: 0, items: [], not_read: ["files"] })); show(<Today />);
    expect((await screen.findByTestId("today-gaps")).textContent).toContain("files could not be read");
    expect(screen.queryByText("Nothing waits for you.")).toBeNull();
    cleanup(); api.get.mockResolvedValue(list({ total: 0, items: [] })); show(<Today />);
    expect(await screen.findByText("Nothing waits for you.")).toBeTruthy();
    cleanup(); api.get.mockRejectedValue(new Error("down")); show(<Today />);
    expect(await screen.findByTestId("today-error")).toBeTruthy();
  });
});

describe("requests from buyers", () => {
  const row = { request_id: "RQ-1", status: "check", company: "Gulf Foods", country: "AE", product: "Rice", hs_code: null, details: "Rice", quantity_mt: 25,
    port: "Jebel Ali", when: "", target_price: 1000, name: "Ali", email: "ali@gmail.com", phone: "", website: "", reasons: ["a free mailbox"], mail_sent: true,
    deal_id: null, created_at: "2026-12-30T00:00:00Z" };

  it("starts only with an HS code and after the open points were shown", async () => {
    api.get.mockResolvedValue({ data: { page: "https://api.test/request", requests: [row, { ...row, request_id: "RQ-2", status: "started", deal_id: "D-9" }] } });
    api.post.mockResolvedValue({ data: { deal_id: "D-5" } });
    show(<BuyerRequestsCard />);
    expect((await screen.findByTestId("request-RQ-2")).textContent).toContain("D-9");
    expect(screen.getAllByText("Start prospect")).toHaveLength(1);
    fireEvent.click(screen.getByText("Start prospect"));
    const dialog = await screen.findByTestId("reason-dialog");
    expect(dialog.textContent).toContain("a free mailbox");
    expect((screen.getByTestId("reason-confirm") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(dialog.querySelector("input")!, { target: { value: "100630" } });
    await confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/portal/requests/RQ-1/start", { hs_code: "100630" }));
  });

  it("refuses with a reason, and says when the page is not reachable", async () => {
    api.get.mockResolvedValue({ data: { page: null, requests: [{ ...row, status: "new", mail_sent: false }] } });
    api.post.mockResolvedValue({ data: {} });
    show(<BuyerRequestsCard />);
    expect((await screen.findByTestId("buyer-requests")).textContent).toContain("PORTLESS_PUBLIC_BASE_URL");
    expect(screen.getByTestId("request-RQ-1").textContent).toContain("could not be sent");
    fireEvent.click(screen.getByText("Refuse"));
    const dialog = await screen.findByTestId("reason-dialog");
    fireEvent.change(dialog.querySelector("textarea")!, { target: { value: "a competitor" } });
    await confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/portal/requests/RQ-1/refuse", { reason: "a competitor" }));
  });
});

describe("yearly agreements", () => {
  const v = { qty: "50", every: "month-1", start: "2027-02-01", end: "2028-01-31", price: "1000", rule: "fixed", share: "50", low: "900", high: "1200", index: "FAO", value: "120" };
  it("sends only the fields the price rule needs, and explains what does not fit", () => {
    expect(agreementBody(v)).toEqual({ quantity_mt: 50, every: "month", interval: 1, start: v.start, end: v.end, rule: "fixed", base_price_usd: 1000 });
    expect(agreementBody({ ...v, rule: "mandi" })).toMatchObject({ rule: "indexed", index: "mandi", share_pct: 50, floor_usd: 900, ceiling_usd: 1200 });
    expect(agreementBody({ ...v, rule: "named" })).toMatchObject({ index: "named", index_name: "FAO", index_value: 120 });
    for (const wrong of [{ end: "2027-01-01" }, { rule: "mandi", low: "" }, { rule: "mandi", low: "1100" }, { rule: "named", value: "" }])
      expect(typeof agreementBody({ ...v, ...wrong })).toBe("string");
  });

  const c = { contract_id: "YA-1", deal_id: "D-1", buyer: "Gulf", buyer_email: "desk@gulf.test", hs_code: "100630", market: "AE", status: "draft", quantity_mt: 50,
    every: "month", interval: 1, start: "2027-02-01", end: "2028-01-31", rule: "indexed", base_price_usd: 1000, index: "named", index_name: "FAO", index_label: "FAO",
    share_pct: 50, floor_usd: 900, ceiling_usd: 1200, price_now_usd: 1010, price_basis: "", misses_facts: false, problem: null };
  it("sends after a yes, and tells when the e-mail did not go out", async () => {
    api.get.mockResolvedValue({ data: [c] }); api.post.mockResolvedValue({ data: { ...c, status: "sent", delivered: false } });
    show(<AgreementsCard dealId="D-1" />);
    fireEvent.click(await screen.findByText("Send"));
    expect(api.post).not.toHaveBeenCalled();
    await confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/agreements/YA-1/send", {}));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it("does not offer to send a document with gaps, and shows a missing price", async () => {
    api.get.mockResolvedValue({ data: [{ ...c, misses_facts: true }, { ...c, contract_id: "YA-2", status: "accepted", price_now_usd: null, price_basis: "there is no fresh value of FAO" }] });
    show(<AgreementsCard />);
    expect((await screen.findByTestId("agreement-YA-1")).textContent).toContain("Facts are missing");
    expect(screen.queryByText("Send")).toBeNull();
    expect(screen.getByTestId("agreement-YA-2").textContent).toContain("no fresh value of FAO");
  });
});

describe("files and forwarders on the deal page", () => {
  const file = { id: "f1", name: "invoice.pdf", mime: "application/pdf", size: 2048, sha256: "", by: "", at: "2026-12-30T00:00:00Z", via: "page", status: "differs", kind: "Invoice",
    why: null, differences: ["Quantity: the document says 90 MT, the order says 100 MT."], open: true, settled_by: null, asked_at: null };
  const base = { email: "x@y.test", current: true, link: null, opened_at: null, whatsapp: false, whatsapp_error: null, lang: null, quote: null, name: null, files: [] };
  const quote = { total_usd: 4000, valid_until: "2027-01-31", transit_days: 12, free_days: 7, chosen: false, can_choose: true };

  it("asks for a correction, accepts a file, and takes a quote", async () => {
    api.get.mockResolvedValue({ data: { public_address_ok: true, whatsapp_on: true, pages: [{ ...base, role: "supplier", lang: "ta", files: [file, { ...file, id: "f2", status: "fits", open: false }] },
      { ...base, role: "freight-F1", name: "Fast Freight", quote }, { ...base, role: "customs", name: "Nhava CHA" }] } });
    api.post.mockResolvedValue({ data: { sent: true } });
    show(<PrivatePagesCard dealId="D1" />);
    const row = await screen.findByTestId("page-supplier");
    expect(row.textContent).toContain("reads Tamil"); expect(row.textContent).toContain("the order says 100 MT"); expect(row.textContent).toContain("matches the order");
    expect(screen.getByTestId("page-customs").textContent).toContain("Customs agent Nhava CHA");
    fireEvent.click(screen.getByText("Ask to correct it")); await confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/portal/deals/D1/supplier/files/f1/ask-correction", {}));
    fireEvent.click(screen.getByText("Fine as it is"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/portal/deals/D1/supplier/files/f1/settle", {}));
    fireEvent.click(screen.getByText("Take this quote")); await confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/portal/deals/D1/forwarders/F1/choose", {}));
  });
});
