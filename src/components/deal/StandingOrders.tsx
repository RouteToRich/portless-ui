import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CalendarClock } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { AutopilotApi, useStandingOrders } from "@/api/autopilot";
import type { StandingOrder, StandingOrderInput, StandingStep } from "@/api/autopilot";
import { fmtUSD } from "@/lib/utils";
import { askReason } from "@/components/ReasonDialog";
import { limitsBody, paymentFields } from "@/components/deal/LimitsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const EVERY = [["week-1", "every week"], ["week-2", "every 2 weeks"], ["month-1", "every month"], ["month-2", "every 2 months"],
  ["month-3", "every 3 months"], ["month-6", "every 6 months"], ["month-12", "every year"]].map(([value, label]) => ({ value, label }));
const small = "h-7 text-[11px] px-2";

export const rhythm = (o: Pick<StandingOrder, "every" | "interval">) =>
  EVERY.find((e) => e.value === `${o.every}-${o.interval}`)?.label ?? `every ${o.interval} ${o.every}s`;

/** The dialog's answers as the request; a text when they do not fit together. */
export function standingBody(v: Record<string, string>): StandingOrderInput | string {
  if (!!v.margin !== !!v.cost) return "Limits need both the lowest margin and the highest cost.";
  if (v.payment && !v.margin) return "A payment limit needs the lowest margin and the highest cost too.";
  const [every, interval] = v.every.split("-");
  return {
    quantity_mt: Number(v.qty), every: every as "week" | "month", interval: Number(interval), next_date: v.next,
    ...(v.price ? { buyer_price_usd: Number(v.price) } : {}),
    ...(v.count ? { max_orders: Number(v.count) } : {}),
    ...(v.end ? { end_date: v.end } : {}),
    ...(v.margin ? { limits: limitsBody(v, "standing order") } : {}),
  };
}

/** Repeat a completed deal on a fixed rhythm. */
export function StandingOrderButton({ dealId, quantityMt }: { dealId: string; quantityMt?: number | null }) {
  const qc = useQueryClient();
  async function go() {
    const r = await askReason({
      title: "Standing order", reasonLabel: false, confirm: "Start standing order", tone: "success",
      consequence: "On each date PortLess opens a new order with the same buyer and supplier and prepares the offer to the buyer. "
        + "Screening and compliance run again every time. Without limits, the offer and the later steps wait for your approval.",
      fields: [
        { name: "qty", label: "Quantity each time, MT", type: "number", required: true, initial: quantityMt ? String(quantityMt) : undefined },
        { name: "every", label: "How often", type: "select", required: true, options: EVERY, initial: "month-1" },
        { name: "next", label: "Next order on", type: "date", required: true },
        { name: "price", label: "Agreed price per MT, USD", type: "number", hint: "Empty: the last price, moved by the supplier's own change." },
        { name: "count", label: "Stop after this many orders", type: "number" },
        { name: "end", label: "Last date", type: "date" },
        { name: "margin", label: "Limits: lowest margin, %", type: "number", hint: "With both limits, each new order runs by itself inside them." },
        { name: "cost", label: "Limits: highest total cost per order, USD", type: "number" },
        ...paymentFields(false),
      ],
    });
    if (!r) return;
    const body = standingBody(r.values);
    if (typeof body === "string") { toast.error("Not started", { description: body }); return; }
    try {
      const o = await AutopilotApi.createStandingOrder(dealId, body);
      toast.success(`Standing order started: ${rhythm(o)}`, { description: `Next on ${o.next_date}. It is listed on Prospects.` });
      qc.invalidateQueries({ queryKey: ["standing-orders"] });
    } catch (e) {
      toast.error("Not started", { description: errorMessage(e) });
    }
  }
  return <Button size="sm" variant="outline" className="h-8 text-xs" onClick={go} data-testid="standing-order">Standing order</Button>;
}

const ASK: Partial<Record<StandingStep, { title: string; consequence: string; confirm: string }>> = {
  end: { title: "End the standing order", consequence: "No more orders are opened. Orders already opened go on. An ended standing order cannot be started again.", confirm: "End it" },
  "open-now": { title: "Open the next order now", consequence: "The next order is opened today instead of on its date, and the date after it moves on by one step.", confirm: "Open now" },
};
const DONE: Record<StandingStep, string> = { pause: "Paused", resume: "Running again", end: "Ended", "open-now": "Order opened" };

function Row({ o }: { o: StandingOrder }) {
  const qc = useQueryClient();
  const last = o.runs[o.runs.length - 1];
  async function step(s: StandingStep) {
    const ask = ASK[s];
    if (ask && !(await askReason({ ...ask, reasonLabel: false }))) return;
    try {
      const now = await AutopilotApi.stepStandingOrder(o.order_id, s);
      const problem = s === "open-now" ? now.runs[now.runs.length - 1]?.problem : null;
      if (problem) toast.error("No order opened", { description: problem });
      else toast.success(DONE[s]);
    } catch (e) {
      toast.error("Not done", { description: errorMessage(e) });
    }
    qc.invalidateQueries({ queryKey: ["standing-orders"] });
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={`standing-${o.order_id}`}>
      <span className="font-medium">{o.buyer}</span>
      <Badge variant={o.status === "active" ? "success" : "secondary"}>{o.status}</Badge>
      <span className="text-muted-foreground">
        {o.quantity_mt} MT · HS {o.hs_code} → {o.market} · {rhythm(o)} · next {o.next_date} · {o.opened}{o.max_orders ? ` of ${o.max_orders}` : ""} opened
        {o.buyer_price_usd ? ` · ${fmtUSD(o.buyer_price_usd)} per MT` : ""}
        {o.limits ? ` · by itself from ${o.limits.min_margin_pct} % margin` : " · asks you at each step"}
      </span>
      {last?.deal_id && <Link className="text-primary hover:underline" to={`/deals/${last.deal_id}`}>last order</Link>}
      <span className="ml-auto flex gap-1">
        {o.status === "active" && <Button size="sm" variant="outline" className={small} onClick={() => step("open-now")}>Open now</Button>}
        <Button size="sm" variant="ghost" className={small} onClick={() => step(o.status === "active" ? "pause" : "resume")}>{o.status === "active" ? "Pause" : "Resume"}</Button>
        <Button size="sm" variant="ghost" className={small} onClick={() => step("end")}>End</Button>
      </span>
      {last?.problem && <p className="basis-full text-[#f5a623]">{last.due}: {last.problem}</p>}
    </div>
  );
}

/** Standing orders that run or are paused (Prospects). */
export function StandingOrdersCard() {
  const { data, error } = useStandingOrders();
  const rows = (data ?? []).filter((o) => o.status !== "ended");
  if (error) return <p className="text-xs text-[#ff5d6c]">Standing orders could not be read: {errorMessage(error)}</p>;
  if (rows.length === 0) return null;
  return (
    <Card data-testid="standing-orders">
      <CardContent className="p-3 space-y-2 text-xs">
        <div className="flex items-center gap-1.5 text-sm font-medium"><CalendarClock className="w-4 h-4 text-[#28c2a0]" /> Standing orders ({rows.length})</div>
        {rows.map((o) => <Row key={o.order_id} o={o} />)}
      </CardContent>
    </Card>
  );
}
