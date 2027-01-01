import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "../ui/tooltip";
import { AppLayout } from "../AppLayout";

vi.mock("../../lib/auth", () => ({ useAuth: () => ({ user: null, logout: vi.fn(), signOut: vi.fn(), hasRole: () => false }) }));

const Where = () => {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
};

describe("search in the top bar", () => {
  it("opens the Deal Board with the words on Enter, and does nothing when empty", () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/"]}>
          <TooltipProvider><Routes><Route element={<AppLayout />}><Route path="*" element={<Where />} /></Route></Routes></TooltipProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const box = screen.getByLabelText("Search deals");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/");
    fireEvent.change(box, { target: { value: "rice & AE" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/deals?q=rice%20%26%20AE");
  });
});
