import { toast } from "sonner";
import { Link2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { PortalApi, type PartyFile, type PartyPage } from "@/api/portal";
import { fmtDateTime } from "@/lib/utils";
import { askReason } from "@/components/ReasonDialog";
import { downloadBlob } from "@/components/deal/JournalCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const who = (p: PartyPage) => (p.role === "buyer" ? "Buyer" : p.current ? "Supplier" : "Earlier supplier");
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

  return (
    <Card data-testid="private-pages">
      <CardHeader><div className="flex items-center gap-2"><Link2 className="w-4 h-4 text-[#28c2a0]" /><CardTitle>Private pages</CardTitle></div></CardHeader>
      <CardContent className="text-xs space-y-3">
        <p className="text-muted-foreground">The buyer accepts the invoice, pays and follows the shipment on its page; the supplier confirms the order, gives date and address, and sends photos. The link is in every order e-mail.</p>
        {!data.public_address_ok && <p className="text-[#f5a623]">No links yet: set PORTLESS_PUBLIC_BASE_URL, the public https address of the backend, on the server.</p>}
        {data.pages.map((p) => (
          <div key={p.role} data-testid={`page-${p.role}`} className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span><b>{who(p)}</b>{p.current && <> · {p.email ?? "no e-mail address yet"}</>}
                {p.link && <span className="text-muted-foreground"> · {p.opened_at ? `last opened ${fmtDateTime(p.opened_at)}` : "not opened yet"}</span>}
                {p.whatsapp && <span className="text-muted-foreground"> · WhatsApp on</span>}</span>
              {p.link && <span className="flex gap-2">
                <Button size="sm" variant="ghost" className={small} onClick={() => replace(p)}>New link</Button>
                <Button size="sm" variant="outline" className={small} onClick={() => copy(p.link!)}>Copy link</Button></span>}
            </div>
            {p.whatsapp_error && <p className="text-[#f5a623]">Last WhatsApp message not delivered: {p.whatsapp_error}</p>}
            {p.files.length > 0 && <ul className="pl-3 space-y-0.5">{p.files.map((f) => (
              <li key={f.id}><button className="text-primary underline" onClick={() => download(p, f)}>{f.name}</button>
                <span className="text-muted-foreground"> · {Math.max(1, Math.round(f.size / 1024))} KB · {fmtDateTime(f.at)}</span></li>))}</ul>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
