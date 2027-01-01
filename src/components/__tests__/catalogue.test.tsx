import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Catalogue } from "../../pages/Catalogue";

const save = vi.fn();
const line = { product_id: "husk", hs_code: "121190", name: "Psyllium husk", products: [], markets: ["US"], active: true };
const data = { products: [line], corridors: [], defaults: { hs_codes: [], markets: [] }, active: true };

vi.mock("../../lib/auth", () => ({ useAuth: () => ({ user: { email: "a@b.invalid" } }) }));
vi.mock("../../api/hooks", () => ({
  useCatalogue: () => ({ data, isLoading: false, isError: false, refetch: vi.fn() }),
  useSaveCatalogue: () => ({ mutateAsync: save, isPending: false }),
  useScanOpportunities: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

describe("Catalogue", () => {
  beforeEach(() => save.mockReset().mockResolvedValue(data));

  it("saves how many tonnes fit in a box and that the goods are refrigerated", async () => {
    render(<Catalogue />);
    fireEvent.change(screen.getByLabelText("MT in a 20-foot box"), { target: { value: "12" } });
    fireEvent.click(screen.getByLabelText("Refrigerated"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0].products[0]).toMatchObject({ product_id: "husk", container_mt: 12, container_type: "reefer" });
  });
});
