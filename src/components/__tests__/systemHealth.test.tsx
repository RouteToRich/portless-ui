import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const { api } = vi.hoisted(() => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));

import { SystemHealth } from "@/pages/SystemHealth";

const partner = (id: string, name: string, working: boolean, optional = false) => ({
  id, name, gives: "", settings: [], webhook: null, note: null, can_test: true, last_test: null, state: working ? "proven" : "untested", working, optional,
});
const show = (providers: unknown[]) => {
  api.get.mockImplementation((url: string) => {
    if (url.includes("connections")) return Promise.resolve({ data: { public_address: null, sandbox: false, providers } });
    if (url.includes("downstream")) return Promise.resolve({ data: { deals: "ok", "escrow-guard": "ok", "shield-link": "ok", docugen: "down" } });
    if (url.endsWith("/health")) return Promise.resolve({ data: { status: "ok" } });
    return Promise.reject(new Error("not part of this test"));
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><SystemHealth /></MemoryRouter></QueryClientProvider>);
};
const tone = (key: string) => screen.getByTestId(`module-${key}`).dataset.tone;
afterEach(cleanup);

describe("system health", () => {
  it("never shows a module green while its partner has not worked for real", async () => {
    show([partner("tazapay", "Tazapay (escrow)", false), partner("payoneer", "Payoneer (paying suppliers)", true),
      partner("qima", "QIMA (inspection)", true), partner("maersk", "Maersk (shipping)", true), partner("whatsapp", "WhatsApp", false, true)]);
    expect((await screen.findByTestId("partners-summary")).textContent).toBe("3 of 4 real partners working");
    await screen.findByTestId("module-deals");
    expect([tone("deals"), tone("escrow_guard"), tone("shield_link"), tone("docugen")]).toEqual(["ok", "partner", "ok", "down"]);
    expect(screen.getByTestId("module-escrow_guard").textContent).toContain("Not proven for real: Tazapay");
    expect(screen.queryByText("All Systems Operational")).toBeNull();
  });

  it("is green once every needed partner has worked", async () => {
    show([partner("tazapay", "Tazapay (escrow)", true)]);
    expect((await screen.findByTestId("partners-summary")).textContent).toBe("1 of 1 real partners working");
    await screen.findByTestId("module-escrow_guard");
    expect(tone("escrow_guard")).toBe("ok");
  });
});
