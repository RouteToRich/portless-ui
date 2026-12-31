import type { ReactNode } from "react";
import { FileCheck2, Ship } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { PartnersApi, useCustomsAgents, useForwarders, type CustomsAgent, type Forwarder } from "@/api/partners";
import { askReason, type ReasonRequest } from "@/components/ReasonDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtUSD } from "@/lib/utils";

const small = "h-7 text-[11px] px-2";
const amber = "text-[#f5a623]";

/** "AE, DE ; SA" → ["AE", "DE", "SA"] */
export const splitList = (text: string) => text.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);

export function licenceText(a: Pick<CustomsAgent, "licence" | "licence_valid_until">): { text: string; variant: "success" | "warning" | "destructive" } {
  const { state, days_left } = a.licence;
  if (state === "no_date") return { text: "licence date missing", variant: "destructive" };
  if (state === "lapsed") return { text: `licence lapsed on ${a.licence_valid_until}`, variant: "destructive" };
  if (state === "soon") return { text: `licence ends in ${days_left} days`, variant: "warning" };
  return { text: `licence until ${a.licence_valid_until}`, variant: "success" };
}

/** Ask, do, say how it went. A refused save opens the form again with what was typed. */
function useAct(key: string) {
  const qc = useQueryClient();
  return async function act(request: ReasonRequest, save: (values: Record<string, string>) => Promise<unknown>, done: string) {
    for (let req = request; ;) {
      const r = await askReason(req);
      if (!r) return;
      try {
        await save(r.values);
        toast.success(done);
        qc.invalidateQueries({ queryKey: [key] });
        qc.invalidateQueries({ queryKey: ["daily-list"] });
        return;
      } catch (e) {
        toast.error("Not saved", { description: errorMessage(e) });
        if (!req.fields?.length) return;
        req = { ...req, fields: req.fields.map((f) => ({ ...f, initial: r.values[f.name] })) };
      }
    }
  };
}

function Section({ title, icon, note, addLabel, onAdd, query, empty, children, testId }: {
  title: string; icon: ReactNode; note: string; addLabel: string; onAdd: () => void; empty: string; children: ReactNode; testId: string;
  query: { isLoading: boolean; isError: boolean; refetch: () => unknown; data?: unknown[] };
}) {
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">{icon}<CardTitle>{title}</CardTitle></div>
          <Button size="sm" className={small} onClick={onAdd}>{addLabel}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{note}</p>
      </CardHeader>
      <CardContent className="text-xs space-y-3">
        {query.isLoading && <Skeleton className="h-10 w-full" />}
        {query.isError && <p className={amber}>The list could not be read. <button className="underline" onClick={() => query.refetch()}>Try again</button></p>}
        {!query.isError && query.data?.length === 0 && <p className={amber}>{empty}</p>}
        {children}
      </CardContent>
    </Card>
  );
}

