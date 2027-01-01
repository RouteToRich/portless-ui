import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Boxes, Phone, Plus, RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { CompositionApi, useComposition } from "@/api/composition";
import type { CompositionView, ContainerChoice, FirmOffer, LegStatus, SupplierLeg } from "@/api/composition";
import { useRelayRefresh } from "@/api/relays";
import type { Deal, SupplierOffer } from "@/api/types";
import { isProspect } from "@/lib/prospect";
import { countdown, fmtUSD } from "@/lib/utils";
import { askReason } from "@/components/ReasonDialog";
import { CombinationView, OtherCombinations } from "@/components/deal/CombinationView";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const small = "h-7 text-[11px] gap-1 px-2";
const qty = (n?: number | null) => (n == null ? "—" : `${n.toLocaleString("en-US")} MT`);
const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : "—");
const num = (v?: string) => (v ? Number(v) : undefined);
const PHONE = "How you heard it (who, how, when)";

const LEG_LABEL: Record<LegStatus, { label: string; variant: "success" | "warning" | "secondary" | "destructive" }> = {
  proposed: { label: "proposed", variant: "secondary" },
  requested: { label: "asked to confirm", variant: "warning" },
  confirmed: { label: "confirmed", variant: "success" },
  declined: { label: "declined", variant: "destructive" },
  no_reply: { label: "no reply", variant: "destructive" },
  replaced: { label: "replaced", variant: "secondary" },
  cancelled: { label: "cancelled", variant: "secondary" },
};
const DECISION = {
  close_now: { label: "Close now", variant: "success" },
  wait: { label: "Wait", variant: "warning" },
  none: { label: "No combination yet", variant: "secondary" },
} as const;

type Act = (ok: string, fn: () => Promise<unknown>) => Promise<void>;

/** What a supplier's share still allows an operator to do. */
export function legActions(l: Pick<SupplierLeg, "status" | "po_id" | "po_ack" | "request_delivered">) {
  return {
    answer: l.status === "requested",
    poAck: l.status === "confirmed" && !!l.po_id && l.po_ack !== "acknowledged",
    cancel: l.status === "requested" || l.status === "confirmed",
  };
}

/** Companies whose offer can be typed in: the prospect's buyers and suppliers. */
export function offerChoices(deal: Pick<Deal, "buyer_candidates" | "supplier_offers" | "match_results">) {
  const out = new Map<string, string>();
  for (const b of deal.buyer_candidates ?? []) {
    if (b.status !== "declined") out.set(`buyer:${b.candidate_id}`, `Buyer: ${b.legal_name}`);
  }
  for (const s of [...(deal.supplier_offers ?? []), ...(deal.match_results ?? [])] as Partial<SupplierOffer>[]) {
    if (s.supplier_id) out.set(`supplier:${s.supplier_id}`, `Supplier: ${s.company_name || s.supplier_id}`);
  }
  return [...out].map(([value, label]) => ({ value, label }));
}

