import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { errorMessage } from "@/api/client";
import { RelaysApi } from "@/api/relays";
import { askReason } from "@/components/ReasonDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const LABELS: Record<string, string> = {
  iec: "IEC (importer-exporter code)", gstin: "GSTIN", lut: "LUT for zero-rated exports", ad_code: "AD code at customs",
  apeda_rcmc: "APEDA RCMC", spices_board_cres: "Spices Board (CRES)", mpeda: "MPEDA", tea_board: "Tea Board",
  coffee_board: "Coffee Board", fssai: "FSSAI licence",
};

/** PortLess's own registrations. Without the ones a product needs, its proforma invoice waits. */
export function RegistrationsCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["registrations"], queryFn: RelaysApi.registrations });
  if (!data) return null;
  const held = Object.values(data.held);
  async function record() {
    const r = await askReason({
      title: "Record a registration", reasonLabel: false, confirm: "Save",
      consequence: "Checked before every proforma invoice, and you are reminded before it expires.",
      fields: [
        { name: "kind", label: "Registration", type: "select", required: true, options: data!.kinds.map((k) => ({ value: k, label: LABELS[k] ?? k.replace(/_/g, " ") })) },
        { name: "number", label: "Number", required: true },
        { name: "until", label: "Valid until", type: "date" },
      ],
    });
    if (!r) return;
    try {
      await RelaysApi.putRegistration(r.values.kind, r.values.number, r.values.until || undefined);
      toast.success("Registration saved");
      qc.invalidateQueries({ queryKey: ["registrations"] });
    } catch (e) {
      toast.error("Not saved", { description: errorMessage(e) });
    }
  }
  return (
    <Card data-testid="registrations">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2"><BadgeCheck className="w-4 h-4 text-[#28c2a0]" /><CardTitle>PortLess registrations</CardTitle></div>
          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={record}>Add or update</Button>
        </div>
      </CardHeader>
      <CardContent className="text-xs space-y-1">
        {held.length === 0 && <p className="text-[#f5a623]">None recorded. The IEC and LUT are needed for every export, and food products need FSSAI and their board's registration.</p>}
        {held.map((h) => (
          <div key={h.kind} className="flex justify-between gap-2">
            <span>{LABELS[h.kind] ?? h.kind.replace(/_/g, " ")}</span>
            <span className="tabular-nums">{h.number}{h.expires_on ? ` · until ${h.expires_on}` : ""}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
