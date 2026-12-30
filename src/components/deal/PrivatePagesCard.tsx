import { toast } from "sonner";
import { Link2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { PortalApi, type PartyFile, type PartyPage } from "@/api/portal";
import { fmtDateTime, fmtUSD } from "@/lib/utils";
import { askReason } from "@/components/ReasonDialog";
import { downloadBlob } from "@/components/deal/JournalCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const LANG: Record<string, string> = { ar: "Arabic", hi: "Hindi", ta: "Tamil" };
const STATE = { fits: ["matches the order", "text-[#2ec28a]"], differs: ["does not match the order", "text-[#ff5d6c]"],
  look: ["please read it", "text-[#f5a623]"], photo: ["", ""] } as const;

function who(p: PartyPage) {
  const what = p.role === "buyer" ? "Buyer" : p.role === "customs" ? "Customs agent" : p.role.startsWith("freight-") ? "Forwarder" : "Supplier";
  return (p.current ? what : `Earlier ${what.toLowerCase()}`) + (p.name ? ` ${p.name}` : "");
}
const small = "h-7 text-[11px]";

/** One private page per party: the buyer accepts and pays there, the supplier confirms and sends photos. */
export function PrivatePagesCard({ dealId }: { dealId: string }) {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["deal", dealId, "private-pages"], queryFn: () => PortalApi.pages(dealId) });
  if (!data) return error ? <p className="text-xs text-[#ff5d6c]" data-testid="private-pages-error">Private pages could not be read: {errorMessage(error)}</p> : null;

  const copy = (link: string) => navigator.clipboard.writeText(link)
    .then(() => toast.success("Link copied", { description: "Send it only to that company: whoever has it can answer for them." }))
    .catch(() => toast.error("Not copied"));

  async function replace(p: PartyPage) {
    const ok = await askReason({ title: "Make a new link", confirm: "Make a new link", reasonLabel: false,
      consequence: `The link ${p.email} has now stops working at once. The next e-mail carries the new one, or copy it from here.` });
    if (!ok) return;
    try {
      await PortalApi.newLink(dealId, p.role);
      toast.success("New link made");
      qc.invalidateQueries({ queryKey: ["deal", dealId, "private-pages"] });
    } catch (e) { toast.error("No new link", { description: errorMessage(e) }); }
  }
  async function download(p: PartyPage, f: PartyFile) {
    try { downloadBlob(await PortalApi.file(dealId, p.role, f.id), f.name); }
    catch (e) { toast.error("File not opened", { description: errorMessage(e) }); }
  }
  async function act(what: () => Promise<{ sent?: boolean; delivered?: boolean } | unknown>, done: string) {
    try {
      const r = await what() as { sent?: boolean; delivered?: boolean };
      if (r.sent === false || r.delivered === false) toast.error("Saved, but the e-mail did not go out", { description: "Please send the page link yourself." });
      else toast.success(done);
    } catch (e) { toast.error("Not done", { description: errorMessage(e) }); }
    for (const k of [["deal", dealId], ["daily-list"]]) qc.invalidateQueries({ queryKey: k });
  }
  async function correct(p: PartyPage, f: PartyFile) {
    if (await askReason({ title: `Ask to correct ${f.name}`, confirm: "Send the e-mail", reasonLabel: false,
      consequence: `${p.email} gets this by e-mail:\n${f.differences.join("\n")}` }))
      await act(() => PortalApi.askCorrection(dealId, p.role, f.id), "Asked");
  }
  async function choose(p: PartyPage) {
    if (await askReason({ title: `Book with ${p.name}`, confirm: "Take this quote", reasonLabel: false, tone: "success",
      consequence: `${p.name} is asked to book the shipment for ${fmtUSD(p.quote!.total_usd!)} and enters the booking on its page. The checks before a booking still apply.` }))
      await act(() => PortalApi.chooseForwarder(dealId, p.role.slice("freight-".length)), "Forwarder asked to book");
  }

  return (
    <Card data-testid="private-pages">
      <CardHeader><div className="flex items-center gap-2"><Link2 className="w-4 h-4 text-[#28c2a0]" /><CardTitle>Private pages</CardTitle></div></CardHeader>
      <CardContent className="text-xs space-y-3">
        <p className="text-muted-foreground">The buyer accepts the invoice, pays and follows the shipment on its page; the supplier confirms the order, gives date and address, and sends photos. The customs agent and the forwarders have their own pages without prices of the goods they must not see. PDF files are compared with the order. The link is in every order e-mail.</p>
        {!data.public_address_ok && <p className="text-[#f5a623]">No links yet: set PORTLESS_PUBLIC_BASE_URL, the public https address of the backend, on the server.</p>}
        {data.pages.map((p) => (
          <div key={p.role} data-testid={`page-${p.role}`} className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span><b>{who(p)}</b>{p.current && <> · {p.email ?? "no e-mail address yet"}</>}
                {p.link && <span className="text-muted-foreground"> · {p.opened_at ? `last opened ${fmtDateTime(p.opened_at)}` : "not opened yet"}</span>}
                {p.whatsapp && <span className="text-muted-foreground"> · WhatsApp on</span>}{p.lang && LANG[p.lang] && <span className="text-muted-foreground"> · reads {LANG[p.lang]}</span>}</span>
              {p.link && <span className="flex gap-2">
                <Button size="sm" variant="ghost" className={small} onClick={() => replace(p)}>New link</Button>
                <Button size="sm" variant="outline" className={small} onClick={() => copy(p.link!)}>Copy link</Button></span>}
            </div>
            {p.whatsapp_error && <p className="text-[#f5a623]">Last WhatsApp message not delivered: {p.whatsapp_error}</p>}
            {p.quote && <p className="pl-3 flex flex-wrap items-center gap-2" data-testid={`quote-${p.role}`}>
              {p.quote.total_usd ? <span><b>{fmtUSD(p.quote.total_usd)}</b>{p.quote.transit_days ? ` · ${p.quote.transit_days} days at sea` : ""}{p.quote.free_days ? ` · ${p.quote.free_days} free days` : ""}{p.quote.valid_until ? ` · valid until ${p.quote.valid_until}` : ""}</span> : <span className="text-muted-foreground">no rates yet</span>}
              {p.quote.chosen && <b className="text-[#2ec28a]">chosen, asked to book</b>}
              {p.quote.can_choose && <Button size="sm" variant="outline" className={small} onClick={() => choose(p)}>Take this quote</Button>}</p>}
            {p.files.length > 0 && <ul className="pl-3 space-y-1">{p.files.map((f) => (
              <li key={f.id}><button className="text-primary underline" onClick={() => download(p, f)}>{f.name}</button>
                <span className="text-muted-foreground"> · {Math.max(1, Math.round(f.size / 1024))} KB · {fmtDateTime(f.at)}{f.via === "e-mail" ? " · by e-mail" : ""}{f.kind ? ` · ${f.kind}` : ""}</span>
                {f.status && STATE[f.status][0] && (f.open || f.status === "fits") && <span className={STATE[f.status][1]}> · {STATE[f.status][0]}</span>}
                {f.settled_by && <span className="text-muted-foreground"> · fine, says {f.settled_by}</span>}
                {f.open && <div className="pl-3 space-y-1" data-testid={`open-${f.id}`}>
                  {f.why && <p>{f.why}</p>}{f.differences.map((d) => <p key={d} className="break-words">{d}</p>)}
                  <span className="flex flex-wrap gap-2 items-center">
                    {p.current && f.differences.length > 0 && <Button size="sm" variant="outline" className={small} onClick={() => correct(p, f)}>{f.asked_at ? "Ask again" : "Ask to correct it"}</Button>}
                    <Button size="sm" variant="ghost" className={small} onClick={() => act(() => PortalApi.settleFile(dealId, p.role, f.id), "Marked as fine")}>Fine as it is</Button>
                    {f.asked_at && <span className="text-muted-foreground">asked {fmtDateTime(f.asked_at)}</span>}</span></div>}</li>))}</ul>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
