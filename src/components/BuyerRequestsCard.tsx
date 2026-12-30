import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Inbox } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { TodayApi, useBuyerRequests, type BuyerRequest } from "@/api/today";
import { fmtUSD, timeAgo } from "@/lib/utils";
import { askReason } from "@/components/ReasonDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const small = "h-7 text-[11px] px-2";
const STATE: Record<BuyerRequest["status"], string> = {
  new: "mailbox not confirmed yet", confirmed: "being checked", check: "please look", starting: "starting", started: "prospect opened", refused: "refused",
};

function Row({ r }: { r: BuyerRequest }) {
  const qc = useQueryClient();
  const open = r.status !== "started" && r.status !== "refused";
  const again = () => { for (const k of ["buyer-requests", "deals", "daily-list"]) qc.invalidateQueries({ queryKey: [k] }); };
  async function start() {
    const v = await askReason({
      title: `Start a prospect for ${r.company}`, reasonLabel: false, confirm: "Start prospect", tone: "success",
      consequence: `${r.company} is taken as an interested buyer of ${r.quantity_mt} MT ${r.product} and suppliers are asked for a price.`
        + (r.status === "new" ? "\n\nThe mailbox is not confirmed: make sure the request is real." : "")
        + (r.reasons.length ? `\n\nOpen points: ${r.reasons.join("; ")}` : ""),
      fields: [{ name: "hs", label: "HS code of the product", required: true, initial: r.hs_code ?? undefined, placeholder: "100630" }],
    });
    if (!v) return;
    try {
      const d = await TodayApi.startRequest(r.request_id, v.values.hs);
      toast.success("Prospect started", { description: d.deal_id });
    } catch (e) { toast.error("Not started", { description: errorMessage(e) }); }
    again();
  }
  async function refuse() {
    const v = await askReason({ title: `Refuse the request of ${r.company}`, confirm: "Refuse", tone: "destructive",
      consequence: "The request is closed. The company gets no message from us." });
    if (!v) return;
    try { await TodayApi.refuseRequest(r.request_id, v.reason); toast.success("Refused"); }
    catch (e) { toast.error("Not refused", { description: errorMessage(e) }); }
    again();
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={`request-${r.request_id}`}>
      <span className="font-medium">{r.company}</span>
      <Badge variant={r.status === "check" ? "warning" : r.status === "started" ? "success" : "secondary"}>{STATE[r.status]}</Badge>
      <span className="text-muted-foreground break-words min-w-0">{r.quantity_mt} MT {r.product}{r.details && r.details !== r.product ? ` (${r.details})` : ""} → {r.port}, {r.country}
        {r.target_price ? ` · wants ${fmtUSD(r.target_price)} per MT` : ""}{r.when ? ` · ${r.when}` : ""} · {r.name}, {r.email}{r.phone ? `, ${r.phone}` : ""} · {timeAgo(r.created_at)}</span>
      {r.deal_id && <Link className="text-primary hover:underline" to={`/deals/${r.deal_id}`}>{r.deal_id}</Link>}
      {open && <span className="ml-auto flex gap-1">
        <Button size="sm" variant="outline" className={small} onClick={start}>Start prospect</Button>
        <Button size="sm" variant="ghost" className={small} onClick={refuse}>Refuse</Button></span>}
      {r.reasons.length > 0 && <p className={`basis-full ${open ? "text-[#f5a623]" : "text-muted-foreground"}`}>{r.reasons.join(" · ")}</p>}
      {r.status === "new" && !r.mail_sent && <p className="basis-full text-[#f5a623]">The link to confirm the mailbox could not be sent.</p>}
    </div>
  );
}

/** Requests from the public page where a company asks for an offer, and that page's address to share. */
export function BuyerRequestsCard() {
  const { data, error } = useBuyerRequests();
  if (error) return <p className="text-xs text-[#ff5d6c]">Requests from buyers could not be read: {errorMessage(error)}</p>;
  if (!data) return null;
  const copy = () => navigator.clipboard.writeText(data.page!).then(() => toast.success("Address copied")).catch(() => toast.error("Not copied"));
  return (
    <Card data-testid="buyer-requests">
      <CardContent className="p-3 space-y-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm font-medium"><Inbox className="w-4 h-4 text-[#28c2a0]" /> Requests from buyers ({data.requests.length})</span>
          {data.page
            ? <span className="ml-auto flex flex-wrap items-center gap-2"><a className="text-primary hover:underline break-all" href={data.page} target="_blank" rel="noopener noreferrer">{data.page}</a>
              <Button size="sm" variant="outline" className={small} onClick={copy}>Copy address</Button></span>
            : <span className="text-[#f5a623]">The page is closed or has no public address (PORTLESS_PUBLIC_BASE_URL).</span>}
        </div>
        {data.requests.length === 0
          ? <p className="text-muted-foreground">Put this address on your website or in a message. A company that asks there and passes every check becomes a prospect by itself; anything unclear waits here for you.</p>
          : data.requests.slice(0, 20).map((r) => <Row key={r.request_id} r={r} />)}
      </CardContent>
    </Card>
  );
}
