import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import { TOKEN_KEY } from "@/api/client";
import { useApprovalStream } from "@/api/hooks";
import { ReasonDialogHost } from "@/components/ReasonDialog";
import { Partners, licenceText, splitList } from "@/pages/Partners";

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const show = (el: ReactElement) => render(<QueryClientProvider client={client()}><MemoryRouter>{el}<ReasonDialogHost /></MemoryRouter></QueryClientProvider>);
const type = (name: string, value: string) => fireEvent.change(screen.getByTestId(`reason-field-${name}`), { target: { value } });
const field = (name: string) => (screen.getByTestId(`reason-field-${name}`) as HTMLInputElement).value;
const confirm = () => fireEvent.click(screen.getByTestId("reason-confirm"));

const agent = {
  agent_id: "CHA-1", firm: "Nhava Brokers", licence_no: "R-1", licence_valid_until: "2027-01-10", ports: ["INNSA1", "MUNDRA"], email: "d@cha.test", phone: null,
  charges_per_shipment_usd: 140, charges_per_container_usd: null, licence: { state: "soon", days_left: 10 },
  kyc: { sent: false, sent_on: null, authorisation_ref: null, missing_facts: [], resend_needed: false, ok: false },
};
const forwarder = { forwarder_id: "FWD-1", name: "Alpha Logistics", email: "rates@alpha.test", lanes: ["AE", "SA"], phone: null };
const gives = (agents: unknown[], forwarders: unknown[]) =>
  api.get.mockImplementation((path: string) => Promise.resolve({ data: path.includes("cha") ? { agents } : { forwarders } }));

beforeEach(() => {
  for (const f of [...Object.values(api), ...Object.values(toast)]) f.mockReset();
  for (const f of [api.post, api.put, api.delete]) f.mockResolvedValue({ data: {} });
});
afterEach(cleanup);

describe("customs agents", () => {
  it("adds one with its licence date and ports", async () => {
    gives([], []);
    show(<Partners />);
    await screen.findByText(/No customs agent yet/);
    fireEvent.click(screen.getByText("Add an agent"));
    type("firm", "Mundra Brokers"); type("licence", "M-9"); type("until", "2028-01-31"); type("ports", "Mundra; Kandla"); type("email", "x@m.test"); type("shipment", "150");
    confirm();
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/deals/cha/agents", expect.objectContaining({
      firm: "Mundra Brokers", licence_no: "M-9", licence_valid_until: "2028-01-31", ports: ["Mundra", "Kandla"], charges_per_shipment_usd: 150, charges_per_container_usd: null })));
  });

  it("shows a licence that ends soon, changes it, and keeps what was typed when the save is refused", async () => {
    gives([agent], []);
    show(<Partners />);
    const row = await screen.findByTestId("agent-CHA-1");
    expect(row.textContent).toContain("licence ends in 10 days");
    expect(row.textContent).toContain("not sent to this agent yet");
    api.put.mockRejectedValueOnce(new Error("refused"));
    fireEvent.click(within(row).getByText("Change"));
    expect(field("ports")).toBe("INNSA1, MUNDRA");
    type("until", "2030-01-10");
    confirm();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(field("until")).toBe("2030-01-10"));
    confirm();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Changed"));
    expect(api.put).toHaveBeenLastCalledWith("/deals/cha/agents", expect.objectContaining({ agent_id: "CHA-1", licence_valid_until: "2030-01-10" }));
  });

  it("notes the papers sent and removes an agent", async () => {
    gives([agent], []);
    show(<Partners />);
    const row = await screen.findByTestId("agent-CHA-1");
    fireEvent.click(within(row).getByText("Our papers sent"));
    type("on", "2026-12-30"); type("ref", "AUTH-7"); confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/deals/cha/agents/CHA-1/kyc", { sent_on: "2026-12-30", authorisation_ref: "AUTH-7" }));
    fireEvent.click(within(row).getByText("Remove"));
    await screen.findByText("Remove Nhava Brokers");
    confirm();
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/deals/cha/agents/CHA-1"));
  });

  it("words every licence state", () => {
    const text = (state: string, days_left: number | null) => licenceText({ licence: { state, days_left } as never, licence_valid_until: "2026-01-01" }).text;
    expect([text("ok", 90), text("lapsed", -3), text("no_date", null)]).toEqual(["licence until 2026-01-01", "licence lapsed on 2026-01-01", "licence date missing"]);
    expect(splitList(" ae, de ;\n sa,,")).toEqual(["ae", "de", "sa"]);
  });
});

describe("forwarders", () => {
  it("adds, changes and removes", async () => {
    gives([], [forwarder]);
    show(<Partners />);
    const row = await screen.findByTestId("forwarder-FWD-1");
    fireEvent.click(within(row).getByText("Change"));
    type("lanes", "ae, de"); confirm();
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/deals/freight/forwarders",
      { forwarder_id: "FWD-1", name: "Alpha Logistics", email: "rates@alpha.test", lanes: ["AE", "DE"], phone: null }));
    fireEvent.click(within(row).getByText("Remove"));
    await screen.findByText("Remove Alpha Logistics");
    confirm();
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/deals/freight/forwarders/FWD-1"));
  });

  it("says when a list cannot be read, and not that it is empty", async () => {
    api.get.mockRejectedValue(new Error("down"));
    show(<Partners />);
    await waitFor(() => expect(screen.getAllByText(/could not be read/)).toHaveLength(2));
    expect(screen.queryByText(/No forwarder yet/)).toBeNull();
  });
});

describe("approval updates", () => {
  class FakeSource {
    static all: FakeSource[] = [];
    listeners: Record<string, () => void> = {};
    onopen?: () => void; onmessage?: (e: { data: string }) => void; onerror?: () => void;
    close = vi.fn();
    constructor(public url: string) { FakeSource.all.push(this); }
    addEventListener(name: string, f: () => void) { this.listeners[name] = f; }
  }

  it("stops quietly when the backend cannot hold a stream, and reads the approval inside an event", () => {
    vi.useFakeTimers();
    vi.stubGlobal("EventSource", FakeSource);
    localStorage.setItem(TOKEN_KEY, "t");
    try {
      const wrapper = ({ children }: { children: ReactElement }) => <QueryClientProvider client={client()}>{children}</QueryClientProvider>;
      const { result } = renderHook(() => useApprovalStream(), { wrapper: wrapper as never });
      const es = FakeSource.all[0];
      act(() => { es.onopen?.(); es.onmessage?.({ data: JSON.stringify({ event_type: "approval_created", approval: { approval_id: "A1" } }) }); });
      expect(result.current.connected).toBe(true);
      expect(result.current.events[0].approval_id).toBe("A1");
      act(() => { es.listeners.poll(); });
      act(() => { vi.advanceTimersByTime(60_000); });
      expect(es.close).toHaveBeenCalled();
      expect(FakeSource.all).toHaveLength(1);
      expect(result.current).toMatchObject({ connected: false, lostSince: null, attempts: 0 });
    } finally {
      vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear();
    }
  });
});
