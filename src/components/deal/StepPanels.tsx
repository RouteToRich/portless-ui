import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FastForward, Mail, RotateCcw, Ship, Wallet, XCircle } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fmtUSD } from "@/lib/utils";
import { errorMessage } from "@/api/client";
import { useApprovals, useDealmakerDocuments, useNegotiationSessions, useUpdateDealStatus } from "@/api/hooks";
import { RelaysApi, useRelayRefresh } from "@/api/relays";
import type { ApprovalRecord, Deal } from "@/api/types";
import { askReason } from "@/components/ReasonDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const small = "h-8 text-xs gap-1.5";
const splitList = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

/** Statuses whose step can be taken again (backend: shared/orchestration/resume.py). */
export const RESUMABLE = ["NEGOTIATING", "NEGOTIATION_AGREED", "PI_SENT", "PI_ACCEPTED", "ESCROW_PENDING",
  "ESCROW_FUNDED", "PO_ISSUED", "QC_PASSED", "IN_TRANSIT", "CLEARED"];
/** From here an operator may close the deal by hand; later the money decides. */
export const CANCELLABLE = ["NEGOTIATION_AGREED", "PI_SENT", "PI_ACCEPTED", "ESCROW_PENDING"];
/** Statuses with a way back into work. */
export const REOPENABLE: Record<string, { target: string; label: string }> = {
  NEGOTIATION_FAILED: { target: "MATCHING", label: "Look for another match" },
};

/** The approved action failed or was cut off: it can be run again. */
export function canRetry(a: Pick<ApprovalRecord, "status" | "callback_state">): boolean {
  return ["APPROVED", "AUTO_APPROVED", "TIMED_OUT"].includes(a.status) && ["FAILED", "LOST"].includes(a.callback_state ?? "");
}

export function RetryActionButton({ approval, onDone }: { approval: ApprovalRecord; onDone?: () => void }) {
  const refresh = useRelayRefresh(approval.deal_id);
  if (!canRetry(approval)) return null;
  const lost = approval.callback_state === "LOST";
  async function retry() {
    const r = await askReason({
      title: "Run the approved action again",
      consequence: (lost
        ? "The server stopped before this action reported back, so part of it may have happened. Check the provider or the deal first.\n"
        : "The action failed; nothing was completed.\n") + (approval.callback_error ? `Reported: ${approval.callback_error}` : ""),
      reasonLabel: false, confirm: "Run again", tone: "warning",
    });
    if (!r) return;
    try {
      const out = await RelaysApi.retryApproval(approval.approval_id);
      if (out.callback_state === "FAILED") toast.error("It failed again", { description: out.callback_error ?? undefined });
      else toast.success("Action run again");
    } catch (e) {
      toast.error("Not run", { description: errorMessage(e) });
    }
    refresh();
    onDone?.();
  }
  return (
    <div className="rounded-lg border border-[#ff5d6c]/40 bg-[#ff5d6c]/5 p-2.5 text-xs space-y-1.5" data-testid="failed-action">
      <p className="text-[#ff5d6c]">{lost ? "Approved, but the action did not report back." : "Approved, but the action failed."}</p>
      {approval.callback_error && <p className="text-muted-foreground break-words">{approval.callback_error}</p>}
      <Button size="sm" variant="outline" className={small} onClick={retry}><RotateCcw className="w-3.5 h-3.5" /> Run again</Button>
    </div>
  );
}

