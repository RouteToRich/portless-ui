import { useRef, useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { RelaysApi } from "@/api/relays";
import type { SupplierDocumentRecord } from "@/api/types";
import { askReason } from "@/components/ReasonDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const KINDS: [string, string][] = [
  ["cancelled_cheque", "Cancelled cheque"], ["bank_letter", "Bank letter"], ["gst_certificate", "GST certificate"],
  ["iec", "IEC"], ["fssai", "FSSAI licence"], ["apeda_rcmc", "APEDA RCMC"], ["udyam", "Udyam"], ["iso", "ISO"],
  ["organic", "Organic certificate"], ["other", "Other"],
];
const MAX = 3_000_000;
const label = (k: string) => KINDS.find(([v]) => v === k)?.[1] ?? k;

function base64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Papers a supplier handed over, and the bank check its first payout asks for. */
export function SupplierDocuments({ id, documents, verifiedAt }: { id: string; documents: SupplierDocumentRecord[]; verifiedAt?: string | null }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState("cancelled_cheque");
  const [busy, setBusy] = useState(false);
  const proof = [...documents].reverse().find((d) => ["cancelled_cheque", "bank_letter"].includes(d.kind));
  const refresh = () => qc.invalidateQueries();

  async function upload(file: File) {
    if (file.size > MAX) {
      toast.error("The file is larger than 3 MB");
      return;
    }
    setBusy(true);
    try {
      await RelaysApi.supplierDocument(id, { kind, filename: file.name, content_b64: await base64(file), mime_type: file.type || "application/pdf" });
      toast.success(`${label(kind)} added`);
      refresh();
    } catch (e) {
      toast.error("Not added", { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    if (!proof) return;
    const r = await askReason({
      title: "Bank account checked", confirm: "Mark as checked", tone: "success", minReason: 5,
      consequence: `You compared the supplier's account name, number and IFSC with "${proof.filename}". Payouts to this supplier stop asking for it.`,
      reasonLabel: "How it was checked",
    });
    if (!r) return;
    try {
      await RelaysApi.bankVerified(id, proof.doc_id, r.reason);
      toast.success("Bank account marked as checked");
      refresh();
    } catch (e) {
      toast.error("Not recorded", { description: errorMessage(e) });
    }
  }
  return (
    <section className="rounded-lg border border-border p-3 space-y-2 text-xs" data-testid="supplier-documents">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Documents and bank check</p>
        <Badge variant={verifiedAt ? "success" : "warning"} className="text-[10px]">{verifiedAt ? "bank checked" : "bank not checked"}</Badge>
      </div>
      {documents.map((d) => <p key={d.doc_id}>{label(d.kind)}: <span className="text-muted-foreground">{d.filename}{d.valid_until ? ` · until ${d.valid_until}` : ""}</span></p>)}
      <div className="flex gap-2 flex-wrap">
        <select aria-label="Document type" className="h-7 rounded-md border border-border bg-background px-2 text-xs" value={kind} onChange={(e) => setKind(e.target.value)}>
          {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input ref={input} type="file" className="hidden" accept=".pdf,image/*" aria-label="Document file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Uploading…" : "Upload"}</Button>
        {!verifiedAt && <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={!proof} onClick={verify}
          title={proof ? undefined : "Upload a cancelled cheque or bank letter first"}>Bank account checked</Button>}
      </div>
    </section>
  );
}
