import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FileSignature } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { TodayApi, useAgreements, type Agreement, type AgreementInput } from "@/api/today";
import { fmtUSD } from "@/lib/utils";
import { askReason } from "@/components/ReasonDialog";
import { downloadBlob } from "@/components/deal/JournalCard";
import { rhythm } from "@/components/deal/StandingOrders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const small = "h-7 text-[11px] px-2";
const today = () => new Date().toISOString().slice(0, 10);

/** The dialog's answers as the request; a text when they do not fit together. */
export function agreementBody(v: Record<string, string>): AgreementInput | string {
  const [every, interval] = v.every.split("-");
  const base: AgreementInput = { quantity_mt: Number(v.qty), every: every as "week" | "month", interval: Number(interval), start: v.start, end: v.end,
    rule: v.rule === "fixed" ? "fixed" : "indexed", base_price_usd: Number(v.price) };
  if (v.end <= v.start) return "The last date must be after the first order.";
  if (v.rule === "fixed") return base;
  if (!v.low || !v.high) return "A price that follows an index needs a lowest and a highest price.";
  if (Number(v.low) > Number(v.price) || Number(v.high) < Number(v.price)) return "Today's price must lie between the lowest and the highest price.";
  if (v.rule === "named" && !(v.index && v.value)) return "Give the name of the index and its value today.";
  return { ...base, index: v.rule as "mandi" | "named", share_pct: Number(v.share || 100), floor_usd: Number(v.low), ceiling_usd: Number(v.high),
    ...(v.rule === "named" ? { index_name: v.index, index_value: Number(v.value) } : {}) };
}

/** Prepare a yearly agreement from a completed deal. */
export function AgreementButton({ dealId, quantityMt }: { dealId: string; quantityMt?: number | null }) {
  const qc = useQueryClient();
  async function go() {
    const r = await askReason({
      title: "Yearly agreement", reasonLabel: false, confirm: "Prepare the agreement", tone: "success",
      consequence: "One agreement with regular deliveries and a rule for the price. Nothing is sent yet: you read the document first. After the buyer accepts, "
        + "each delivery is opened by itself; it binds only when the buyer accepts its invoice, and never goes out below your lowest margin.",
      fields: [
        { name: "qty", label: "Quantity of each delivery, MT", type: "number", required: true, initial: quantityMt ? String(quantityMt) : undefined },
        { name: "every", label: "How often", type: "select", required: true, initial: "month-1", options: [
          { value: "week-2", label: "every 2 weeks" }, { value: "month-1", label: "every month" }, { value: "month-2", label: "every 2 months" }, { value: "month-3", label: "every 3 months" }] },
        { name: "start", label: "First order on", type: "date", required: true },
        { name: "end", label: "Until", type: "date", required: true },
        { name: "price", label: "Price per MT, USD", type: "number", required: true },
        { name: "rule", label: "Price rule", type: "select", required: true, initial: "fixed", options: [
          { value: "fixed", label: "the same price every time" }, { value: "mandi", label: "follows the Indian wholesale price" }, { value: "named", label: "follows an index I enter" }] },
        { name: "share", label: "Share of each change, %", type: "number", initial: "100", hint: "This and the next fields only when the price follows an index." },
        { name: "low", label: "Never below, USD per MT", type: "number" }, { name: "high", label: "Never above, USD per MT", type: "number" },
        { name: "index", label: "Name of my index" }, { name: "value", label: "Its value today", type: "number" },
      ],
    });
    if (!r) return;
    const body = agreementBody(r.values);
    if (typeof body === "string") { toast.error("Not prepared", { description: body }); return; }
    try {
      const c = await TodayApi.createAgreement(dealId, body);
      toast.success(`Agreement ${c.contract_id} prepared`, { description: "Read it, then send it to the buyer." });
      qc.invalidateQueries({ queryKey: ["agreements"] });
    } catch (e) { toast.error("Not prepared", { description: errorMessage(e) }); }
  }
  return <Button size="sm" variant="outline" className="h-8 text-xs" onClick={go} data-testid="yearly-agreement">Yearly agreement</Button>;
}

