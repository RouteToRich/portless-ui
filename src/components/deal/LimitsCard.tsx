import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { errorMessage } from "@/api/client";
import { AutopilotApi, useDealLimits } from "@/api/autopilot";
import type { LimitsInput, LimitsView } from "@/api/autopilot";
import { useRelayRefresh } from "@/api/relays";
import type { Deal } from "@/api/types";
import { fmtUSD } from "@/lib/utils";
import { askReason, type ReasonField } from "@/components/ReasonDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const ENDED = ["PAID", "CANCELLED", "REFUNDED", "NEGOTIATION_FAILED"];

/** The payment fields, shared with standing orders. */
export const paymentFields = (required: boolean): ReasonField[] => [
  { name: "payment", label: "Highest single payment without asking, USD", type: "number",
    hint: "Empty: every payment still asks you." },
  { name: "newSupplier", label: "First payment to a supplier we never paid", type: "select", required, initial: required ? "ask" : undefined,
    options: [{ value: "ask", label: "Always ask me" }, { value: "pay", label: "May go out within the limit" }] },
];

export function limitsBody(v: Record<string, string>, reason: string): LimitsInput {
  return {
    min_margin_pct: Number(v.margin), max_cost_usd: Number(v.cost), reason,
    ...(v.payment ? { max_payment_usd: Number(v.payment), pay_new_suppliers: v.newSupplier === "pay" } : {}),
    ...(v.days ? { days: Number(v.days) } : {}),
  };
}

function Now({ view }: { view: LimitsView }) {
  const n = view.now;
  if (!n) return <p className="text-muted-foreground">Margin and cost are not known yet: they need a price from both sides and a cost sheet.</p>;
  const l = view.active ? view.limits : null;
  const outside = !!l && (n.margin_pct < l.min_margin_pct || n.cost_usd > l.max_cost_usd);
  return (
    <p data-testid="limits-now" className={outside ? "text-[#f5a623]" : undefined}>
      Now: margin <b>{n.margin_pct} %</b>, total cost <b>{fmtUSD(n.cost_usd)}</b> for {n.quantity_mt} MT
      {l && (outside ? ". Outside the limits, so PortLess asks you." : ". Inside the limits.")}
    </p>
  );
}

/** Approve a deal once: PortLess takes every step inside the limits and asks only outside them. */
export function LimitsCard({ deal }: { deal: Deal }) {
  const over = ENDED.includes(String(deal.status));
  const { data, error } = useDealLimits(deal.deal_id, !over);
  const refresh = useRelayRefresh(deal.deal_id);
  if (over) return null;
  if (!data) {
    return error ? <p className="text-xs text-[#ff5d6c]" data-testid="limits-error">Deal limits could not be read: {errorMessage(error)}</p> : null;
  }
  const l = data.active ? data.limits : null;

  async function set() {
    const r = await askReason({
      title: l ? "Change the limits" : "Set limits for this deal",
      consequence: "PortLess then takes the next steps of this deal by itself: offers, agreement, invoice, order, freight and customs, "
        + "as long as the margin and the total cost stay inside the limits. Outside them it asks you.\n"
        + "Compliance questions, refunds, the buyer's acceptance of the goods and anything with a warning always wait for a person.",
      reasonLabel: "Why these limits (kept on the record)", confirm: l ? "Change limits" : "Set limits", tone: "warning",
      fields: [
        { name: "margin", label: "Lowest margin, %", type: "number", required: true, hint: `Not under this deal's floor of ${data!.floor_pct} %.`,
          initial: l ? String(l.min_margin_pct) : undefined },
        { name: "cost", label: "Highest total cost, USD", type: "number", required: true, initial: l ? String(l.max_cost_usd) : undefined,
          hint: "Supplier, freight, inspection, insurance and fees together." },
        ...paymentFields(true).map((f) => f.name === "payment" ? { ...f, initial: l?.max_payment_usd ? String(l.max_payment_usd) : undefined }
          : { ...f, initial: l?.pay_new_suppliers ? "pay" : "ask" }),
        { name: "days", label: "Days they last", type: "number", initial: "120", required: true },
      ],
    });
    if (!r) return;
    try {
      await AutopilotApi.setLimits(deal.deal_id, limitsBody(r.values, r.reason));
      toast.success("Limits set", { description: "They apply from the next approval. Approvals already waiting still need you." });
      refresh();
    } catch (e) {
      toast.error("Limits not set", { description: errorMessage(e) });
    }
  }

  async function end() {
    const r = await askReason({ title: "End the limits", consequence: "PortLess asks for every approval of this deal again.", confirm: "End limits" });
    if (!r) return;
    try {
      await AutopilotApi.endLimits(deal.deal_id, r.reason);
      toast.success("Limits ended");
      refresh();
    } catch (e) {
      toast.error("Limits not ended", { description: errorMessage(e) });
    }
  }

  return (
    <Card data-testid="deal-limits">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#28c2a0]" /><CardTitle>Deal limits</CardTitle>
            <Badge variant={l ? "success" : "secondary"}>{l ? "on" : data.limits ? "ended by date" : "off"}</Badge>
          </div>
          <div className="flex gap-2">
            {l && <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={end} data-testid="limits-end">End</Button>}
            <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={set} data-testid="limits-set">{l ? "Change" : "Set limits"}</Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="text-xs space-y-1.5">
        {l ? (
          <>
            <p>Goes ahead by itself while the margin is at least <b>{l.min_margin_pct} %</b> and the total cost at most <b>{fmtUSD(l.max_cost_usd)}</b>.</p>
            <p>{l.max_payment_usd
              ? <>Payments up to <b>{fmtUSD(l.max_payment_usd)}</b> go out without asking{l.pay_new_suppliers ? "." : ", except the first one to a supplier we never paid."}</>
              : "Every payment still asks you."}</p>
            {l.max_payment_usd && data.two_people_from_usd
              ? <p className="text-muted-foreground">Payments from {fmtUSD(data.two_people_from_usd)} always need two people.</p> : null}
          </>
        ) : <p className="text-muted-foreground">Set a lowest margin and a highest cost once, and PortLess runs the steps inside them without asking.</p>}
        <Now view={data} />
        {l && <p className="text-muted-foreground">Set by {l.set_by} on {l.set_at.slice(0, 10)}, until {l.expires_at.slice(0, 10)}: {l.reason}</p>}
      </CardContent>
    </Card>
  );
}
