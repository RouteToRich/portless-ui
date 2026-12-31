import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CounterpartiesApi } from "@/api/endpoints";
import type { CustomsImportReport } from "@/api/types";
import { HsPicker, type HsChoice } from "@/components/HsPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const MAX_BYTES = 4_000_000;

function errText(e: unknown): string {
  const d = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof d === "string" ? d : "The file could not be read. Try again in a few minutes.";
}

/** Upload US customs records (or paste a table): the real importers of a product join the buyer list. */
export function CustomsRecordsDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [pick, setPick] = useState<HsChoice | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [table, setTable] = useState("");
  const [company, setCompany] = useState("");
  const [companyRole, setCompanyRole] = useState<"supplier" | "importer">("supplier");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<CustomsImportReport | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [contacts, setContacts] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["counterparties"] });

  async function run() {
    if (!pick) return;
    setBusy(true);
    setProblem(null);
    setReport(null);
    setContacts(null);
    let r: CustomsImportReport;
    try {
      r = await CounterpartiesApi.importCustomsRecords(file ?? new Blob([table]), {
        hsCode: pick.code, product: pick.search_name ?? pick.name, filename: file?.name, company: company.trim(), companyRole });
    } catch (e: unknown) {
      setProblem(errText(e));
      setBusy(false);
      return;
    }
    setReport(r);
    setBusy(false);
    refresh();
    if (r.importers.length) toast.success(`${r.added} new buyer(s), ${r.updated} updated`);
    if (!r.find_contacts.length) return;
    setContacts(`Looking for the e-mail of ${r.find_contacts.length} importer(s)…`);
    try {
      const c = await CounterpartiesApi.customsContacts(r.find_contacts);
      setContacts(c.error ?? `E-mail found for ${c.found} of ${c.asked} importer(s).`);
    } catch {
      setContacts("The contact search takes longer than expected. Results appear in the buyer list.");
    }
    refresh();
  }

  const tooBig = !!file && file.size > MAX_BYTES;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import US customs records</DialogTitle>
          <DialogDescription>
            Upload an export from a trade-data service (ImportInfo, ImportGenius, Panjiva, Volza …) or paste a table from a free
            company page. The companies that really import the product join your buyers, with their yearly tonnes and the
            exporters they buy from now.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <Label className="text-xs">Product</Label>
            <HsPicker value={pick} onChange={setPick} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="customs-file" className="text-xs">File (CSV, Excel or zip, up to 4 MB)</Label>
            <input id="customs-file" type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.zip" className="block text-xs max-w-full"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {tooBig && <p className="text-[#ff5d6c]">This file is larger than 4 MB. Export fewer months, or upload it as a zip.</p>}
          </div>
          {!file && (
            <div className="space-y-1">
              <Label htmlFor="customs-table" className="text-xs">Or paste the table, with its header line</Label>
              <Textarea id="customs-table" value={table} onChange={(e) => setTable(e.target.value)} className="min-h-[80px] text-xs font-mono"
                placeholder="Arrival Date, Consignee, Shipper, Product, Weight" />
            </div>
          )}
          <details>
            <summary className="cursor-pointer text-muted-foreground">The table is one company's own page</summary>
            <div className="flex flex-wrap gap-2 pt-2">
              <Input aria-label="Company of the page" value={company} onChange={(e) => setCompany(e.target.value)}
                placeholder="Company named on the page" className="h-8 text-xs flex-1 min-w-[180px]" />
              <select aria-label="The company is" value={companyRole} onChange={(e) => setCompanyRole(e.target.value as "supplier" | "importer")}
                className="h-8 rounded-md border border-input bg-background px-2 text-xs">
                <option value="supplier">is the exporter</option>
                <option value="importer">is the importer</option>
              </select>
            </div>
          </details>
          {problem && <p role="alert" className="text-[#ff5d6c]">{problem}</p>}
          {report && (
            <div className="space-y-1" data-testid="customs-report">
              <p><b>{report.added}</b> new · <b>{report.updated}</b> already known, updated
                {report.period?.to ? ` · shipments ${report.period.from ?? ""} to ${report.period.to}` : ""}</p>
              {report.note && <p className="text-muted-foreground">{report.note}</p>}
              {report.importers.slice(0, 10).map((b) => (
                <p key={b.id} className="text-muted-foreground">
                  <span className="text-foreground">{b.name}</span>
                  {b.annual_mt ? ` · ${Math.round(b.annual_mt)} MT a year` : ""}{b.last_import ? ` · last ${b.last_import.slice(0, 10)}` : ""}
                  {b.suppliers.length ? ` · buys from ${b.suppliers.map((s) => s.name).join(", ")}` : ""}
                </p>
              ))}
              {contacts && <p>{contacts}</p>}
            </div>
          )}
        </div>
        <div className="flex justify-end pt-2">
          <Button size="sm" disabled={!pick || busy || tooBig || !(file || table.trim())} onClick={run}>
            {busy ? "Reading, about 20 seconds…" : "Import"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
