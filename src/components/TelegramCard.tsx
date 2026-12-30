import { useState } from "react";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { AutopilotApi } from "@/api/autopilot";
import { askReason } from "@/components/ReasonDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const small = "h-7 text-[11px]";

/** Approve and reject from the phone: connect the bot once, then each person links their own Telegram. */
export function TelegramCard() {
  const qc = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, error } = useQuery({ queryKey: ["telegram"], queryFn: AutopilotApi.telegram, refetchInterval: link ? 4000 : false });
  if (!data) return error ? <p className="text-xs text-[#ff5d6c]">Telegram status could not be read: {errorMessage(error)}</p> : null;
  const missing = [
    !data.bot_token_set && "HITL_TELEGRAM_BOT_TOKEN: make a bot with @BotFather in Telegram and copy its token",
    !data.chat_id_set && "HITL_TELEGRAM_CHAT_ID: the chat the messages go to",
    !data.public_address_ok && "PORTLESS_PUBLIC_BASE_URL: the public https address of the backend",
  ].filter(Boolean) as string[];

  async function act(fn: () => Promise<unknown>, fail: string) {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(fail, { description: errorMessage(e) }); }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["telegram"] });
  }
  const connect = () => act(async () => { await AutopilotApi.connectTelegram(); toast.success("Telegram connected"); }, "Not connected");
  const test = () => act(async () => {
    const { sent } = await AutopilotApi.testTelegram();
    if (sent) toast.success("Test message sent"); else toast.error("Telegram did not take the message");
  }, "Not sent");
  const startLink = () => act(async () => setLink((await AutopilotApi.linkTelegram()).url), "No link made");
  async function unlink(email: string) {
    if (!(await askReason({ title: "Unlink Telegram", consequence: `${email} can no longer approve or reject from Telegram.`, reasonLabel: false, confirm: "Unlink" }))) return;
    await act(() => AutopilotApi.unlinkTelegram(email), "Not unlinked");
  }

  return (
    <Card data-testid="telegram">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#28c2a0]" /><CardTitle>Approve from Telegram</CardTitle>
            <Badge variant={data.buttons_on ? "success" : "secondary"}>{data.buttons_on ? "on" : "off"}</Badge>
          </div>
          <div className="flex gap-2">
            {data.bot_token_set && data.chat_id_set && <Button size="sm" variant="ghost" className={small} disabled={busy} onClick={test}>Send a test</Button>}
            <Button size="sm" variant="outline" className={small} disabled={busy || missing.length > 0} onClick={connect} data-testid="telegram-connect">
              {data.buttons_on ? "Connect again" : "Connect"}</Button>
            {data.buttons_on && !data.me_linked &&
              <Button size="sm" className={small} disabled={busy} onClick={startLink} data-testid="telegram-link">Link my Telegram</Button>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="text-xs space-y-1.5">
        {missing.length > 0 && (
          <div className="text-[#f5a623]">Set on the server first:
            <ul className="list-disc pl-4">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}
        {data.last_error && <p className="text-[#ff5d6c]">Telegram reports: {data.last_error}</p>}
        {data.buttons_on && <p className="text-muted-foreground">Approvals arrive with Approve and Reject buttons; each press is confirmed with a second one. Compliance questions open in the console.</p>}
        {link && !data.me_linked && (
          <p><a className="text-primary underline" href={link} target="_blank" rel="noreferrer" data-testid="telegram-open">Open Telegram and press Start</a>. The link works once, for ten minutes, and only for you.</p>
        )}
        {data.people.map((p) => (
          <div key={p.email} className="flex items-center justify-between gap-2">
            <span>{p.email}{p.telegram_name ? ` · ${p.telegram_name}` : ""}{p.linked_at ? ` · since ${p.linked_at.slice(0, 10)}` : ""}</span>
            <Button size="sm" variant="ghost" className="h-6 text-[11px]" onClick={() => unlink(p.email)}>Unlink</Button>
          </div>
        ))}
        {data.buttons_on && data.people.length === 0 && <p>Nobody is linked yet, so nobody can press the buttons.</p>}
      </CardContent>
    </Card>
  );
}
