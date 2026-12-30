import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn() }, toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import { TrustCard } from "@/components/TrustCard";
import { PrivatePagesCard } from "@/components/deal/PrivatePagesCard";
import { ReasonDialogHost } from "@/components/ReasonDialog";

const show = (el: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  {el}<ReasonDialogHost /></QueryClientProvider>);
const confirm = () => fireEvent.click(screen.getByTestId("reason-confirm"));

beforeEach(() => { for (const f of [api.get, api.post, toast.success, toast.error]) f.mockReset(); });
afterEach(cleanup);

describe("private pages", () => {
  const page = { role: "buyer", email: "desk@gulf.test", current: true, link: "https://api.test/p/D1/buyer/abc", opened_at: null,
    whatsapp: true, whatsapp_error: "Not on WhatsApp", files: [{ id: "f1", name: "bags.jpg", mime: "image/jpeg", size: 2048, sha256: "", by: "", at: "2026-12-30T00:00:00Z" }] };
  const gone = { ...page, role: "leg-1", email: null, current: false, link: null, whatsapp: false, whatsapp_error: null };
  const gives = (over = {}) => api.get.mockResolvedValue({ data: { public_address_ok: true, whatsapp_on: true, pages: [page, gone], ...over } });

  it("copies the link and shows who it is for", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    gives(); show(<PrivatePagesCard dealId="D1" />);
    const row = await screen.findByTestId("page-buyer");
    expect(row.textContent).toContain("desk@gulf.test · not opened yet · WhatsApp on");
    expect(row.textContent).toContain("Not on WhatsApp");
    expect(screen.getByTestId("page-leg-1").textContent).toContain("Earlier supplier");
    fireEvent.click(screen.getByText("Copy link"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(page.link));
  });

  it("makes a new link only after a yes, and downloads a file", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = vi.fn();
    gives(); api.post.mockResolvedValue({ data: {} });
    show(<PrivatePagesCard dealId="D1" />);
    fireEvent.click(await screen.findByText("New link"));
    expect(api.post).not.toHaveBeenCalled();
    await screen.findByTestId("reason-confirm"); confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/portal/deals/D1/buyer/new-link", {}));
    fireEvent.click(screen.getAllByText("bags.jpg")[0]);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/portal/deals/D1/buyer/files/f1", { responseType: "blob" }));
  });

  it("says when there is no public address or nothing could be read", async () => {
    gives({ public_address_ok: false, pages: [] }); show(<PrivatePagesCard dealId="D1" />);
    expect((await screen.findByTestId("private-pages")).textContent).toContain("PORTLESS_PUBLIC_BASE_URL");
    cleanup(); api.get.mockRejectedValue(new Error("down")); show(<PrivatePagesCard dealId="D1" />);
    expect(await screen.findByTestId("private-pages-error")).toBeTruthy();
  });
});

describe("automation that grows", () => {
  const step = { action: "SEND_NEGOTIATION_EMAIL", label: "Send negotiation e-mails", by_itself: false, approvals: 20, deals: 4, needed: 20,
    deals_needed: 3, ready: true, answer: null, answered_by: null, answered_at: null, note: null };

  it("offers a step only when it is ready, and a yes is confirmed first", async () => {
    api.get.mockResolvedValue({ data: [step, { ...step, action: "SEND_BEST_AND_FINAL", ready: false, approvals: 3 }] });
    api.post.mockResolvedValue({ data: [{ ...step, by_itself: true, ready: false, answer: "yes", answered_by: "ops@portless.test" }] });
    show(<TrustCard />);
    expect(await screen.findAllByText("Do it by itself")).toHaveLength(1);
    fireEvent.click(screen.getByText("Do it by itself"));
    expect(api.post).not.toHaveBeenCalled();
    await screen.findByTestId("reason-confirm"); confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/hitl-approval/trust/SEND_NEGOTIATION_EMAIL", { answer: "yes" }));
    expect(await screen.findByText("Ask me again")).toBeTruthy();
    expect(screen.getByTestId("trust").textContent).toContain("allowed by ops@portless.test");
  });

  it("explains a step taken back and reports a refusal", async () => {
    api.get.mockResolvedValue({ data: [{ ...step, answer: "taken_back", note: "one was rejected by ops" }] });
    api.post.mockRejectedValue(new Error("409"));
    show(<TrustCard />);
    expect((await screen.findByTestId("trust")).textContent).toContain("because one was rejected by ops");
    fireEvent.click(screen.getByText("Keep asking me"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