function Agents() {
  const q = useCustomsAgents();
  const act = useAct("customs-agents");

  const edit = (a?: CustomsAgent) => act({
    title: a ? `Change ${a.firm}` : "Add a customs agent", reasonLabel: false, confirm: "Save",
    consequence: "After the inspection passes, the cheapest agent with a valid licence at the port gets the papers of the order.",
    fields: [
      { name: "firm", label: "Firm", required: true, initial: a?.firm },
      { name: "licence", label: "Customs broker licence number", required: true, initial: a?.licence_no },
      { name: "until", label: "Licence valid until", type: "date", required: true, initial: a?.licence_valid_until ?? undefined },
      { name: "ports", label: "Ports", required: true, initial: a?.ports.join(", "), placeholder: "Nhava Sheva, Mundra", hint: "Names or port codes, separated by commas." },
      { name: "email", label: "E-mail", required: true, initial: a?.email },
      { name: "phone", label: "Phone", initial: a?.phone ?? undefined },
      { name: "shipment", label: "Charge per shipment (USD)", type: "number", initial: a?.charges_per_shipment_usd?.toString() },
      { name: "container", label: "Charge per container (USD)", type: "number", initial: a?.charges_per_container_usd?.toString() },
    ],
  }, (v) => PartnersApi.saveAgent({
    agent_id: a?.agent_id, firm: v.firm, licence_no: v.licence, licence_valid_until: v.until, ports: splitList(v.ports), email: v.email,
    phone: v.phone || null, charges_per_shipment_usd: v.shipment ? Number(v.shipment) : null, charges_per_container_usd: v.container ? Number(v.container) : null,
  }), a ? "Changed" : "Customs agent added");

  const papers = (a: CustomsAgent) => act({
    title: `Our papers sent to ${a.firm}`, reasonLabel: false, confirm: "Save",
    consequence: "By law the agent must hold our IEC, GSTIN, PAN, AD code, LUT and a signed authorisation letter before it files.",
    fields: [
      { name: "on", label: "Sent on", type: "date", required: true, initial: new Date().toISOString().slice(0, 10) },
      { name: "ref", label: "Reference of the authorisation letter", required: true, initial: a.kyc.authorisation_ref ?? undefined },
    ],
  }, (v) => PartnersApi.papersSent(a.agent_id, v.on, v.ref), "Saved");

  const remove = (a: CustomsAgent) => act({
    title: `Remove ${a.firm}`, reasonLabel: false, confirm: "Remove", tone: "destructive",
    consequence: "It gets no new orders. An order it already has goes on with it.",
  }, () => PartnersApi.removeAgent(a.agent_id), "Removed");

  return (
    <Section testId="customs-agents" title="Customs agents" icon={<FileCheck2 className="w-4 h-4 text-[#28c2a0]" />} addLabel="Add an agent" onAdd={() => edit()} query={q}
      note="They file the Shipping Bill. Without one at the port of loading, an order stops after the inspection."
      empty="No customs agent yet. Add at least one for each port you ship from.">
      {q.data?.map((a) => {
        const licence = licenceText(a);
        return (
          <div key={a.agent_id} className="border-t border-border pt-3 first:border-0 first:pt-0" data-testid={`agent-${a.agent_id}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{a.firm}</span>
              <Badge variant={licence.variant}>{licence.text}</Badge>
              <span className="ml-auto flex gap-1">
                <Button size="sm" variant="outline" className={small} onClick={() => edit(a)}>Change</Button>
                <Button size="sm" variant="outline" className={small} onClick={() => papers(a)}>Our papers sent</Button>
                <Button size="sm" variant="ghost" className={small} onClick={() => remove(a)}>Remove</Button>
              </span>
            </div>
            <p className="text-muted-foreground break-words">{a.ports.join(", ")} · licence {a.licence_no} · {a.email}{a.phone ? `, ${a.phone}` : ""}
              {a.charges_per_shipment_usd ? ` · ${fmtUSD(a.charges_per_shipment_usd)} per shipment` : ""}{a.charges_per_container_usd ? ` · ${fmtUSD(a.charges_per_container_usd)} per container` : ""}</p>
            {!a.kyc.sent ? <p className={amber}>Our papers were not sent to this agent yet.</p>
              : a.kyc.resend_needed ? <p className={amber}>One of our registrations changed after {a.kyc.sent_on}: send our papers again.</p>
                : <p className="text-muted-foreground">Holds our papers since {a.kyc.sent_on}.</p>}
          </div>
        );
      })}
    </Section>
  );
}

function Forwarders() {
  const q = useForwarders();
  const act = useAct("forwarders");

  const edit = (f?: Forwarder) => act({
    title: f ? `Change ${f.name}` : "Add a forwarder", reasonLabel: false, confirm: "Save",
    consequence: "For every order to one of its countries it is asked for a freight price by e-mail.",
    fields: [
      { name: "name", label: "Company", required: true, initial: f?.name },
      { name: "email", label: "E-mail for prices", required: true, initial: f?.email },
      { name: "lanes", label: "Countries it ships to", required: true, upper: true, initial: f?.lanes.join(", "), placeholder: "AE, SA, DE", hint: "Two-letter codes separated by commas, or ALL." },
      { name: "phone", label: "Phone", initial: f?.phone ?? undefined },
    ],
  }, (v) => PartnersApi.saveForwarder({ forwarder_id: f?.forwarder_id, name: v.name, email: v.email, lanes: splitList(v.lanes), phone: v.phone || null }),
  f ? "Changed" : "Forwarder added");

  const remove = (f: Forwarder) => act({
    title: `Remove ${f.name}`, reasonLabel: false, confirm: "Remove", tone: "destructive",
    consequence: "It is not asked for prices any more. An order it was already asked for goes on.",
  }, () => PartnersApi.removeForwarder(f.forwarder_id), "Removed");

  return (
    <Section testId="forwarders" title="Forwarders" icon={<Ship className="w-4 h-4 text-[#28c2a0]" />} addLabel="Add a forwarder" onAdd={() => edit()} query={q}
      note="They are asked for a freight price for each order; the cheapest one that fits is proposed. Three or more per country give a better price."
      empty="No forwarder yet. Freight prices are only estimates until at least one is asked.">
      {q.data?.map((f) => (
        <div key={f.forwarder_id} className="flex flex-wrap items-center gap-2 border-t border-border pt-3 first:border-0 first:pt-0" data-testid={`forwarder-${f.forwarder_id}`}>
          <span className="font-medium">{f.name}</span>
          {f.lanes.map((l) => <Badge key={l} variant="secondary">{l === "ALL" ? "all countries" : l}</Badge>)}
          <span className="text-muted-foreground break-words min-w-0">{f.email}{f.phone ? `, ${f.phone}` : ""}</span>
          <span className="ml-auto flex gap-1">
            <Button size="sm" variant="outline" className={small} onClick={() => edit(f)}>Change</Button>
            <Button size="sm" variant="ghost" className={small} onClick={() => remove(f)}>Remove</Button>
          </span>
        </div>
      ))}
    </Section>
  );
}

/** Everyone outside who moves an order from the factory to the ship, on one page. */
export function Partners() {
  return (
    <div className="space-y-4 max-w-4xl">
      <Agents />
      <Forwarders />
    </div>
  );
}
