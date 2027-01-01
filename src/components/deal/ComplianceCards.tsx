import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Anchor, FileCheck2, FileWarning, Landmark, ListChecks, ShieldAlert, Umbrella } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { cn, fmtUSD } from "@/lib/utils";
import { errorMessage } from "@/api/client";
import {
  RelaysApi, useBillOfLading, useCargoInsurance, useDgftStatus, useExportCertificates, useIndiaLists, useRealisation, useRealisationOpen, useRelayRefresh,
} from "@/api/relays";
import { askReason } from "@/components/ReasonDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const STATUS_TONE: Record<string, "success" | "destructive" | "warning" | "outline"> = {
  realised: "success", overdue: "destructive", due_soon: "warning", open: "outline",
};

/** DGFT denied-entity list: how old the loaded copy is, and a CSV upload (compliance officer). */
export function DgftListCard() {
  const { data } = useDgftStatus();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  async function upload(file: File) {
    try {
      const out = await RelaysApi.dgftLoad(await file.text()) as { count: number };
      toast.success(`DGFT denied list loaded: ${out.count} entries`);
      qc.invalidateQueries({ queryKey: ["dgft-status"] });
    } catch (e) {
      toast.error("List not loaded", { description: errorMessage(e) });
    }
  }
  async function lookup() {
    const r = await askReason({
      title: "Record one company's DGFT status",
      consequence: "Open dgft.gov.in, choose View Any IEC, type the exporter code and read its denied status. The answer counts for "
        + "30 days; a denied company is blocked in every deal.",
      reasonLabel: false, confirm: "Record",
      fields: [
        { name: "iec", label: "Exporter code (IEC)", required: true, upper: true },
        { name: "denied", label: "DGFT says", type: "select", initial: "no",
          options: [{ value: "no", label: "not on the denied list" }, { value: "yes", label: "denied" }] },
        { name: "note", label: "Note, for example the order number" },
      ],
    });
    if (!r) return;
    try {
      await RelaysApi.dgftLookup(r.values.iec, r.values.denied === "yes", r.values.note);
      toast.success("Recorded");
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  return (
    <Card className={cn(data && (!data.loaded || data.stale) && "border-[#f5a623]/40")} data-testid="dgft-list">
      <CardContent className="p-3 flex items-center justify-between gap-2 flex-wrap text-xs">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-medium">DGFT denied-entity list</span>
          {data && (data.loaded
            ? <span className={cn(data.stale ? "text-[#f5a623]" : "text-muted-foreground")}>
                {data.count} entries · loaded {data.age_days} days ago by {data.loaded_by}{data.stale ? " — stale, load the current one" : ""}</span>
            : <span className="text-muted-foreground">DGFT publishes no file; look up each supplier's code</span>)}
        </div>
        <input ref={input} type="file" accept=".csv,text/csv" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={lookup}>Record a look-up</Button>
          <Button size="sm" variant="ghost" className="h-auto min-h-7 max-w-full whitespace-normal text-left text-[11px]" onClick={() => input.current?.click()}>
            Upload CSV (name, iec, address, order_ref, notified_on)
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** India's own warning lists (Home Ministry), read by the program every day. */
export function IndiaListsCard() {
  const { data } = useIndiaLists();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  async function read() {
    setBusy(true);
    try {
      qc.setQueryData(["india-lists"], await RelaysApi.readIndiaLists());
    } catch (e) {
      toast.error("Not read", { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className={cn(!data.current && "border-[#f5a623]/40")} data-testid="india-lists">
      <CardContent className="p-3 flex items-center justify-between gap-2 flex-wrap text-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-medium">India's warning lists (Home Ministry)</span>
          </div>
          {data.lists.map((l) => (
            <p key={l.key} className={cn("text-muted-foreground", (l.problem || !l.count) && "text-[#f5a623]")}>
              {l.count} {l.label}{l.read_at ? ` · read ${l.read_at.slice(0, 10)}` : " · not read yet"}{l.problem ? ` · last try failed: ${l.problem}` : ""}
            </p>
          ))}
        </div>
        <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={busy} onClick={read}>{busy ? "Reading…" : "Read now"}</Button>
      </CardContent>
    </Card>
  );
}

const FORMS = { original: "Originals by courier", telex_release: "Telex release by the carrier", sea_waybill: "Sea waybill, no original" };

/** Who holds the bill of lading: handed to the buyer only when its whole payment is in escrow (deal page). */
export function BillOfLadingCard({ dealId }: { dealId: string }) {
  const { data } = useBillOfLading(dealId);
  const refresh = useRelayRefresh(dealId);
  if (!data?.booked) return null;
  async function run(work: () => Promise<unknown>, done: string) {
    try {
      await work();
      toast.success(done);
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  async function handOver() {
    const r = await askReason({
      title: "Bill of lading handed to the buyer",
      consequence: "Whoever has the bill of lading can collect the goods. The buyer is told by e-mail and on its page.",
      reasonLabel: false, confirm: "Record", tone: "warning",
      fields: [
        { name: "form", label: "How", type: "select", initial: "original",
          options: Object.entries(FORMS).map(([value, label]) => ({ value, label })) },
        { name: "date", label: "Sent or released on", type: "date", required: true },
        { name: "courier", label: "Courier (for originals)" },
        { name: "tracking", label: "Tracking number (for originals)" },
      ],
    });
    if (r) await run(() => RelaysApi.handOverBill(dealId, { form: r.values.form || "original", sent_on: r.values.date,
      courier: r.values.courier || undefined, tracking: r.values.tracking || undefined }), "Hand-over recorded");
  }
  async function arrived() {
    const r = await askReason({
      title: "Originals arrived at the buyer", consequence: "Closes the courier's delivery on the deal.", reasonLabel: false,
      confirm: "Record", fields: [{ name: "date", label: "Received on", type: "date", required: true }],
    });
    if (r) await run(() => RelaysApi.billReceived(dealId, r.values.date), "Recorded");
  }
  const h = data.handover;
  return (
    <Card data-testid="bill-of-lading">
      <CardHeader>
        <div className="flex items-center gap-2"><Anchor className="w-4 h-4 text-[#4f8cff]" /><CardTitle>Bill of lading</CardTitle></div>
      </CardHeader>
      <CardContent className="space-y-1.5 text-xs">
        <p>{data.number ? `Number ${data.number}` : "Not issued by the carrier yet"}{data.eta ? ` · arrival ${data.eta.slice(0, 10)}` : ""}</p>
        {h ? (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[#2ec28a]">{FORMS[h.form]} · {h.sent_on}{h.courier ? ` · ${h.courier} ${h.tracking}` : ""}
              {h.received_on ? ` · with the buyer since ${h.received_on}` : ""}</span>
            {h.form === "original" && !h.received_on && (
              <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={arrived}>Buyer has them</Button>)}
          </div>
        ) : data.wait_for.length ? (
          <p className="text-[#f5a623]">Keep it for now: {data.wait_for.join("; ")}.</p>
        ) : (
          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={handOver}>Record the hand-over</Button>
        )}
      </CardContent>
    </Card>
  );
}

/** Is this shipment insured, for how much, and what a person still has to do (deal page). */
export function CargoInsuranceCard({ dealId }: { dealId: string }) {
  const { data } = useCargoInsurance(dealId);
  const refresh = useRelayRefresh(dealId);
  const [busy, setBusy] = useState(false);
  if (!data?.arrangement?.needed) return null;
  const { declaration: paper, cover, arrangement } = data;
  const price = cover?.premium_usd;
  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toast.error("Not done", { description: errorMessage(e) });
    } finally {
      setBusy(false);
      refresh();
    }
  }
  const arrange = (max?: number) => run(async () => {
    const out = await RelaysApi.arrangeInsurance(dealId, max);
    if (out.status === "insured") toast.success("Insured");
    else if (out.status === "declared") toast.success("Sent to the insurer");
    else toast.warning("Not insured yet", { description: out.problem ?? undefined });
  });
  async function accept() {
    const r = await askReason({
      title: `Buy the cover for ${fmtUSD(price)}`,
      consequence: `${cover?.problem ? `${cover.problem}. ` : ""}The insurer is paid and the goods are insured for ${fmtUSD(arrangement.sum_insured_usd)}.`,
      reasonLabel: false, confirm: "Buy", tone: "warning",
    });
    if (r) await arrange(price);
  }
  async function record() {
    const r = await askReason({
      title: "Record the insurance certificate", consequence: "The original bill of lading may go to the buyer once the other conditions are met.",
      reasonLabel: false, confirm: "Record",
      fields: [
        { name: "number", label: "Certificate number", required: true },
        { name: "insurer", label: "Insurer" },
        { name: "premium", label: "What it cost (USD)", type: "number" },
      ],
    });
    if (r) await run(async () => {
      await RelaysApi.declareInsurance(dealId, { certificate_no: r.values.number, insurer: r.values.insurer || undefined,
        sum_insured_usd: arrangement.sum_insured_usd ?? undefined, premium_usd: r.values.premium ? Number(r.values.premium) : undefined });
      toast.success("Certificate recorded");
    });
  }
  const download = () => run(async () => {
    const url = URL.createObjectURL(await RelaysApi.insuranceCertificate(dealId));
    Object.assign(document.createElement("a"), { href: url, download: `insurance-${dealId}.pdf` }).click();
    URL.revokeObjectURL(url);
  });
  const small = { size: "sm" as const, variant: "outline" as const, className: "h-7 text-[11px]", disabled: busy };
  return (
    <Card data-testid="cargo-insurance" className={cn(!paper && "border-[#f5a623]/40")}>
      <CardHeader>
        <div className="flex items-center gap-2"><Umbrella className="w-4 h-4 text-[#4f8cff]" /><CardTitle>Cargo insurance</CardTitle></div>
      </CardHeader>
      <CardContent className="space-y-1.5 text-xs">
        {paper ? (
          <p className="text-[#2ec28a]">Insured{paper.sum_insured_usd ? ` for ${fmtUSD(paper.sum_insured_usd)}` : ""} · certificate {paper.certificate_no}
            {paper.insurer ? ` · ${paper.insurer}` : ""}{paper.premium_usd != null ? ` · cost ${fmtUSD(paper.premium_usd)}` : ""}</p>
        ) : (
          <p className="text-[#f5a623]">No certificate yet for goods worth {fmtUSD(arrangement.sum_insured_usd)} insured. {arrangement.todo
            ?? (arrangement.not_ready ? `To let this happen by itself: ${arrangement.not_ready}.` : "")}</p>
        )}
        <div className="flex gap-1 flex-wrap">
          {!paper && cover?.can_accept && price != null && <Button {...small} onClick={accept}>Buy for {fmtUSD(price)}</Button>}
          {!paper && !arrangement.not_ready && (
            <Button {...small} onClick={() => arrange()}>
              {cover?.booking_id ? "Ask the insurer again" : arrangement.channel === "redkik" ? "Ask for a price now" : cover?.status === "declared" ? "Send again" : "Send to the insurer"}
            </Button>)}
          {!paper && <Button {...small} onClick={record}>Record a certificate</Button>}
          {paper && cover?.booking_id && <Button {...small} onClick={download}>Download the certificate</Button>}
        </div>
      </CardContent>
    </Card>
  );
}

/** Certificates the shipment needs before it sails, and recording one (deal page). */
export function ExportCertificatesCard({ dealId }: { dealId: string }) {
  const { data } = useExportCertificates(dealId);
  const refresh = useRelayRefresh(dealId);
  if (!data) return null;
  async function record(kind: string, label: string) {
    const r = await askReason({
      title: `Record: ${label}`,
      consequence: "The certificate's number goes on the deal and the shipment check stops asking for it.",
      reasonLabel: false, confirm: "Record",
      fields: [
        { name: "number", label: "Certificate number", required: true },
        { name: "date", label: "Issued on", type: "date" },
        { name: "until", label: "Valid until", type: "date" },
        { name: "issuer", label: "Issued by" },
        { name: "evidence", label: "Where the copy is (link / e-mail)" },
      ],
    });
    if (!r) return;
    try {
      await RelaysApi.recordCertificate(dealId, { kind, number: r.values.number, issued_on: r.values.date || undefined,
        valid_until: r.values.until || undefined, issuer: r.values.issuer || undefined, evidence: r.values.evidence || undefined });
      toast.success(`${label} recorded`);
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  async function notNeeded(kind: string, label: string) {
    const r = await askReason({
      title: `Not needed: ${label}`,
      consequence: "The shipment goes without this paper and the check stops asking for it. Your name and the reason stay on the deal.",
      reasonLabel: "Why this shipment does not need it", minReason: 10, confirm: "Put aside", tone: "warning",
    });
    if (!r) return;
    try {
      await RelaysApi.recordCertificate(dealId, { kind, not_needed: r.reason });
      toast.success(`${label}: not needed`);
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  return (
    <Card data-testid="export-certificates">
      <CardHeader>
        <div className="flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-[#28c2a0]" />
          <CardTitle>Export certificates</CardTitle>
          {data.missing.length > 0 && <Badge variant="warning" className="text-[10px]">{data.missing.length} missing</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-1.5 text-xs">
        {data.required.map((c) => (
          <div key={c.kind} className="flex items-center justify-between gap-2">
            <span>{c.label}{!c.certificate && data.after_booking?.includes(c.kind) ? " (after the booking, before the ship leaves)" : ""}</span>
            {c.certificate?.not_needed ? (
              <span className="text-muted-foreground text-right">not needed: {c.certificate.not_needed}</span>
            ) : c.certificate ? (
              <span className="text-[#2ec28a] tabular-nums">{c.certificate.number}{c.certificate.issued_on ? ` · ${c.certificate.issued_on}` : ""}
                {c.certificate.valid_until ? ` · until ${c.certificate.valid_until}` : ""}</span>
            ) : (
              <span className="flex gap-1 shrink-0">
                <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => notNeeded(c.kind, c.label)}>Not needed</Button>
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => record(c.kind, c.label)}>Record</Button>
              </span>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** Shipping Bills, realisation deadline and the manual CHA filing (deal page). */
export function CustomsRealisationCard({ dealId }: { dealId: string }) {
  const { data } = useRealisation(dealId);
  const refresh = useRelayRefresh(dealId);
  async function manual() {
    const r = await askReason({
      title: "Customs broker filed the Shipping Bill",
      consequence: "Records the CHA's filing while ICEGATE is not connected: customs counts as filed and the "
        + "realisation clock for the export proceeds starts from the Shipping Bill date.",
      reasonLabel: false, confirm: "Record filing",
      fields: [
        { name: "sb", label: "Shipping Bill number", required: true },
        { name: "date", label: "Shipping Bill date", type: "date", required: true },
        { name: "leo", label: "Let Export Order date", type: "date" },
        { name: "port", label: "Port (e.g. INNSA1)" },
        { name: "evidence", label: "Where the copy is (link / e-mail)" },
      ],
    });
    if (!r) return;
    try {
      await RelaysApi.manualCustoms(dealId, { shipping_bill_number: r.values.sb, shipping_bill_date: r.values.date,
        let_export_order_date: r.values.leo || undefined, port: r.values.port || undefined, evidence: r.values.evidence || undefined });
      toast.success("Shipping Bill recorded");
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  const rows = data?.shipping_bills ?? [];
  return (
    <Card data-testid="customs-realisation">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#28c2a0]" />
            <CardTitle>Shipping Bill & export proceeds</CardTitle>
          </div>
          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={manual}>Record CHA filing</Button>
        </div>
      </CardHeader>
      <CardContent className="text-xs space-y-1">
        {rows.length === 0 ? <p className="text-muted-foreground">No Shipping Bill yet.</p> : rows.map((r) => (
          <div key={r.shipping_bill_number ?? "sb"} className="flex flex-wrap items-center gap-2">
            <span className="font-medium">SB {r.shipping_bill_number}</span>
            <span className="text-muted-foreground">{r.shipping_bill_date}</span>
            <span className="tabular-nums">realised {fmtUSD(r.realised)} of {fmtUSD(r.invoice_value)}</span>
            {r.outstanding > 0 && <span className="tabular-nums">· {fmtUSD(r.outstanding)} outstanding by {r.deadline}</span>}
            <Badge variant={STATUS_TONE[r.status] ?? "outline"} className="text-[10px]">{r.status.replace("_", " ")}</Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** A money approver accepts a deal's exposure above a limit (the withheld PI then goes out). */
export function AcceptExposureButton({ dealId }: { dealId: string }) {
  const refresh = useRelayRefresh(dealId);
  async function go() {
    const r = await askReason({
      title: "Accept the exposure",
      consequence: "This deal exceeds an exposure limit (per deal, buyer, supplier, day or escrow total). Accepting "
        + "lets the Proforma Invoice go out on the next try. Recorded in the audit log with your name.",
      reasonLabel: "Why the risk is acceptable", minReason: 10, confirm: "Accept exposure", tone: "warning",
    });
    if (!r) return;
    try {
      await RelaysApi.acceptExposure(dealId, r.reason);
      toast.success("Exposure accepted");
      refresh();
    } catch (e) {
      toast.error("Not accepted", { description: errorMessage(e) });
    }
  }
  return <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={go}><FileWarning className="w-3.5 h-3.5" /> Accept exposure</Button>;
}

/** Export proceeds overdue or due soon across all deals (Money & Margin). */
export function RealisationOpenCard() {
  const { data } = useRealisationOpen();
  const rows = (data ?? []).filter((r) => r.status !== "open").slice(0, 12);
  if (rows.length === 0) return null;
  return (
    <Card className="border-[#f5a623]/40" data-testid="realisation-open">
      <CardContent className="p-3 space-y-1 text-xs">
        <div className="flex items-center gap-1.5 text-sm font-medium"><ListChecks className="w-4 h-4" /> Export proceeds to realise</div>
        {rows.map((r) => (
          <div key={`${r.deal_id}-${r.shipping_bill_number}`} className="flex flex-wrap gap-2 items-center">
            <Link className="text-primary hover:underline" to={`/deals/${r.deal_id}`}>{r.deal_id}</Link>
            <span>SB {r.shipping_bill_number}</span>
            <span className="tabular-nums">{fmtUSD(r.outstanding)} by {r.deadline}</span>
            <Badge variant={STATUS_TONE[r.status] ?? "outline"} className="text-[10px]">{r.status.replace("_", " ")}</Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** Staff know both buyer and supplier: straight to the negotiation (Prospects). */
export function PrearrangedTradeButton() {
  const navigate = useNavigate();
  async function go() {
    const r = await askReason({
      title: "New pre-arranged trade",
      consequence: "Buyer and supplier are both known: no outreach or matching. Screening and trade compliance run, "
        + "then the negotiation opens from these two prices.",
      reasonLabel: false, confirm: "Start trade", tone: "success",
      fields: [
        { name: "hs", label: "HS code", required: true, placeholder: "10063020" },
        { name: "market", label: "Buyer's country (2 letters)", required: true, upper: true, placeholder: "AE" },
        { name: "qty", label: "Quantity MT", type: "number", required: true },
        { name: "buyer", label: "Buyer company", required: true },
        { name: "buyer_email", label: "Buyer e-mail" },
        { name: "buyer_price", label: "Buyer price USD/MT (CIF)", type: "number", required: true },
        { name: "supplier", label: "Supplier company", required: true },
        { name: "supplier_email", label: "Supplier e-mail" },
        { name: "supplier_price", label: "Supplier price USD/MT (FOB)", type: "number", required: true },
        { name: "written", label: "Supplier quote in writing?", type: "select", required: true,
          options: [{ value: "no", label: "No (phone)" }, { value: "yes", label: "Yes" }] },
      ],
    });
    if (!r) return;
    const v = r.values;
    try {
      const out = await RelaysApi.prearranged({
        hs_code: v.hs, market: v.market, quantity_mt: Number(v.qty),
        buyer: { legal_name: v.buyer, email: v.buyer_email || undefined, country: v.market },
        supplier: { legal_name: v.supplier, email: v.supplier_email || undefined, country: "IN" },
        buyer_price_usd: Number(v.buyer_price), supplier_price_usd: Number(v.supplier_price),
        supplier_quote_written: v.written === "yes",
      });
      toast.success(`Trade ${out.deal_id} started`);
      navigate(`/deals/${out.deal_id}`);
    } catch (e) {
      toast.error("Not started", { description: errorMessage(e) });
    }
  }
  return <Button size="sm" className="h-8 text-xs" onClick={go} data-testid="prearranged-trade">New pre-arranged trade</Button>;
}
