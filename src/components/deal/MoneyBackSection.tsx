import { toast } from "sonner";
import { Undo2 } from "lucide-react";
import { api, errorMessage } from "@/api/client";
import { useRelayRefresh } from "@/api/relays";
import type { EscrowRecord, MoneyBack } from "@/api/types";
import { askReason } from "@/components/ReasonDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtDateTime, fmtUSD } from "@/lib/utils";

const OPEN = ["NEEDS_FACTS", "ASKED", "OFFERED", "AGREED", "PAYING"];

/** Where one part of the money stands, in plain words. */
export function moneyBackText(m: MoneyBack): string {
  switch (m.status) {
    case "NEEDS_FACTS":
      return m.quantity_mt ? "waiting for the buyer's photos" : "waiting for the bad quantity and photos from the buyer";
    case "ASKED":
      return "needs your approval";
    case "OFFERED":
      return "offered: waiting for the buyer's answer";
    case "AGREED":
      return "approved, but not sent yet";
    case "PAYING":
      return "sent to the provider, but its answer was lost: look it up there and record it";
    case "PAID":
      return `returned ${m.paid_by === "bank" ? "by bank transfer" : "from the escrow"}${m.paid_at ? ` on ${fmtDateTime(m.paid_at)}` : ""}`;
    case "REFUSED":
      return "refused";
    default:
      return "no longer needed";
  }
}

const title = (m: MoneyBack) =>
  m.kind === "short_loaded"
    ? `Less loaded: ${m.loaded_mt ?? "?"} of ${m.ordered_mt ?? "?"} MT`
    : `Bad goods: ${m.quantity_mt ?? "?"} of ${m.loaded_mt ?? "?"} MT`;

/** Money that goes back to the buyer while the order goes on: less loaded, or a part of the goods bad. */
export function MoneyBackSection({ escrow, dealId, isStaff }: { escrow: EscrowRecord; dealId: string; isStaff: boolean }) {
  const refresh = useRelayRefresh(dealId);
  const base = `/escrow-guard/escrows/${escrow.escrow_id}/money-back`;
  const items = escrow.money_back ?? [];
  const canReport = isStaff && Boolean(escrow.inspection_opened_at) && !escrow.buyer_accepted_at && !escrow.disputed;
  if (!items.length && !canReport) return null;

  async function send(done: string, path: string, body: Record<string, unknown>) {
    try {
      await api.post(`${base}${path}`, body);
      toast.success(done);
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  const number = (v: string) => (v ? Number(v) : undefined);

  async function report() {
    const r = await askReason({
      title: "The buyer reports bad goods",
      consequence: "Holds the remaining payment and asks the buyer for the quantity and photos. PortLess then prepares an offer for your approval.",
      reasonLabel: "What the buyer said (who, how, when)", minReason: 10, confirm: "Record", tone: "warning",
      fields: [{ name: "quantity", label: "Bad quantity (MT), if known", type: "number" }],
    });
    if (r) await send("Recorded", "", { reason: r.reason, quantity_mt: number(r.values.quantity) });
  }
  async function change(m: MoneyBack) {
    const r = await askReason({
      title: "Change the claim",
      consequence: "The approval is asked again with these figures. Empty fields stay as they are; a new quantity works the amount out again.",
      reasonLabel: "Why", minReason: 5, confirm: "Save",
      fields: [
        { name: "quantity", label: "Bad quantity (MT)", type: "number", placeholder: String(m.quantity_mt ?? "") },
        { name: "amount", label: `Give back (${escrow.currency})`, type: "number", placeholder: m.amount ? String(m.amount) : "" },
        { name: "supplier", label: `The supplier pays of it (${escrow.currency})`, type: "number", placeholder: String(m.supplier_amount) },
        { name: "leg", label: "Supplier leg (only with several suppliers)", placeholder: "LEG-…" },
      ],
    });
    if (r) {
      await send("Changed: the approval is asked again", `/${m.money_back_id}/change`, {
        reason: r.reason, quantity_mt: number(r.values.quantity), amount: number(r.values.amount),
        supplier_amount: number(r.values.supplier), leg_id: r.values.leg || undefined,
      });
    }
  }
  async function answer(m: MoneyBack, agrees: boolean) {
    const r = await askReason({
      title: agrees ? "The buyer accepts the offer" : "The buyer refuses the offer",
      consequence: agrees
        ? `${fmtUSD(m.amount)} goes back to the buyer now, and the rest of the goods count as accepted.`
        : "It becomes a full dispute. The remaining payment stays on hold.",
      reasonLabel: "How the buyer answered (who, when)", minReason: 5, confirm: "Record the answer", tone: agrees ? "success" : "destructive",
    });
    if (r) await send("Answer recorded", `/${m.money_back_id}/answer`, { agrees, reason: r.reason });
  }
  async function record(m: MoneyBack) {
    const r = await askReason({
      title: `How did ${fmtUSD(m.amount)} go back?`,
      consequence: "Records what really happened; it sends no money. Check it at the provider or the bank first.",
      reasonLabel: "Note", minReason: 10, confirm: "Record",
      fields: [
        { name: "outcome", label: "Result", type: "select", initial: "escrow", required: true, options: [
          { value: "escrow", label: "Returned by the escrow provider" },
          { value: "bank", label: "Paid by bank transfer from our account" },
          { value: "not_paid", label: "Not paid" },
        ] },
        { name: "reference", label: "Provider or bank reference", required: true },
      ],
    });
    if (r) await send("Recorded", `/${m.money_back_id}/record`, { outcome: r.values.outcome, reference: r.values.reference, reason: r.reason });
  }

  return (
    <div className="space-y-2" data-testid="money-back">
      <div className="flex items-center gap-2 flex-wrap">
        <Undo2 className="w-3.5 h-3.5 text-[#28c2a0]" />
        <p className="text-xs font-semibold">Money back to the buyer</p>
        {canReport && (
          <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void report()}>Buyer reports bad goods</Button>
        )}
      </div>
      {items.map((m) => (
        <div key={m.money_back_id} className="rounded-lg border border-border bg-secondary p-3 text-xs space-y-1" data-testid={`money-back-${m.money_back_id}`}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">{title(m)}</span>
            {m.amount > 0 && <span className="font-semibold text-[#f5a623]">{fmtUSD(m.amount)}</span>}
            <Badge variant={m.status === "PAID" ? "success" : OPEN.includes(m.status) ? "warning" : "secondary"} className="text-[9px]">
              {moneyBackText(m)}
            </Badge>
          </div>
          {m.supplier_amount > 0 && m.status !== "REFUSED" && m.status !== "WITHDRAWN" && (
            <p className="text-muted-foreground">The supplier gets {fmtUSD(m.supplier_amount)} less.</p>
          )}
          {m.kind === "partly_bad" && <p className="text-muted-foreground break-words">{m.reason}</p>}
          {m.note && <p className="text-muted-foreground break-words">{m.note}</p>}
          {isStaff && (
            <div className="flex gap-2 flex-wrap pt-1">
              {m.kind === "partly_bad" && (m.status === "NEEDS_FACTS" || m.status === "ASKED") && (
                <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void change(m)}>Change figures</Button>
              )}
              {m.status === "OFFERED" && (
                <>
                  <Button variant="success" size="sm" className="h-7 text-[11px]" onClick={() => void answer(m, true)}>Buyer accepts</Button>
                  <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void answer(m, false)}>Buyer refuses</Button>
                </>
              )}
              {(m.status === "AGREED" || m.status === "PAYING") && (
                <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void record(m)}>Record how it was paid</Button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
