import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, CircleDollarSign, RefreshCw } from "lucide-react";
import { useConfirmIncentive, useProfitInputs, useRefreshProfitInputs } from "@/api/hooks";
import type { OpportunityProfit, ProfitInputsState } from "@/api/types";
import { useAuth } from "@/lib/auth";
import { cn, timeAgo } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const STEP_LABEL: Record<string, string> = {
  india_exports: "What buyers paid for Indian goods",
  listings: "What Indian sellers ask",
  incentives: "Export incentives",
  us_duty: "US import duty",
  trade_portal: "Duty in other markets",
  freight_index: "Container freight index",
};

/** Header button: read the real prices behind every open opportunity's profit. */
export function RefreshPricesButton() {
  const { user } = useAuth();
  const { data } = useProfitInputs();
  const refresh = useRefreshProfitInputs();
  if (!user?.is_portless) return null;
  const busy = refresh.isPending || Boolean(data?.running);
  return (
    <Button
      variant="outline" size="sm" className="h-8 gap-1.5 text-xs" disabled={busy} data-testid="refresh-prices"
      title="Reads export statistics, supplier asking prices, duties, incentive rates and the freight index with the PortLess Apify actors, then recalculates every profit. Takes a few minutes."
      onClick={() => refresh.mutate(undefined, { onError: () => { toast.error("Could not start the price refresh"); } })}
    >
      {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CircleDollarSign className="w-3.5 h-3.5" />}
      {busy ? "Reading prices…" : "Refresh prices"}
    </Button>
  );
}

/** What the running or last refresh gave, source by source. */
export function ProfitInputsStatus({ state }: { state?: ProfitInputsState }) {
  const steps = Object.entries(state?.steps ?? {});
  if (!state || (steps.length === 0 && !state.error)) return null;
  return (
    <div className="rounded-xl border border-border bg-popover px-4 py-3" data-testid="profit-inputs">
      <p className="text-xs font-semibold mb-1.5">
        Prices behind the profit{" "}
        <span className="font-normal text-muted-foreground">
          {state.running
            ? "· reading now, this takes a few minutes"
            : `· read ${state.finished_at ? timeAgo(state.finished_at) : ""}, ${state.changed ?? 0} of ${state.opportunities ?? 0} opportunities changed`}
        </span>
      </p>
      {state.error && <p className="text-xs text-[#ff5d6c]">The refresh stopped: {state.error}</p>}
      <ul className="grid gap-x-6 gap-y-1 md:grid-cols-2">
        {steps.map(([key, s]) => (
          <li key={key} className="flex items-start gap-1.5 text-xs">
            {s.status === "running" ? <RefreshCw className="w-3 h-3 mt-0.5 shrink-0 animate-spin text-muted-foreground" />
              : s.status === "failed" ? <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0 text-[#f5a623]" />
              : <CheckCircle2 className="w-3 h-3 mt-0.5 shrink-0 text-[#2ec28a]" />}
            <span>
              {STEP_LABEL[key] ?? key}
              {s.detail && <span className={cn(s.status === "failed" ? "text-[#f5a623]" : "text-muted-foreground")}>: {s.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProfitInputsCard() {
  const { data } = useProfitInputs();
  return <ProfitInputsStatus state={data} />;
}

/** The income the rates on file would add, and the button that makes it count. */
export function IncentiveUpside({ profit: p, hsCode }: { profit: OpportunityProfit; hsCode: string }) {
  if (p.incentive_potential_usd_per_mt == null) return null;
  return (
    <div className="mt-2 flex items-center justify-between gap-3 rounded-md border border-[#2ec28a]/25 bg-[#2ec28a]/10 px-2.5 py-1.5" data-testid="incentive-upside">
      <p className="text-[11px]">
        <span className="font-semibold text-[#2ec28a]">+ ${p.incentive_potential_usd_per_mt.toFixed(2)}/MT possible</span>{" "}
        <span className="text-muted-foreground">from {p.incentive_potential_basis}. Not in the margin until confirmed.</span>
      </p>
      <ConfirmIncentiveButton hsCode={hsCode} basis={p.incentive_potential_basis ?? ""} />
    </div>
  );
}

function ConfirmIncentiveButton({ hsCode, basis }: { hsCode: string; basis: string }) {
  const { user } = useAuth();
  const confirm = useConfirmIncentive();
  if (!user?.is_portless) return null;
  return (
    <Button
      size="sm" variant="outline" className="h-7 text-xs shrink-0" disabled={confirm.isPending}
      onClick={() => {
        if (!window.confirm(`Has your CA confirmed that PortLess can claim this for HS ${hsCode}?\n\n${basis}\n\nThe radar will count it as income for every opportunity of this product.`)) return;
        confirm.mutate(hsCode, {
          onSuccess: () => { toast.success("Export incentive now counted in the profit"); },
          onError: (e) => { toast.error("Could not confirm the incentive", { description: e instanceof Error ? e.message : undefined }); },
        });
      }}
    >
      Confirm we can claim it
    </Button>
  );
}
