import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn() }, toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/api/client", async (orig) => ({ ...(await orig<object>()), api }));
vi.mock("sonner", () => ({ toast }));

import { CompliancePanel } from "@/components/deal/CompliancePanel";
import { merge, OrderLinesCard, toLines, TradeWithListButton } from "@/components/deal/OrderLines";
import type { Deal } from "@/api/types";

const line = (n: number, product: string, extra = {}) => ({
  line_no: n, product, hs_code: "10063020", quantity_mt: 60, buyer_price: 1200, supplier_price: 950, quality: null, packing: null,
  sell: 1200, buy: 950, amount: 72000, cost: 57000, margin_usd: 9000, margin_pct: 12.5, loses_money: false, loaded_mt: null, ...extra });
const view = { deal_id: "D-1", can_edit: true, why_not: null, quantity_mt: 120, total_sell: 144000, total_buy: 114000, costs_known: true,
  lines: [line(1, "1121 basmati"), line(2, "Broken rice", { loses_money: true, margin_usd: -100, margin_pct: -0.4 })] };
const deal = { deal_id: "D-1", hs_code: "10063020", quantity_mt: 100, status: "NEGOTIATING" } as unknown as Deal;
const show = (node: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{node}</MemoryRouter></QueryClientProvider>);
const type = (label: RegExp | string, value: string, at = 0) => fireEvent.change(screen.getAllByLabelText(label)[at], { target: { value } });

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("several products in one order", () => {
  it("shows what each product earns and warns about one that loses money", async () => {
    api.get.mockResolvedValue({ data: view });
    show(<OrderLinesCard deal={deal} />);
    expect(await screen.findByText("1121 basmati")).toBeTruthy();
    expect(screen.getByTestId("line-loses").textContent).toMatch(/loses money/);
    expect(screen.getByText(/Together 120 MT/).textContent).toContain("$144,000");
  });

  it("says why the list is fixed, and stays away from an order of one product that cannot change", async () => {
    api.get.mockResolvedValue({ data: { ...view, can_edit: false, why_not: "the order is PI_SENT" } });
    show(<OrderLinesCard deal={deal} />);
    expect(await screen.findByText(/Cannot be changed now: the order is PI_SENT/)).toBeTruthy();
    expect(screen.queryByTestId("order-lines-edit")).toBeNull();
    cleanup();
    api.get.mockResolvedValue({ data: { ...view, lines: [], can_edit: false } });
    const { container } = show(<OrderLinesCard deal={deal} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(container.textContent).toBe("");
  });

  it("changes the list and shows the reason when it is refused", async () => {
    api.get.mockResolvedValue({ data: view });
    api.put.mockRejectedValueOnce({ isAxiosError: true, response: { data: { detail: "two lines name the same product" } } }).mockResolvedValue({ data: view });
    show(<OrderLinesCard deal={deal} />);
    fireEvent.click(await screen.findByTestId("order-lines-edit"));
    type("MT", "50", 1);
    fireEvent.click(screen.getByText("Save the list"));
    expect((await screen.findByRole("alert")).textContent).toBe("two lines name the same product");
    fireEvent.click(screen.getByText("Save the list"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(api.put.mock.calls[1][1].lines.map((x: { quantity_mt: number }) => x.quantity_mt)).toEqual([60, 50]);
  });

  it("starts a trade from two pasted lists", async () => {
    api.post.mockResolvedValueOnce({ data: { lines: [{ product: "Basmati", hs_code: "10063020", quantity_mt: 60, price: 1200 },
      { product: "Broken rice", hs_code: "", quantity_mt: 40, price: 600 }] } })
      .mockResolvedValueOnce({ data: { lines: [{ product: "basmati", hs_code: "", quantity_mt: 60, price: 950 },
        { product: "broken rice", hs_code: "10064000", quantity_mt: 40, price: 450 }] } })
      .mockResolvedValueOnce({ data: { deal_id: "D-9" } });
    show(<TradeWithListButton />);
    fireEvent.click(screen.getByTestId("trade-with-list"));
    type(/Paste the list/, "the buyer's list");
    fireEvent.click(screen.getByText("Read the list"));
    await waitFor(() => expect((screen.getAllByLabelText("Product")[1] as HTMLInputElement).value).toBe("Broken rice"));
    type(/The prices are what/, "supplier_price");
    type(/Paste the list/, "the supplier's list");
    fireEvent.click(screen.getByText("Read the list"));
    expect((await screen.findByTestId("list-sum")).textContent).toContain("2 products, 100 MT");
    fireEvent.click(screen.getByText("Start trade"));
    expect(screen.getByRole("alert").textContent).toBe("Buyer company is missing.");
    type("Buyer company", "Gulf Foods");
    type(/Buyer's country/, "ae");
    type("Supplier company", "Mill One");
    fireEvent.click(screen.getByText("Start trade"));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(3));
    const [path, body] = api.post.mock.calls[2];
    expect(path).toBe("/deals/prearranged");
    expect(body).toMatchObject({ market: "AE", lines: [{ product: "Basmati", buyer_price: 1200, supplier_price: 950 },
      { product: "Broken rice", hs_code: "10064000", buyer_price: 600, supplier_price: 450 }] });
  });

  it("says which line and field is missing", () => {
    const row = { product: "Basmati", hs_code: "1006", quantity_mt: "1,000", buyer_price: "10", supplier_price: "", quality: "", packing: "" };
    expect(toLines([row]).missing).toBe("Line 1 (Basmati): Supplier asks, USD/MT is missing.");
    expect(toLines([]).missing).toMatch(/at least one/);
    expect(toLines([{ ...row, supplier_price: "9" }]).lines[0].quantity_mt).toBe(1000);
    expect(merge([row], [{ product: "BASMATI", hs_code: "", quantity_mt: 1, price: null }], "buyer_price")).toEqual([row]);
  });

  it("asks for the loaded tonnes of every product", async () => {
    api.get.mockImplementation((path: string) => Promise.resolve({ data: path.endsWith("/lines") ? view
      : { deal_id: "D-1", trade: null, shipment: null, payer: null, loading: null, bl_seal_numbers: [], holds: [], cleared_holds: [], updated_at: "" } }));
    api.post.mockResolvedValue({ data: {} });
    show(<CompliancePanel deal={deal} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/deals/D-1/lines"));
    fireEvent.click(screen.getByText(/Record loading/));
    type(/Container number/, "MSCU1234565");
    type(/Seal number/, "S1");
    fireEvent.change(await screen.findByLabelText(/1121 basmati: loaded MT/), { target: { value: "59" } });
    fireEvent.click(screen.getByText("Record loading"));
    expect(toast.error.mock.calls[0][0]).toMatch(/every product/);
    fireEvent.change(screen.getByLabelText(/Broken rice: loaded MT/), { target: { value: "0" } });
    fireEvent.click(screen.getByText("Record loading"));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1].lines).toEqual([{ line_no: 1, loaded_mt: 59 }, { line_no: 2, loaded_mt: 0 }]);
  });
});
