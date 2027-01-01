import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ListPlus, Plus, Trash2 } from "lucide-react";
import { errorMessage } from "@/api/client";
import { RelaysApi, useOrderLines, useRelayRefresh } from "@/api/relays";
import type { OrderLineInput, OrderLinesView } from "@/api/relays";
import type { Deal } from "@/api/types";
import { fmtUSD } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** A product while it is being typed: numbers are still text. */
export interface Row { product: string; hs_code: string; quantity_mt: string; buyer_price: string; supplier_price: string; quality: string; packing: string }
type Side = "buyer_price" | "supplier_price";

const EMPTY: Row = { product: "", hs_code: "", quantity_mt: "", buyer_price: "", supplier_price: "", quality: "", packing: "" };
const COLUMNS: { key: keyof Row; label: string; wide?: boolean; number?: boolean }[] = [
  { key: "product", label: "Product", wide: true },
  { key: "hs_code", label: "HS code" },
  { key: "quantity_mt", label: "MT", number: true },
  { key: "buyer_price", label: "Buyer pays, USD/MT", number: true },
  { key: "supplier_price", label: "Supplier asks, USD/MT", number: true },
  { key: "quality", label: "Quality (optional)" },
  { key: "packing", label: "Packing (optional)" },
];
const text = (v: number | string | null | undefined) => (v == null ? "" : String(v));
const num = (v: string) => Number(v.replace(/,/g, ""));
const empty = (r: Row) => Object.values(r).every((v) => !v.trim());

/** What a pasted list says, added to what is there: the same product gets the other side's price. */
export function merge(rows: Row[], read: { product: string; hs_code: string; quantity_mt: number; price: number | null }[], side: Side): Row[] {
  const out = rows.filter((r) => !empty(r));
  for (const x of read) {
    const i = out.findIndex((r) => r.product.trim().toLowerCase() === x.product.toLowerCase());
    if (i >= 0) out[i] = { ...out[i], [side]: x.price == null ? out[i][side] : text(x.price), hs_code: out[i].hs_code || x.hs_code };
    else out.push({ ...EMPTY, product: x.product, hs_code: x.hs_code, quantity_mt: text(x.quantity_mt), [side]: text(x.price) });
  }
  return out.length ? out : [EMPTY];
}

/** The rows as the backend wants them, or what is still missing. */
export function toLines(rows: Row[]): { lines: OrderLineInput[]; missing: string | null } {
  const used = rows.filter((r) => !empty(r));
  if (!used.length) return { lines: [], missing: "Enter at least one product." };
  for (const [i, r] of used.entries()) {
    const gap = COLUMNS.find((c) => (c.number ? !(num(r[c.key]) > 0) : ["product", "hs_code"].includes(c.key) && !r[c.key].trim()));
    if (gap) return { lines: [], missing: `Line ${i + 1}${r.product ? ` (${r.product})` : ""}: ${gap.label} is missing.` };
  }
  return {
    missing: null,
    lines: used.map((r) => ({
      product: r.product.trim(), hs_code: r.hs_code.trim(), quantity_mt: num(r.quantity_mt), buyer_price: num(r.buyer_price),
      supplier_price: num(r.supplier_price), quality: r.quality.trim() || null, packing: r.packing.trim() || null,
    })),
  };
}

function Sum({ rows }: { rows: Row[] }) {
  const { lines } = toLines(rows);
  if (!lines.length) return null;
  const mt = lines.reduce((s, x) => s + x.quantity_mt, 0);
  const sell = lines.reduce((s, x) => s + x.quantity_mt * x.buyer_price, 0);
  const buy = lines.reduce((s, x) => s + x.quantity_mt * x.supplier_price, 0);
  return (
    <p className="text-xs" data-testid="list-sum">
      {lines.length} product{lines.length === 1 ? "" : "s"}, {Number(mt.toFixed(3))} MT: the buyer pays <b>{fmtUSD(sell)}</b>, the supplier
      asks <b>{fmtUSD(buy)}</b>. <span className={sell > buy ? "" : "text-[#ff5d6c]"}>{fmtUSD(sell - buy)} is left before freight and other costs.</span>
    </p>
  );
}

