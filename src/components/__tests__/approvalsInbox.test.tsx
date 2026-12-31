import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

let gates: Record<string, unknown>[] = [];
const mutateAsync = vi.fn();
vi.mock("@/api/hooks", async (orig) => ({
  ...(await orig<object>()),
  useApprovals: () => ({ data: gates, isLoading: false, isError: false, refetch: vi.fn() }),
  useApprovalStream: () => ({ connected: true, lostSince: null, attempts: 0, reconnect: vi.fn() }),
  useNegotiationEmails: () => ({ data: undefined }),
  useResolveApproval: () => ({ mutateAsync, isPending: false }),
  useDealLedger: () => ({ data: undefined }),
}));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<object>()), useAuth: () => ({ user: { email: "ops@portless.in" } }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));

import { toast } from "sonner";
import { ApprovalsInbox } from "@/pages/ApprovalsInbox";
import { oldestOf } from "@/lib/approvals";

afterEach(() => { cleanup(); mutateAsync.mockReset(); });

const gate = (id: string, at: string, more = {}) => ({
  approval_id: id, deal_id: `DEAL-${id}`, action: "ISSUE_PO", status: "PENDING", autonomy_level: "L0", summary: `Order of ${id}`,
  financial_impact_usd: 18000, risk_flags: [], created_at: at, expires_at: null, callback_payload: {}, ...more,
});
const page = () => <MemoryRouter><ApprovalsInbox /></MemoryRouter>;

describe("approvals inbox", () => {
  it("the longest waiting gate is found in either order", () => {
    const rows = [gate("NEW", "2026-12-31T10:00:00Z"), gate("OLD", "2026-12-29T10:00:00Z")];
    expect(oldestOf(rows).approval_id).toBe("OLD");
    expect(oldestOf([...rows].reverse()).approval_id).toBe("OLD");
  });

  it("'Review oldest pending' opens the oldest although the list starts with the newest", () => {
    gates = [gate("NEW", "2026-12-31T10:00:00Z"), gate("OLD", "2026-12-29T10:00:00Z")];
    render(page());
    fireEvent.click(screen.getByText("Review oldest pending"));
    expect(screen.getByText("View Deal").closest("a")?.getAttribute("href")).toBe("/deals/DEAL-OLD");
  });

  it("the opened gate loses its buttons once it is decided anywhere", () => {
    gates = [gate("A", "2026-12-31T10:00:00Z")];
    const view = render(page());
    fireEvent.click(screen.getByText("Review oldest pending"));
    expect(screen.getByText("Approve")).toBeTruthy();
    gates = [gate("A", "2026-12-31T10:00:00Z", { status: "APPROVED", resolved_by: "cfo@portless.in", resolved_at: "2026-12-31T11:00:00Z" })];
    view.rerender(page());
    expect(screen.queryByText("Approve")).toBeNull();
  });

  it("a step of a cancelled order says why, not 'already resolved'", async () => {
    gates = [gate("A", "2026-12-31T10:00:00Z")];
    mutateAsync.mockRejectedValue({ response: { status: 409, data: { detail: "Approval 'A' (ISSUE_PO) cannot be approved: the deal is now CANCELLED." } } });
    render(page());
    fireEvent.click(screen.getByText("Review oldest pending"));
    fireEvent.click(screen.getByText("Approve"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This step is no longer possible", expect.anything()));
    expect(toast.info).not.toHaveBeenCalled();
  });
});