/** Where the deal stands, with the way forward: take the step again, run a failed action again, close it. */
export function NextStepCard({ deal }: { deal: Deal }) {
  const dealId = deal.deal_id;
  const refresh = useRelayRefresh(dealId);
  const setStatus = useUpdateDealStatus();
  const { data: approvals } = useApprovals();
  const mine = (approvals ?? []).filter((a) => a.deal_id === dealId);
  const failed = mine.filter(canRetry);
  const waiting = mine.filter((a) => a.status === "PENDING");
  const status = String(deal.status);
  const reopen = REOPENABLE[status];
  if (!RESUMABLE.includes(status) && !reopen && failed.length === 0) return null;

  async function resume() {
    try {
      const out = await RelaysApi.resume(dealId);
      toast.success(`Deal ${out.detail}`);
    } catch (e) {
      toast.error("The step did not go through", { description: errorMessage(e) });
    }
    refresh();
  }
  async function move(target: string, title: string, consequence: string) {
    const r = await askReason({ title, consequence, minReason: 10, confirm: title, tone: target === "CANCELLED" ? "destructive" : "warning" });
    if (!r) return;
    try {
      await setStatus.mutateAsync({ dealId, targetStatus: target, reason: r.reason });
      toast.success(target === "CANCELLED" ? "Deal cancelled" : "Deal reopened");
    } catch (e) {
      toast.error("Not changed", { description: errorMessage(e) });
    }
    refresh();
  }
  return (
    <Card data-testid="next-step">
      <CardContent className="p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span>
            {waiting.length > 0
              ? <>Waits for your decision: <Link to="/approvals" className="text-primary hover:underline">
                  {[...new Set(waiting.map((a) => a.action.replace(/_/g, " ").toLowerCase()))].join(", ")}</Link></>
              : "No decision is waiting. If something held this deal up and is fixed now, take the step again; nothing is made twice."}
          </span>
          <div className="flex gap-2">
            {RESUMABLE.includes(status) && (
              <Button size="sm" className={small} onClick={resume} data-testid="resume-deal"><FastForward className="w-3.5 h-3.5" /> Continue deal</Button>
            )}
            {reopen && (
              <Button size="sm" variant="outline" className={small}
                onClick={() => move(reopen.target, reopen.label, "The deal goes back to matching: buyers and suppliers can be matched again.")}>{reopen.label}</Button>
            )}
            {CANCELLABLE.includes(status) && (
              <Button size="sm" variant="outline" className={small} data-testid="cancel-deal"
                onClick={() => move("CANCELLED", "Cancel deal", "Closes the deal for good. Refused while the buyer's money is in the escrow (refund it first).")}>
                <XCircle className="w-3.5 h-3.5" /> Cancel deal</Button>
            )}
          </div>
        </div>
        {failed.map((a) => (
          <div key={a.approval_id}>
            <p className="font-medium mb-1">{a.action.replace(/_/g, " ").toLowerCase()}</p>
            <RetryActionButton approval={a} />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** What the buyer said outside the connected mailbox. */
export function BuyerSaidPanel({ deal }: { deal: Deal }) {
  const dealId = deal.deal_id;
  const { data: contracts } = useDealmakerDocuments(dealId);
  const { data: sessions } = useNegotiationSessions(dealId);
  const piId = contracts?.pi?.pi_id;
  const negotiationId = sessions?.[0]?.negotiation_id;
  const refresh = useRelayRefresh(dealId);
  const status = String(deal.status);
  async function run(label: string, fn: () => Promise<unknown>) {
    try {
      await fn();
      toast.success(label);
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  async function acceptPi() {
    const r = await askReason({
      title: "Buyer accepted the proforma invoice",
      consequence: "Records the buyer's acceptance as it is. The deal moves to PI accepted, the escrow opens and the buyer gets the payment instructions.",
      reasonLabel: "How the buyer accepted (who, how, when)", minReason: 10, confirm: "Record acceptance", tone: "success",
      fields: [{ name: "by", label: "Accepted by (name at the buyer)", required: true }],
    });
    if (r && piId) await run("Acceptance recorded, the escrow opens now", () => RelaysApi.acceptPi(piId, r.values.by, r.reason));
  }
  async function pasteMail() {
    const r = await askReason({
      title: "Add an e-mail or message received elsewhere",
      consequence: "Read exactly like an e-mail that came into the trade mailbox: price, acceptance, packing and address are picked up.",
      reasonLabel: "The message, as received", minReason: 5, confirm: "Add message",
      fields: [
        { name: "party", label: "From", type: "select", required: true, options: [{ value: "buyer", label: "Buyer" }, { value: "supplier", label: "Supplier" }] },
        { name: "from", label: "Sender's e-mail address", required: true },
        { name: "subject", label: "Subject", required: true, initial: negotiationId ? `Re: [NEG:${negotiationId}]` : "" },
      ],
    });
    if (r) await run("Message added", () => RelaysApi.pasteEmail({ from_address: r.values.from, subject: r.values.subject,
      body_text: r.reason, party: r.values.party, negotiation_id: negotiationId ?? undefined }));
  }
  async function provider() {
    const r = await askReason({
      title: "Escrow provider the buyer chose", confirm: "Save choice",
      consequence: "Printed on the proforma invoice and used when the escrow opens. It cannot be changed after that.",
      reasonLabel: "How the buyer chose", minReason: 3,
      fields: [{ name: "provider", label: "Provider", type: "select", required: true, options: [
        { value: "tazapay", label: "Tazapay" }, { value: "escrow_com", label: "Escrow.com" }] }],
    });
    if (r) await run("Escrow provider saved", () => RelaysApi.escrowProvider(dealId, r.values.provider, r.reason));
  }
  async function permit() {
    const r = await askReason({
      title: "Buyer's import permit", confirm: "Record permit", reasonLabel: false,
      consequence: "The proforma invoice waits for the permits the buyer needs for this product and country. Use the name shown in the compliance finding.",
      fields: [
        { name: "name", label: "Permit", required: true, placeholder: "SFDA importer registration" },
        { name: "number", label: "Number", required: true },
        { name: "until", label: "Valid until", type: "date" },
      ],
    });
    if (r) await run("Permit recorded", () => RelaysApi.buyerPermit(dealId, { name: r.values.name, number: r.values.number, valid_until: r.values.until || undefined }));
  }
  const beforeEscrow = ["NEGOTIATING", "NEGOTIATION_AGREED", "PI_SENT", "PI_ACCEPTED"].includes(status);
  return (
    <Card data-testid="buyer-said">
      <CardHeader>
        <div className="flex items-center gap-2"><Mail className="w-4 h-4 text-[#4f8cff]" /><CardTitle>Buyer said (by phone, WhatsApp or another mailbox)</CardTitle></div>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {status === "PI_SENT" && piId && <Button size="sm" className={small} onClick={acceptPi} data-testid="accept-pi">Accepted the proforma invoice</Button>}
        <Button size="sm" variant="outline" className={small} onClick={pasteMail}>Add a message received</Button>
        {beforeEscrow && <Button size="sm" variant="outline" className={small} onClick={provider}>Escrow provider{deal.escrow_provider ? `: ${deal.escrow_provider}` : ""}</Button>}
        {["NEGOTIATING", "NEGOTIATION_AGREED"].includes(status) && <Button size="sm" variant="outline" className={small} onClick={permit}>Import permit</Button>}
      </CardContent>
    </Card>
  );
}

/** A booking made with a forwarder or on the carrier's website, while no carrier account is connected. */
export function ManualFreightButton({ dealId }: { dealId: string }) {
  const refresh = useRelayRefresh(dealId);
  async function book() {
    const r = await askReason({
      title: "Freight booked outside PortLess",
      consequence: "Moves the deal to in transit, sends the buyer the shipping details and opens the customs step. "
        + "Refused until the container, seal and survey are on record.",
      reasonLabel: "Where the booking confirmation is (link, forwarder's e-mail)", minReason: 5, confirm: "Record booking",
      fields: [
        { name: "carrier", label: "Carrier / forwarder", required: true, placeholder: "Maersk via ABC Logistics" },
        { name: "ref", label: "Booking number", required: true },
        { name: "vessel", label: "Vessel" }, { name: "voyage", label: "Voyage" },
        { name: "etd", label: "Sails on", type: "date" }, { name: "eta", label: "Arrives on", type: "date" },
        { name: "bl", label: "Bill of lading number" },
        { name: "containers", label: "Containers", hint: "Empty: the containers of the loading record" },
        { name: "cost", label: "Freight cost in USD", type: "number" },
      ],
    });
    if (!r) return;
    const v = r.values;
    try {
      await RelaysApi.manualFreight(dealId, { carrier: v.carrier, booking_reference: v.ref, vessel: v.vessel || undefined,
        voyage: v.voyage || undefined, etd: v.etd || undefined, eta: v.eta || undefined, bill_of_lading: v.bl || undefined,
        container_numbers: splitList(v.containers), cost_usd: v.cost ? Number(v.cost) : undefined, evidence: r.reason });
      toast.success("Freight booking recorded");
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  return <Button size="sm" variant="outline" className={small} onClick={book} data-testid="manual-freight"><Ship className="w-3.5 h-3.5" /> Record a freight booking made elsewhere</Button>;
}

/** Ship space reserved before the goods are loaded. */
export function ShipSpaceCard({ dealId, waiting }: { dealId: string; waiting: boolean }) {
  const refresh = useRelayRefresh(dealId);
  const { data: space } = useQuery({ queryKey: ["ship-space", dealId], queryFn: () => RelaysApi.shipSpace(dealId) });
  if (!space && !waiting) return null;
  async function run(label: string, fn: () => Promise<unknown>) {
    try {
      await fn();
      toast.success(label);
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  async function reserve() {
    const r = await askReason({
      title: "Space reserved outside PortLess",
      consequence: "Records the booking and sends the supplier its number. The goods are loaded only after they passed the inspection.",
      reasonLabel: "Where the booking confirmation is (link, forwarder's e-mail)", minReason: 5, confirm: "Record space",
      fields: [
        { name: "carrier", label: "Carrier / forwarder", required: true }, { name: "ref", label: "Booking number", required: true },
        { name: "vessel", label: "Vessel" }, { name: "voyage", label: "Voyage" },
        { name: "etd", label: "Sails on", type: "date", required: true }, { name: "eta", label: "Arrives on", type: "date" },
        { name: "cost", label: "Freight cost in USD", type: "number" },
      ],
    });
    if (!r) return;
    const v = r.values;
    await run("Ship space recorded", () => RelaysApi.reserveSpace(dealId, { carrier: v.carrier, booking_reference: v.ref, vessel: v.vessel || undefined,
      voyage: v.voyage || undefined, etd: v.etd || undefined, eta: v.eta || undefined, cost_usd: v.cost ? Number(v.cost) : undefined, evidence: r.reason }));
  }
  async function giveBack() {
    const r = await askReason({
      title: "Cancel the ship space",
      consequence: "Cancels the booking and tells the supplier. The carrier can charge a fee for it.",
      reasonLabel: "Why", minReason: 5, confirm: "Cancel the space", tone: "destructive",
      fields: [{ name: "fee", label: "Fee in USD, if known", type: "number" }],
    });
    if (r) await run("Ship space cancelled", () => RelaysApi.cancelSpace(dealId, { reason: r.reason, fee_usd: r.values.fee ? Number(r.values.fee) : undefined }));
  }
  async function fee() {
    const r = await askReason({
      title: "Fee for the cancelled ship space", consequence: "Counts in the costs of this deal.",
      reasonLabel: "Where the carrier's bill is", minReason: 5, confirm: "Record fee",
      fields: [{ name: "fee", label: "Fee in USD", type: "number", required: true }],
    });
    if (r) await run("Fee recorded", () => RelaysApi.spaceFee(dealId, { fee_usd: Number(r.values.fee), evidence: r.reason }));
  }
  return (
    <Card data-testid="ship-space">
      <CardContent className="p-3 space-y-2 text-xs">
        <p className="font-semibold flex items-center gap-2"><Ship className="w-3.5 h-3.5 text-[#28c2a0]" /> Ship space before loading</p>
        {!space && <p className="text-muted-foreground">No space is reserved yet. PortLess asks you for approval once the inspection date is fixed.</p>}
        {space && (
          <p className="break-words">
            {space.held ? "Reserved" : "Cancelled"}: {space.carrier}, booking {space.booking_reference ?? "—"}
            {space.vessel && `, ${space.vessel} ${space.voyage ?? ""}`}{space.etd && `, leaves ${space.etd}`}
          </p>)}
        {space && !space.held && space.given_back && <p className="text-muted-foreground break-words">Because {space.given_back}</p>}
        {space?.tell_carrier && <p className="text-[#f5a623]">Please cancel this booking at the carrier yourself.</p>}
        {space?.cancel_fee_usd != null && <p className="text-muted-foreground">Fee: {fmtUSD(space.cancel_fee_usd)}</p>}
        <div className="flex gap-2 flex-wrap">
          {waiting && !space?.held && <Button size="sm" variant="outline" className={small} onClick={reserve}>Record space reserved elsewhere</Button>}
          {space?.held && <Button size="sm" variant="outline" className={small} onClick={giveBack}>Cancel the space</Button>}
          {space && !space.held && <Button size="sm" variant="outline" className={small} onClick={fee}>Record the carrier's fee</Button>}
        </div>
      </CardContent>
    </Card>
  );
}

/** How an approved payout ended when the payment rail does not report it. */
export function RecordPayoutButton({ dealId, payoutId, amount }: { dealId: string; payoutId: string; amount: number }) {
  const refresh = useRelayRefresh(dealId);
  const qc = useQueryClient();
  async function record() {
    const r = await askReason({
      title: `Supplier payment of ${fmtUSD(amount)}`,
      consequence: "Only from the bank's or provider's own record. Paid: booked as money out, and the deal closes once the "
        + "supplier is paid in full. Not paid: the approved payout can be sent again.",
      reasonLabel: "Where you saw it (bank statement, provider dashboard)", minReason: 10, confirm: "Record", tone: "warning",
      fields: [
        { name: "outcome", label: "What happened", type: "select", required: true, options: [
          { value: "COMPLETED", label: "Paid to the supplier" }, { value: "FAILED", label: "Not paid" }] },
        { name: "ref", label: "Bank reference (UTR / SWIFT)", required: true },
      ],
    });
    if (!r) return;
    try {
      await RelaysApi.recordPayout(payoutId, { outcome: r.values.outcome, reference: r.values.ref, reason: r.reason });
      toast.success("Payment recorded");
      qc.invalidateQueries({ queryKey: ["escrow-ledger"] });
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  return <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={record} data-testid="record-payout"><Wallet className="w-3 h-3" /> Record payment</Button>;
}
