import { useState } from "react";
import { toast } from "sonner";
import { Copy, Plug } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { AutopilotApi } from "@/api/autopilot";
import type { Connection, Connections } from "@/api/autopilot";
import { timeAgo } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const STATE: Record<Connection["state"], { label: string; variant: "success" | "warning" | "secondary" | "destructive" }> = {
  connected: { label: "sign-in works", variant: "success" },
  untested: { label: "not checked yet", variant: "warning" },
  refused: { label: "refused", variant: "destructive" },
  missing: { label: "not set up", variant: "secondary" },
};

function Webhook({ c }: { c: Connection }) {
  const w = c.webhook;
  if (!w) return null;
  return (
    <div className="space-y-0.5">
      <div className="flex items-center gap-1.5">
        <span className="text-muted-foreground shrink-0">Webhook address to give them:</span>
        {w.address
          ? <><code className="truncate">{w.address}</code>
            <button aria-label={`Copy the ${c.name} webhook address`} onClick={() => navigator.clipboard.writeText(w.address!)
              .then(() => toast.success("Copied"), () => toast.error("Could not copy"))}><Copy className="w-3 h-3" /></button></>
          : <span className="text-[#f5a623]">set PORTLESS_PUBLIC_BASE_URL first</span>}
      </div>
      {w.secret_name && !w.secret_set && <p className="text-[#f5a623]">Set {w.secret_name}, or their calls are refused.</p>}
      <p className="text-muted-foreground">
        {w.called_at ? `Last call from them ${timeAgo(w.called_at)}.` : "They have not called yet."}
        {w.refused_at ? ` Last refused call ${timeAgo(w.refused_at)}.` : ""}
      </p>
    </div>
  );
}

function Row({ c, sandbox }: { c: Connection; sandbox: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const missing = c.settings.filter((s) => !s.set);
  async function test() {
    setBusy(true);
    try {
      const now = await AutopilotApi.testConnection(c.id);
      qc.setQueryData<Connections>(["connections"], (d) => d && { ...d, providers: d.providers.map((p) => (p.id === now.id ? now : p)) });
      if (now.last_test?.ok) toast.success(`${c.name}: sign-in works`);
      else toast.error(`${c.name}: refused`, { description: now.last_test?.detail });
    } catch (e) {
      toast.error("Not checked", { description: errorMessage(e) });
    }
    setBusy(false);
  }
  return (
    <div className="border-t border-border first:border-0 pt-2 first:pt-0 space-y-1" data-testid={`connection-${c.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{c.name}</span>
        <Badge variant={STATE[c.state].variant}>{STATE[c.state].label}</Badge>
        <span className="text-muted-foreground">{c.gives}</span>
        <Button size="sm" variant="outline" className="h-6 text-[11px] ml-auto" disabled={busy || sandbox || !c.can_test} onClick={test}>
          {busy ? "Checking…" : "Check sign-in"}</Button>
      </div>
      {missing.length > 0 && (
        <ul className="list-disc pl-4">
          {missing.map((s) => <li key={s.name}><code>{s.name}</code> <span className="text-muted-foreground">({s.where}){s.for === "use" ? ", needed before the first order" : ""}</span></li>)}
        </ul>
      )}
      {c.last_test && <p className={c.last_test.ok ? "text-muted-foreground" : "text-[#ff5d6c]"}>Checked {timeAgo(c.last_test.at)}: {c.last_test.detail}</p>}
      <Webhook c={c} />
      {c.note && <p className="text-muted-foreground">{c.note}</p>}
    </div>
  );
}

/** Each outside provider: what is still missing, a sign-in check that books and pays nothing, the address to give them. */
export function ConnectionsCard() {
  const { data, error } = useQuery({ queryKey: ["connections"], queryFn: AutopilotApi.connections });
  if (!data) return error ? <p className="text-xs text-[#ff5d6c]">Connections could not be read: {errorMessage(error)}</p> : null;
  const ok = data.providers.filter((p) => p.state === "connected").length;
  return (
    <Card data-testid="connections">
      <CardHeader>
        <div className="flex items-center gap-2"><Plug className="w-4 h-4 text-[#28c2a0]" /><CardTitle>Connections</CardTitle>
          <span className="text-xs text-muted-foreground">{ok} of {data.providers.length} working</span></div>
      </CardHeader>
      <CardContent className="text-xs space-y-2">
        <p className="text-muted-foreground">The check only signs in. It never books, sends or pays. Settings are entered on the server (Vercel, Environment Variables), never here.</p>
        {data.sandbox && <p className="text-[#f5a623]">This server runs in sandbox mode, so nothing real can be checked.</p>}
        {data.providers.map((c) => <Row key={c.id} c={c} sandbox={data.sandbox} />)}
      </CardContent>
    </Card>
  );
}