function Row({ c }: { c: Agreement }) {
  const qc = useQueryClient();
  const open = c.status !== "ended" && c.status !== "withdrawn";
  async function run(what: () => Promise<Agreement>, done: string) {
    try {
      const now = await what();
      if (now.delivered === false) toast.error("The e-mail did not go out", { description: "The agreement is on the buyer's page. Send the page link yourself." });
      else toast.success(done);
    } catch (e) { toast.error("Not done", { description: errorMessage(e) }); }
    for (const k of ["agreements", "standing-orders", "daily-list"]) qc.invalidateQueries({ queryKey: [k] });
  }
  async function send() {
    if (await askReason({ title: `Send agreement ${c.contract_id}`, reasonLabel: false, confirm: "Send to the buyer", tone: "success",
      consequence: `${c.buyer} (${c.buyer_email}) gets the agreement by e-mail and can accept it on its private page for 21 days. Please read the document first.` }))
      await run(() => TodayApi.stepAgreement(c.contract_id, "send"), "Sent");
  }
  async function end() {
    const live = c.status === "accepted";
    if (await askReason({ title: live ? "End the agreement" : "Withdraw the agreement", reasonLabel: false, confirm: live ? "End it" : "Withdraw it", tone: "destructive",
      consequence: live ? "No more deliveries are opened; orders already opened go on. Please tell the buyer in writing: the agreement asks for it."
        : "The buyer can no longer accept it." }))
      await run(() => TodayApi.stepAgreement(c.contract_id, "end"), live ? "Ended" : "Withdrawn");
  }
  async function value() {
    const r = await askReason({ title: `New value of ${c.index_name}`, reasonLabel: false, confirm: "Save", tone: "success",
      consequence: "The price of the next delivery follows this value. A value older than 45 days is not used.",
      fields: [{ name: "value", label: "Value", type: "number", required: true }, { name: "on", label: "Of", type: "date", required: true, initial: today() }] });
    if (r) await run(() => TodayApi.indexValue(c.contract_id, Number(r.values.value), r.values.on), "Saved");
  }
  async function read() {
    try { downloadBlob(await TodayApi.agreementDocument(c.contract_id), `${c.contract_id}.html`); }
    catch (e) { toast.error("Not opened", { description: errorMessage(e) }); }
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={`agreement-${c.contract_id}`}>
      <span className="font-medium">{c.buyer}</span>
      <Badge variant={c.status === "accepted" ? "success" : c.status === "sent" ? "warning" : "secondary"}>{c.status === "sent" ? "waiting for the buyer" : c.status}</Badge>
      <span className="text-muted-foreground">{c.quantity_mt} MT {rhythm(c)} · {c.start} to {c.end} · {fmtUSD(c.base_price_usd)} per MT
        {c.rule === "fixed" ? ", fixed" : ` at the start, ${c.share_pct}% of ${c.index_label}, ${fmtUSD(c.floor_usd ?? 0)} to ${fmtUSD(c.ceiling_usd ?? 0)}`}
        {c.rule === "indexed" && c.price_now_usd ? ` · today ${fmtUSD(c.price_now_usd)}` : ""}</span>
      <Link className="text-primary hover:underline" to={`/deals/${c.deal_id}`}>{c.contract_id}</Link>
      <span className="ml-auto flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" className={small} onClick={read}>Read</Button>
        {c.status === "draft" && !c.misses_facts && <Button size="sm" variant="outline" className={small} onClick={send}>Send</Button>}
        {open && c.index === "named" && <Button size="sm" variant="ghost" className={small} onClick={value}>New value</Button>}
        {open && <Button size="sm" variant="ghost" className={small} onClick={end}>{c.status === "accepted" ? "End" : "Withdraw"}</Button>}
      </span>
      {c.status === "draft" && c.misses_facts && <p className="basis-full text-[#f5a623]">Facts are missing (see the notes at the top of the document). Set them on the server, withdraw this one and prepare a new one.</p>}
      {open && c.price_now_usd == null && <p className="basis-full text-[#f5a623]">No price today: {c.price_basis}.</p>}
      {c.problem && <p className="basis-full text-[#f5a623]">{c.problem}</p>}
    </div>
  );
}

/** Yearly agreements: of one deal with ``dealId``, else every open one. */
export function AgreementsCard({ dealId }: { dealId?: string }) {
  const { data, error } = useAgreements(dealId);
  const rows = (data ?? []).filter((c) => c.status !== "withdrawn" && (dealId || c.status !== "ended"));
  if (error) return <p className="text-xs text-[#ff5d6c]">Yearly agreements could not be read: {errorMessage(error)}</p>;
  if (rows.length === 0) return null;
  return (
    <Card data-testid="agreements">
      <CardContent className="p-3 space-y-2 text-xs">
        <div className="flex items-center gap-1.5 text-sm font-medium"><FileSignature className="w-4 h-4 text-[#28c2a0]" /> Yearly agreements ({rows.length})</div>
        {rows.map((c) => <Row key={c.contract_id} c={c} />)}
      </CardContent>
    </Card>
  );
}
