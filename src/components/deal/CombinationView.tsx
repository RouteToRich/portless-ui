import type { Combination } from "@/api/composition";
import { countdown, fmtUSD } from "@/lib/utils";

const mt = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} MT`;

/** One buyer and who supplies how much: used on the prospect page and on the approval. */
export function CombinationView({ combination: c }: { combination: Combination }) {
  return (
    <div className="space-y-2 text-xs" data-testid="combination">
      <p>
        <span className="font-semibold">{c.buyer_name || c.buyer_id}</span> buys {mt(c.quantity_mt)} at{" "}
        <span className="font-mono">{fmtUSD(c.buyer_price_usd_per_mt)}</span>/MT {c.incoterm}
        {c.destination_port ? ` ${c.destination_port}` : ""}
        {Math.abs(c.quantity_mt - c.buyer_quantity_mt) > 0.01 && (
          <span className="text-[#f5a623]"> (asked for {mt(c.buyer_quantity_mt)})</span>)}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px]">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="py-1 pr-3">Supplier</th><th className="pr-3">Quantity</th><th className="pr-3">Buy price</th>
              <th className="pr-3">Port</th><th className="text-right">Margin</th>
            </tr>
          </thead>
          <tbody>
            {c.legs.map((l) => (
              <tr key={l.supplier_id} className="border-t border-border">
                <td className="py-1.5 pr-3 font-medium">{l.company_name || l.supplier_id}
                  {l.verified !== true && <span className="text-[#f5a623]"> · not verified</span>}</td>
                <td className="pr-3 whitespace-nowrap">{mt(l.quantity_mt)}</td>
                <td className="pr-3 whitespace-nowrap font-mono">{fmtUSD(l.price_usd_per_mt)} {l.incoterm ?? "FOB"}</td>
                <td className="pr-3">{l.port ?? "—"}</td>
                <td className="text-right whitespace-nowrap">{fmtUSD(l.margin_usd)} ({l.margin_pct.toFixed(1)}%)</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Total margin <span className="font-semibold text-[#2ec28a]">{fmtUSD(c.margin_usd)}</span> ({c.margin_pct.toFixed(1)}%)
        {" · "}chance of closing {Math.round(c.probability * 100)}%
        {c.earliest_validity && <> · first offer in it ends in {countdown(c.earliest_validity)}</>}
      </p>
      {c.freight_plan && <p className="text-muted-foreground">{c.freight_plan}</p>}
      {(c.risks ?? []).length > 0 && <p className="text-[#f5a623]">Watch: {c.risks!.join("; ")}</p>}
    </div>
  );
}

/** The other choices in one line each. */
export function OtherCombinations({ single, best, alternatives }:
  { single: Combination | null; best: Combination | null; alternatives: Combination[] }) {
  const line = (c: Combination) => `${c.buyer_name || c.buyer_id} with ${c.legs.map((l) =>
    `${l.company_name || l.supplier_id} (${mt(l.quantity_mt)})`).join(" + ")}: ${fmtUSD(c.margin_usd)} margin, ${Math.round(c.probability * 100)}% chance`;
  return (
    <div className="space-y-1 text-xs text-muted-foreground" data-testid="other-combinations">
      {best && best.legs.length > 1 && (
        <p>{single ? `Best with one supplier: ${line(single)}` : "No single supplier can cover this order."}</p>)}
      {alternatives.map((c, i) => <p key={i}>Next best: {line(c)}</p>)}
    </div>
  );
}
