import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { api, toast } = vi.hoisted(() => ({ api: { get: vi.fn(), post: vi.fn() }, toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import { CustomsRecordsDialog } from "@/components/directory/CustomsRecordsDialog";

const report = {
  added: 1, updated: 0, skipped: 0, find_contacts: ["buyer:lakeview"], note: null, period: { from: "2025-11-11", to: "2026-11-10" },
  importers: [{ id: "buyer:lakeview", name: "Lakeview Foods", new: true, annual_mt: 144.2, shipments: 7, last_import: "2026-11-10",
    suppliers: [{ name: "Kaveri Rice" }], email: null, do_not_contact: false }],
};

async function openAndPick() {
  render(<QueryClientProvider client={new QueryClient()}><CustomsRecordsDialog onClose={() => {}} /></QueryClientProvider>);
  const box = screen.getByPlaceholderText(/Product or HS code/);
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: "basmati" } });
  fireEvent.click(await screen.findByText(/100630/));
}
const importButton = () => screen.getByRole("button", { name: "Import" }) as HTMLButtonElement;

beforeEach(() => {
  api.get.mockResolvedValue({ data: { results: [{ code: "100630", name: "Basmati rice", description: "Rice", search_name: "basmati rice" }] } });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("customs records upload", () => {
  it("sends a pasted table, shows the importers, then looks for their e-mails", async () => {
    api.post.mockResolvedValueOnce({ data: report }).mockResolvedValueOnce({ data: { asked: 1, found: 1 } });
    await openAndPick();
    expect(importButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Or paste the table/), { target: { value: "Consignee,Shipper\nA,B" } });
    fireEvent.click(importButton());
    expect(await screen.findByText("Lakeview Foods")).toBeTruthy();
    expect(screen.getByText(/144 MT a year.*buys from Kaveri Rice/)).toBeTruthy();
    expect(await screen.findByText(/E-mail found for 1 of 1/)).toBeTruthy();
    const [path, , options] = api.post.mock.calls[0];
    expect(path).toBe("/trade-min/buyers/customs-records");
    expect(options.params).toMatchObject({ hs_code: "100630", product: "basmati rice" });
    expect(api.post.mock.calls[1][1]).toEqual({ ids: ["buyer:lakeview"] });
  });

  it("says why a file was refused and stores nothing", async () => {
    api.post.mockRejectedValueOnce({ response: { data: { detail: "The file is empty." } } });
    await openAndPick();
    fireEvent.change(screen.getByLabelText(/^File/), { target: { files: [new File(["x"], "a.csv")] } });
    fireEvent.click(importButton());
    expect((await screen.findByRole("alert")).textContent).toBe("The file is empty.");
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  });

  it("stops a file over 4 MB before sending it", async () => {
    await openAndPick();
    const big = new File(["x"], "a.csv");
    Object.defineProperty(big, "size", { value: 4_000_001 });
    fireEvent.change(screen.getByLabelText(/^File/), { target: { files: [big] } });
    expect(screen.getByText(/larger than 4 MB/)).toBeTruthy();
    expect(importButton().disabled).toBe(true);
  });
});