function Offers({ side, view, act, dealId }:
  { side: "buyer" | "supplier"; view: CompositionView; act: Act; dealId: string }) {
  const rows = view.live_offers.filter((o) => o.side === side);
  async function withdraw(o: FirmOffer) {
    const r = await askReason({
      title: `${o.company_name || o.counterparty_id} took the offer back`,
      consequence: "The offer is no longer used, and the best combination is worked out again without it.",
      reasonLabel: PHONE, confirm: "Remove offer", tone: "warning",
    });
    if (r) await act("Offer removed", () => CompositionApi.withdrawOffer(dealId, { side, counterparty_id: o.counterparty_id, reason: r.reason }));
  }
  return (
    <div className="rounded-lg border border-border p-3 space-y-2 min-w-0" data-testid={`offers-${side}`}>
      <p className="text-xs font-semibold">{side === "buyer" ? "What buyers offer" : "What suppliers offer"} ({rows.length})</p>
      {rows.length === 0 && <p className="text-xs text-muted-foreground">
        {side === "buyer" ? "No buyer has named a price and quantity yet." : "No supplier has a valid quote yet."}</p>}
      {rows.map((o) => {
        const b = view.thread_bounds[`${side}:${o.counterparty_id}`];
        const limit = side === "buyer" ? b?.min_offer_usd_per_mt : b?.max_fob_usd_per_mt;
        return (
          <div key={o.offer_id} className="border-t border-border pt-2 text-xs space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-medium">{o.company_name || o.counterparty_id}</span>
              <Badge variant={o.verified ? "success" : "warning"} className="text-[9px] h-4 px-1.5">{o.verified ? "verified" : "not verified"}</Badge>
              {o.origin_deal_id && o.origin_deal_id !== dealId && <span className="text-[10px] text-muted-foreground">from another prospect</span>}
              {(!o.origin_deal_id || o.origin_deal_id === dealId) && (
                <button type="button" className="ml-auto text-[10px] text-muted-foreground hover:text-foreground underline"
                  onClick={() => withdraw(o)}>Withdrawn</button>)}
            </div>
            <p>
              <span className="font-mono">{fmtUSD(o.price_usd_per_mt)}</span>/MT {o.incoterm ?? ""} {o.port ?? ""} · {side === "supplier" ? "up to " : ""}{qty(o.quantity_mt)}
              {side === "supplier" && o.min_quantity_mt ? `, at least ${qty(o.min_quantity_mt)}` : ""}
            </p>
            <p className="text-muted-foreground">
              {o.date_by ? `${side === "buyer" ? "ship by" : "ready by"} ${day(o.date_by)} · ` : ""}
              {o.valid_until ? `valid for ${countdown(o.valid_until)}` : "no end date"}
              {limit != null && ` · ${side === "buyer" ? "we can sell from" : "we can pay up to"} ${fmtUSD(limit)}`}
            </p>
          </div>
        );
      })}
    </div>
  );
}

const BOX: Record<string, string> = { "20DRY": "20 ft", "40DRY": "40 ft", "40HC": "40 ft high", "20RF": "20 ft cooled", "40RH": "40 ft cooled", LCL: "shared container" };
const boxesInWords = (c: ContainerChoice) =>
  Object.entries(c.boxes).map(([code, n]) => `${n} × ${BOX[code] ?? code}`).join(" + ");

