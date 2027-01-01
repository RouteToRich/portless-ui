import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { api } = vi.hoisted(() => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));

import { PartnerErrorsCard } from "@/components/OpsCards";
import { ValidationBadge } from "@/components/ValidationBadge";

const calls = (n: number, failed = 0, rejected = 0) => ({ calls: n, failed, rejected, failed_pct: n ? (100 * failed) / n : 0 });
const row = (name: string, n: number, failed: number, more = {}) => ({
  kind: "http", name, about: "", last_24h: calls(n, failed), days: [{ day: "2027-01-01", ...calls(n, failed) }],
  last_error: failed ? "HTTP 503" : null, last_error_at: failed ? new Date().toISOString() : null, last_ok_at: null, failing_now: failed > 0, ...more,
});
const show = (answer: Promise<unknown>) => {
  api.get.mockReturnValue(answer);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PartnerErrorsCard /></QueryClientProvider>);
};
afterEach(cleanup);

describe("calls that failed", () => {
  it("shows the failing partner first and the others on demand", async () => {
    show(Promise.resolve({ data: { days: 7, partners: [row("Maersk", 4, 3), row("Apify", 20, 0)] } }));
    const rows = await screen.findAllByTestId("partner-errors-row");
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain("Maerskfailing now3 of 4 (75 %)HTTP 503");
    fireEvent.click(screen.getByText("Show all 2"));
    expect(screen.getAllByTestId("partner-errors-row")).toHaveLength(2);
    expect(screen.getByLabelText("Failed per day: 2027-01-01 0 of 20")).toBeTruthy();
  });
  it("says so when everybody answered", async () => {
    show(Promise.resolve({ data: { days: 7, partners: [row("Apify", 20, 0)] } }));
    expect(await screen.findByText("Every partner that was called has answered.")).toBeTruthy();
  });
  it("never looks fine when the counts could not be read", async () => {
    show(Promise.reject(new Error("down")));
    expect(await screen.findByText("The counts could not be read.")).toBeTruthy();
  });
});

describe("company check", () => {
  it("names refused shipments and the export board", () => {
    render(<ValidationBadge v={{ status: "verified", reasons: [], export_board: "not_listed", import_refusals: ["JP mhlw 2026-10-08: CUMIN SEEDS, irradiated"] }} />);
    const title = screen.getByTestId("validation-verified").title;
    expect(title).toContain("APEDA exporter list: not listed");
    expect(title).toContain("JP mhlw 2026-10-08: CUMIN SEEDS, irradiated");
  });
});
