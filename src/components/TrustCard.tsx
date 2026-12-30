import { toast } from "sonner";
import { TrendingUp } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { PortalApi, type TrustAnswer, type TrustStep } from "@/api/portal";
import { askReason } from "@/components/ReasonDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

function state(t: TrustStep): string {
  if (t.by_itself) return t.answer === "yes" ? `Runs by itself, allowed by ${t.answered_by}.` : "Runs by itself, by its level below.";
  const count = `${t.approvals} approvals in a row without a change (${t.needed} needed), on ${t.deals} deals (${t.deals_needed} needed).`;
  if (t.answer === "taken_back") return `Asks again, because ${t.note}. ${count}`;
  return count;
}

/** Steps PortLess may take over once enough of them were approved without a change. */
export function TrustCard() {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["trust"], queryFn: PortalApi.trust });
  if (!data) return error ? <p className="text-xs text-[#ff5d6c]">Automation that grows could not be read: {errorMessage(error)}</p> : null;

  async function answer(t: TrustStep, a: TrustAnswer) {
    if (a === "yes" && !(await askReason({ title: `${t.label}: by itself`, confirm: "Yes, from now on", reasonLabel: false, tone: "warning",
      consequence: "PortLess does this without asking. One with a warning still waits for you, and it goes back to asking as soon as one is rejected or fails." }))) return;
    try {
      qc.setQueryData(["trust"], await PortalApi.answerTrust(t.action, a));
      toast.success(a === "yes" ? "PortLess does this by itself now" : "PortLess asks you");
      qc.invalidateQueries({ queryKey: ["autonomy-policy"] });
    } catch (e) { toast.error("Not changed", { description: errorMessage(e) }); }
  }

  return (
    <Card data-testid="trust">
      <CardHeader><div className="flex items-center gap-2"><TrendingUp className="w-4 h-4 text-[#28c2a0]" /><CardTitle>Automation that grows</CardTitle></div></CardHeader>
      <CardContent className="text-xs space-y-3">
        <p className="text-muted-foreground">After enough unchanged approvals, PortLess asks once, here and on Telegram, whether it may do that step by itself. Payments, compliance and choosing a partner are never on this list.</p>
        {data.map((t) => (
          <div key={t.action} data-testid={`trust-${t.action}`} className="flex flex-wrap items-center justify-between gap-2">
            <span><b>{t.label}</b><br /><span className="text-muted-foreground">{state(t)}</span></span>
            <span className="flex gap-2">
              {t.ready && <>
                <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => answer(t, "no")}>Keep asking me</Button>
                <Button size="sm" className="h-7 text-[11px]" onClick={() => answer(t, "yes")}>Do it by itself</Button></>}
              {t.by_itself && t.answer === "yes" &&
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => answer(t, "take_back")}>Ask me again</Button>}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