function Legs({ view, act, dealId, market }: { view: CompositionView; act: Act; dealId: string; market: string }) {
  const live = view.legs.filter((l) => l.status === "proposed" || l.status === "requested" || l.status === "confirmed");
  const { data: plan } = useQuery({
    queryKey: ["deal", dealId, "containers", live.map((l) => `${l.leg_id}:${l.quantity_mt}`).join()],
    queryFn: () => CompositionApi.containers(dealId), enabled: live.length > 1, staleTime: 600_000 });
  async function sellRest(l: SupplierLeg) {
    const r = await askReason({
      title: `Find a buyer for ${qty(l.rest_mt)} more from ${l.company_name}`,
      consequence: "Opens a new prospect with this supplier and writes to the known buyers of the product. This order is not changed. The supplier confirms its price again before anything is sold.",
      reasonLabel: false, confirm: "Find a buyer", tone: "success",
      fields: [{ name: "market", label: "Country to sell in (two letters)", initial: market, required: true }],
    });
    if (!r) return;
    await act("New prospect opened", async () => {
      const out = await CompositionApi.sellRest(dealId, l.leg_id, r.values.market);
      toast.info(`${out.buyers} buyer${out.buyers === 1 ? "" : "s"} found`, { description: `Prospect ${out.deal_id}` });
    });
  }
  async function answer(l: SupplierLeg, yes: boolean) {
    const r = await askReason({
      title: `${l.company_name} ${yes ? "confirmed" : "cannot supply"} ${qty(l.quantity_mt)}`,
      consequence: yes
        ? "Opens the order confirmation in the approvals inbox. Once every supplier has confirmed, the buyer gets the proforma invoice."
        : "The remaining offers are searched for this quantity only, and the next supplier is asked. The other suppliers are not touched.",
      reasonLabel: PHONE, confirm: yes ? "Record yes" : "Record no", tone: yes ? "success" : "warning",
    });
    if (!r) return;
    await act(yes ? "Recorded, approval requested" : "Recorded, looking for a replacement",
      () => CompositionApi.answer(dealId, l.leg_id, yes ? "confirmed" : "declined", r.reason));
  }
  async function poAck(l: SupplierLeg) {
    const r = await askReason({
      title: `${l.company_name} accepted the purchase order`, consequence: "The inspection at this supplier is booked once the ready date is known.",
      reasonLabel: false, confirm: "Record", tone: "success",
      fields: [{ name: "ready", label: "Goods ready on", type: "date", initial: l.ready_date ?? undefined }],
    });
    if (r) await act("Purchase order accepted", () => CompositionApi.poAck(dealId, l.leg_id, r.values.ready));
  }
  async function cancel(l: SupplierLeg) {
    const r = await askReason({
      title: `Cancel ${qty(l.quantity_mt)} from ${l.company_name}`,
      consequence: "The order gets smaller by this quantity. Only continue if the buyer has agreed to receive less.",
      reasonLabel: "Why, and how the buyer agreed", minReason: 10, confirm: "The buyer agreed, cancel it", tone: "destructive",
    });
    if (r) await act("Quantity cancelled", () => CompositionApi.cancel(dealId, l.leg_id, r.reason));
  }
  async function again(l: SupplierLeg) {
    await act("Request sent", async () => {
      const out = await CompositionApi.requestAgain(dealId, l.leg_id);
      if (!out.sent) throw new Error("It still could not be sent. Check the trade mailbox.");
    });
  }
  return (
    <div className="space-y-2" data-testid="supplier-legs">
      <p className="text-xs font-semibold">Suppliers of this order{view.qc ? ` · ${view.qc}` : ""}</p>
      {view.legs.map((l) => {
        const can = legActions(l);
        const s = LEG_LABEL[l.status] ?? { label: l.status, variant: "secondary" as const };
        const stopped = l.status === "requested" && l.request_delivered === false;
        const boxes = plan?.suppliers?.find((c) => c.leg_id === l.leg_id);
        const more = (l.rest_mt ?? 0) > 0 && !l.rest_deal_id && (l.status === "requested" || l.status === "confirmed");
        return (
          <div key={l.leg_id} className="rounded-lg border border-border p-3 text-xs space-y-1.5" data-testid={`leg-${l.leg_id}`}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-medium">{l.company_name || l.supplier_id}</span>
              <Badge variant={stopped ? "destructive" : s.variant} className="text-[10px]">{stopped ? "request not sent" : s.label}</Badge>
              <span>{qty(l.quantity_mt)} at <span className="font-mono">{fmtUSD(l.price_usd_per_mt)}</span> {l.incoterm ?? "FOB"} {l.port_of_loading ?? ""}</span>
            </div>
            <p className="text-muted-foreground">
              Purchase order {l.po_id ? (l.po_ack === "acknowledged" ? "accepted" : "sent") : "not issued"}
              {" · "}ready {day(l.ready_date)} · inspection {l.qc_result === "PASS" ? "passed" : l.qc_result === "FAIL" ? "failed" : "open"}
              {l.loaded_mt != null && ` · loaded ${qty(l.loaded_mt)}`}
              {l.po_id && ` · paid ${l.paid_usd == null ? "unknown" : fmtUSD(l.paid_usd)}`}
            </p>
            {boxes && Object.keys(boxes.boxes).length > 0 && l.loaded_mt == null && (
              <p className="text-muted-foreground" data-testid="leg-containers">Cheapest containers: {boxesInWords(boxes)}, {fmtUSD(boxes.usd)} freight, {boxes.fill_pct} % full
                {(boxes.fill_suggestion_mt ?? 0) > 0 && ` · room for ${qty(boxes.fill_suggestion_mt)} more at no extra freight`}</p>)}
            {l.rest_deal_id && <p><Link className="text-primary underline" to={`/deals/${l.rest_deal_id}`}>A buyer for the rest is being looked for</Link></p>}
            {l.note && <p className="text-muted-foreground break-words">{l.note.replace(/^request not sent: /, "Reason: ")}</p>}
            {(can.answer || can.poAck || can.cancel || more) && (
              <div className="flex flex-wrap gap-1.5">
                {can.answer && <>
                  <Button size="sm" variant="outline" className={small} onClick={() => answer(l, true)}><Phone className="w-3 h-3" /> Said yes</Button>
                  <Button size="sm" variant="outline" className={small} onClick={() => answer(l, false)}>Said no</Button>
                  <Button size="sm" variant="outline" className={small} onClick={() => again(l)}>Send request again</Button>
                </>}
                {can.poAck && <Button size="sm" variant="outline" className={small} onClick={() => poAck(l)}>Accepted the PO</Button>}
                {more && <Button size="sm" variant="outline" className={small} onClick={() => sellRest(l)}>Sell the other {qty(l.rest_mt)}</Button>}
                {can.cancel && <Button size="sm" variant="ghost" className={small} onClick={() => cancel(l)}>Cancel quantity</Button>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** One buyer, several suppliers: offers, the best combination, then each supplier's share. */
export function CompositionPanel({ deal }: { deal: Deal }) {
  const dealId = deal.deal_id;
  const prospect = isProspect(deal);
  const legs = deal.supplier_legs ?? [];
  const show = prospect || legs.length > 0;
  const { data: view, isLoading, error, refetch } = useComposition(dealId, show);
  const { data: settings, refetch: refetchSettings } = useQuery({
    queryKey: ["composition-settings"], queryFn: CompositionApi.settings, enabled: show && prospect });
  const refresh = useRelayRefresh(dealId);
  if (!show) return null;

  const act: Act = async (ok, fn) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error("Not done", { description: errorMessage(e) });
    }
    refresh();
  };
  async function turn(on: boolean) {
    const r = await askReason({
      title: on ? "Allow several suppliers per deal" : "Go back to one supplier per deal",
      consequence: on
        ? `Applies to every prospect. PortLess then looks for the best mix of up to ${settings?.max_suppliers ?? 3} suppliers for one buyer, asks each side for a dated offer, and puts the result in your approvals inbox. Nothing is ordered without that approval.`
        : "Applies to every prospect. Orders already placed with several suppliers carry on.",
      confirm: on ? "Switch on" : "Switch off", tone: on ? "success" : "warning",
    });
    if (!r) return;
    await act(on ? "Switched on for every prospect" : "Switched off", () => CompositionApi.turn(on, r.reason));
    refetchSettings();
  }
  async function recalculate() {
    try {
      const out = await CompositionApi.run(dealId);
      if (out.approval_id) toast.success("Ready for your approval", { description: out.reason });
      else toast.info(out.reason ?? out.skipped ?? "Worked out again");
    } catch (e) {
      toast.error("Not worked out", { description: errorMessage(e) });
    }
    refresh();
  }
  async function addOffer() {
    const options = offerChoices(deal);
    if (!options.length) {
      toast.info("Add a buyer or a supplier to this prospect first");
      return;
    }
    const r = await askReason({
      title: "Add an offer heard by phone or chat",
      consequence: "Counts like an offer sent by e-mail and replaces the earlier one of the same company. The company check is not changed.",
      reasonLabel: PHONE, confirm: "Add offer",
      fields: [
        { name: "who", label: "Company", type: "select", required: true, options },
        { name: "price", label: "Price, USD per MT", type: "number", required: true, hint: "Buyer: delivered price (CIF). Supplier: price at the Indian port (FOB)." },
        { name: "qty", label: "Quantity, MT (supplier: the most it can deliver)", type: "number", required: true },
        { name: "min", label: "Supplier's smallest order, MT", type: "number" },
        { name: "port", label: "Port" },
        { name: "date", label: "Buyer: ship by. Supplier: ready by", type: "date" },
        { name: "until", label: "Offer valid until", type: "date" },
      ],
    });
    if (!r) return;
    const [side, ...id] = r.values.who.split(":");
    const end = (d?: string) => (d ? `${d}T23:59:59Z` : undefined);
    await act("Offer added", () => CompositionApi.recordOffer(dealId, {
      side, counterparty_id: id.join(":"), price_usd_per_mt: Number(r.values.price), quantity_mt: num(r.values.qty),
      min_quantity_mt: num(r.values.min), port: r.values.port || undefined, date_by: end(r.values.date),
      valid_until: end(r.values.until), note: r.reason }));
  }

  const on = view?.enabled ?? false;
  const result = view?.result;
  const waiting = view?.state?.proposed?.approval_id;
  return (
    <Card data-testid="composition-panel">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-sm flex items-center gap-2"><Boxes className="w-4 h-4 text-primary" /> Several suppliers for one buyer</CardTitle>
          {prospect && view && (
            <div className="flex flex-wrap gap-1.5">
              {on && <>
                <Button size="sm" variant="outline" className={small} onClick={addOffer} data-testid="add-offer"><Plus className="w-3 h-3" /> Add offer</Button>
                <Button size="sm" variant="outline" className={small} onClick={recalculate} data-testid="recompose"><RefreshCw className="w-3 h-3" /> Work out again</Button>
              </>}
              <Button size="sm" variant={on ? "ghost" : "default"} className={small} onClick={() => turn(!on)} data-testid="composition-switch">
                {on ? "Switch off" : "Switch on"}</Button>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
        {error != null && (
          <p className="text-xs text-[#ff5d6c]">Not loaded: {errorMessage(error)}{" "}
            <button type="button" className="underline" onClick={() => refetch()}>Try again</button></p>)}
        {view && prospect && !on && (
          <p className="text-xs text-muted-foreground">
            Off. A buyer who needs more than one supplier can deliver is lost today. Switched on, PortLess can fill one order from
            {" "}up to {settings?.max_suppliers ?? 3} suppliers.
          </p>)}
        {view && prospect && on && (
          <>
            {settings?.updated_by && <p className="text-[10px] text-muted-foreground">Switched on by {settings.updated_by}, {day(settings.updated_at)}</p>}
            {result && (
              <div className="rounded-lg border border-border bg-secondary/40 p-3 space-y-3" data-testid="composition-result">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <Badge variant={DECISION[result.decision].variant}>{DECISION[result.decision].label}</Badge>
                  <span className="text-muted-foreground">{result.decision_reason}</span>
                  {waiting && <Link to="/approvals" className="ml-auto text-primary underline">Open the approval</Link>}
                </div>
                {result.best && <CombinationView combination={result.best} />}
                <OtherCombinations single={result.best_single} best={result.best} alternatives={result.alternatives} />
                {!result.best && result.rejected.length > 0 && (
                  <ul className="list-disc ml-4 text-xs text-muted-foreground">{result.rejected.slice(0, 5).map((r, i) => <li key={i}>{r}</li>)}</ul>)}
                {result.best && result.what_would_change.length > 0 && (
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer">What would change this</summary>
                    <ul className="list-disc ml-4 mt-1">{result.what_would_change.map((w, i) => <li key={i}>{w}</li>)}</ul>
                  </details>)}
              </div>)}
            <div className="grid gap-3 md:grid-cols-2">
              <Offers side="buyer" view={view} act={act} dealId={dealId} />
              <Offers side="supplier" view={view} act={act} dealId={dealId} />
            </div>
          </>
        )}
        {view && view.legs.length > 0 && <Legs view={view} act={act} dealId={dealId} market={deal.market ?? ""} />}
      </CardContent>
    </Card>
  );
}
