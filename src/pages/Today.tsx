import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { errorMessage } from "@/api/client";
import { useDailyList, type TodayItem } from "@/api/today";
import { countdown, fmtUSD, timeAgo } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const ANSWER: Record<TodayItem["answer"], { label: string; variant: "success" | "warning" | "secondary" }> = {
  approve: { label: "Approve", variant: "success" }, look: { label: "Look first", variant: "warning" }, reply: { label: "Reply", variant: "warning" },
  retry: { label: "Run again", variant: "warning" }, do: { label: "Your move", variant: "secondary" },
};

function Row({ i }: { i: TodayItem }) {
  const a = ANSWER[i.answer];
  return (
    <Card data-testid={`today-${i.id}`}>
      <CardContent className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
        <div className="sm:w-28 shrink-0 text-lg font-bold">{i.money_usd ? fmtUSD(i.money_usd) : <span className="text-xs font-normal text-muted-foreground">no amount</span>}</div>
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold break-words">{i.title}</span><Badge variant={a.variant}>{a.label}</Badge></div>
          {i.why && <p className="text-xs text-muted-foreground break-words">{i.why}</p>}
          <p className="text-xs"><b>Suggestion:</b> {i.suggestion}</p>
          <p className="text-[11px] text-muted-foreground">
            {i.deal_id && <Link className="text-primary hover:underline" to={`/deals/${i.deal_id}`}>{i.deal_id}</Link>}
            {i.since && <>{i.deal_id ? " · " : ""}waiting since {timeAgo(i.since)}</>}
            {i.until && <> · answers itself in {countdown(i.until)}</>}
          </p>
        </div>
        <Button asChild size="sm" variant={i.answer === "approve" ? "default" : "outline"} className="h-8 text-xs shrink-0 self-start sm:self-center">
          <Link to={i.path}>Open <ArrowRight className="w-3.5 h-3.5 ml-1" /></Link></Button>
      </CardContent>
    </Card>
  );
}

/** One list of everything that waits for a person, the most money first. */
export function Today() {
  const { data, error, isLoading } = useDailyList();
  return (
    <div className="space-y-3 max-w-4xl" data-testid="today">
      <div>
        <h1 className="text-lg font-bold">Today</h1>
        <p className="text-xs text-muted-foreground">
          Everything that waits for you, the most money first. The suggestion comes from fixed rules; you decide. The same list is in the daily
          Telegram message, and the bot sends it when you write <b>today</b>.</p>
      </div>
      {isLoading && <p className="text-sm text-muted-foreground">Reading…</p>}
      {error && <p className="text-sm text-[#ff5d6c]" data-testid="today-error">The list could not be read: {errorMessage(error)}</p>}
      {data && data.not_read.length > 0 && <p className="text-xs text-[#f5a623]" data-testid="today-gaps">
        Not complete: {data.not_read.join(", ")} could not be read. Please open those pages yourself.</p>}
      {data && data.total === 0 && data.not_read.length === 0 && <Card><CardContent className="p-6 text-center text-sm">Nothing waits for you.</CardContent></Card>}
      {data && data.total > 0 && <p className="text-xs">{data.total} waiting, {data.to_approve} of them without any warning.
        {data.total > data.items.length && ` The first ${data.items.length} are shown.`}</p>}
      {data?.items.map((i) => <Row key={`${i.kind}-${i.id}`} i={i} />)}
    </div>
  );
}