/** Products typed in, or read from a pasted list. */
export function ProductListEditor({ rows, onChange }: { rows: Row[]; onChange: (rows: Row[]) => void }) {
  const [pasted, setPasted] = useState("");
  const [side, setSide] = useState<Side>("buyer_price");
  const [busy, setBusy] = useState(false);
  const set = (i: number, key: keyof Row, value: string) => onChange(rows.map((r, n) => (n === i ? { ...r, [key]: value } : r)));

  async function read() {
    setBusy(true);
    try {
      const { lines } = await RelaysApi.readOrderList(pasted);
      if (!lines.length) {
        toast.error("No product found", { description: "Each line needs a product and a quantity in tonnes, for example: Broken rice, 40 MT at USD 600." });
        return;
      }
      onChange(merge(rows, lines, side));
      setPasted("");
      toast.success(`${lines.length} product${lines.length === 1 ? "" : "s"} read`, { description: "Check every line before you save." });
    } catch (e) {
      toast.error("Not read", { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5 rounded-md border border-border p-2.5">
        <Label htmlFor="pasted-list" className="text-[11px]">Paste the list from an e-mail (one product per line)</Label>
        <Textarea id="pasted-list" value={pasted} onChange={(e) => setPasted(e.target.value)} className="min-h-[60px] text-xs"
          placeholder={"1121 basmati rice (HS 10063020), 60 MT at USD 1,200\nBroken rice, 40 MT at USD 600"} />
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="pasted-side" className="text-[11px]">The prices are what</Label>
          <select id="pasted-side" value={side} onChange={(e) => setSide(e.target.value as Side)}
            className="h-8 rounded-md border border-border bg-background px-2 text-base sm:text-xs">
            <option value="buyer_price">the buyer pays</option>
            <option value="supplier_price">the supplier asks</option>
          </select>
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={read} disabled={busy || pasted.trim().length < 3}>
            {busy ? "Reading…" : "Read the list"}
          </Button>
        </div>
      </div>
      {rows.map((r, i) => (
        <fieldset key={i} className="grid grid-cols-2 gap-2 rounded-md border border-border p-2.5 sm:grid-cols-4">
          <legend className="sr-only">Product {i + 1}</legend>
          {COLUMNS.map((c) => (
            <div key={c.key} className={c.wide ? "col-span-2 space-y-1" : "space-y-1"}>
              <Label htmlFor={`line-${i}-${c.key}`} className="text-[11px]">{c.label}</Label>
              <Input id={`line-${i}-${c.key}`} value={r[c.key]} onChange={(e) => set(i, c.key, e.target.value)}
                inputMode={c.number ? "decimal" : undefined} className="h-8 text-xs" />
            </div>
          ))}
          <div className="flex items-end">
            <Button size="sm" variant="ghost" className="h-8 text-xs gap-1" aria-label={`Remove product ${i + 1}`}
              onClick={() => onChange(rows.length > 1 ? rows.filter((_, n) => n !== i) : [EMPTY])}>
              <Trash2 className="w-3.5 h-3.5" /> Remove
            </Button>
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => onChange([...rows, EMPTY])} disabled={rows.length >= 12}>
          <Plus className="w-3.5 h-3.5" /> Add a product
        </Button>
        <Sum rows={rows} />
      </div>
    </div>
  );
}

const PARTY = [
  { key: "buyer", label: "Buyer company", required: true }, { key: "buyer_email", label: "Buyer e-mail" },
  { key: "market", label: "Buyer's country (2 letters)", required: true },
  { key: "supplier", label: "Supplier company", required: true }, { key: "supplier_email", label: "Supplier e-mail" },
] as const;

/** A trade with a known buyer and supplier, for a list of products. */
export function TradeWithListButton() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([EMPTY, EMPTY]);
  const [who, setWho] = useState<Record<string, string>>({});
  const [written, setWritten] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    const { lines, missing } = toLines(rows);
    const gap = PARTY.find((p) => "required" in p && !who[p.key]?.trim());
    if (gap || missing) return setProblem(gap ? `${gap.label} is missing.` : missing);
    setProblem(null);
    setBusy(true);
    const market = who.market.trim().toUpperCase();
    try {
      const out = await RelaysApi.prearranged({
        market, lines, supplier_quote_written: written,
        buyer: { legal_name: who.buyer.trim(), email: who.buyer_email?.trim() || undefined, country: market },
        supplier: { legal_name: who.supplier.trim(), email: who.supplier_email?.trim() || undefined, country: "IN" },
      });
      toast.success(`Trade ${out.deal_id} started`, { description: `${lines.length} products in one order.` });
      setOpen(false);
      navigate(`/deals/${out.deal_id}`);
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={() => setOpen(true)} data-testid="trade-with-list">
        <ListPlus className="w-3.5 h-3.5" /> Trade with several products
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New trade with several products</DialogTitle>
            <DialogDescription>
              One buyer, one supplier, one invoice. Checks run for every product, then the negotiation opens from these prices.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {PARTY.map((p) => (
              <div key={p.key} className="space-y-1">
                <Label htmlFor={`trade-${p.key}`} className="text-[11px]">{p.label}</Label>
                <Input id={`trade-${p.key}`} value={who[p.key] ?? ""} maxLength={p.key === "market" ? 2 : undefined}
                  onChange={(e) => setWho({ ...who, [p.key]: e.target.value })} className="h-8 text-xs" />
              </div>
            ))}
            <label className="flex items-center gap-2 self-end pb-1.5 text-xs">
              <input type="checkbox" checked={written} onChange={(e) => setWritten(e.target.checked)} /> The supplier's prices are in writing
            </label>
          </div>
          <ProductListEditor rows={rows} onChange={setRows} />
          {problem && <p role="alert" className="text-xs text-[#ff5d6c]">{problem}</p>}
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={start} disabled={busy}>{busy ? "Starting…" : "Start trade"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Lines({ view }: { view: OrderLinesView }) {
  return (
    <>
      <ul className="divide-y divide-border">
        {view.lines.map((x) => (
          <li key={x.line_no} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-1.5">
            <span className="min-w-0">
              <b>{x.product}</b> <span className="text-muted-foreground">HS {x.hs_code}{x.quality ? `, ${x.quality}` : ""}{x.packing ? `, ${x.packing}` : ""}</span>
            </span>
            <span>
              {x.quantity_mt} MT{x.loaded_mt != null ? ` (${x.loaded_mt} loaded)` : ""}, sold at {fmtUSD(x.sell)}, bought at {fmtUSD(x.buy)}:{" "}
              <b className={x.loses_money ? "text-[#ff5d6c]" : "text-[#28c2a0]"}>{fmtUSD(x.margin_usd)} ({x.margin_pct} %)</b>
            </span>
          </li>
        ))}
      </ul>
      <p>
        Together {view.quantity_mt} MT: sold for <b>{fmtUSD(view.total_sell ?? 0)}</b>, bought for <b>{fmtUSD(view.total_buy ?? 0)}</b>.
        {view.costs_known ? "" : " Freight and other costs are not taken off yet."}
      </p>
      {view.lines.some((x) => x.loses_money) && (
        <p className="text-[#ff5d6c]" data-testid="line-loses">A product in red loses money. Raise its price or take it out.</p>
      )}
    </>
  );
}

/** The products of an order and what each one earns. */
export function OrderLinesCard({ deal }: { deal: Deal }) {
  const { data, error } = useOrderLines(deal.deal_id);
  const refresh = useRelayRefresh(deal.deal_id);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (error) return <p className="text-xs text-[#ff5d6c]">Products of the order could not be read: {errorMessage(error)}</p>;
  if (!data || (!data.lines.length && !data.can_edit)) return null;

  function edit() {
    setProblem(null);
    setRows(data!.lines.length
      ? data!.lines.map((x) => ({ product: x.product, hs_code: x.hs_code, quantity_mt: text(x.quantity_mt), buyer_price: text(x.buyer_price),
        supplier_price: text(x.supplier_price), quality: x.quality ?? "", packing: x.packing ?? "" }))
      : [{ ...EMPTY, hs_code: deal.hs_code ?? "", quantity_mt: text(deal.quantity_mt), buyer_price: text(deal.buyer_target_price_usd) }, EMPTY]);
  }

  async function save() {
    const { lines, missing } = toLines(rows ?? []);
    if (missing) return setProblem(missing);
    setBusy(true);
    try {
      await RelaysApi.putOrderLines(deal.deal_id, lines);
      toast.success("Products saved", { description: "Checks, costs and the next offer use this list." });
      setRows(null);
      refresh();
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card data-testid="order-lines">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Products in this order</CardTitle>
          {data.can_edit && (
            <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={edit} data-testid="order-lines-edit">
              {data.lines.length ? "Change the list" : "Several products?"}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-1.5 text-xs">
        {data.lines.length ? <Lines view={data} />
          : <p className="text-muted-foreground">One product. If the buyer orders a list, enter it here before the first offer goes out.</p>}
        {data.lines.length > 0 && !data.can_edit && <p className="text-muted-foreground">Cannot be changed now: {data.why_not}.</p>}
      </CardContent>
      <Dialog open={rows !== null} onOpenChange={(o) => !o && setRows(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Products in this order</DialogTitle>
            <DialogDescription>The order keeps one total. Each product has its own price, papers, checks and inspection.</DialogDescription>
          </DialogHeader>
          {rows && <ProductListEditor rows={rows} onChange={setRows} />}
          {problem && <p role="alert" className="text-xs text-[#ff5d6c]">{problem}</p>}
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setRows(null)}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save the list"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
