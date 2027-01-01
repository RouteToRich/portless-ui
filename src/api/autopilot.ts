import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";

/** What lets PortLess trade with fewer clicks: limits per deal, standing orders, approvals on
 * Telegram, and the state of each outside provider. */

export interface DealLimits {
  min_margin_pct: number; max_cost_usd: number; max_payment_usd: number | null; pay_new_suppliers: boolean;
  expires_at: string; set_by: string; set_at: string; reason: string;
}
export interface LimitsView {
  limits: DealLimits | null; active: boolean; floor_pct: number;
  /** null while the price, quantity or costs are not known. */
  now: { sell: number; buy: number; quantity_mt: number; cost_usd: number; margin_pct: number } | null;
  two_people_from_usd: number | null;
}
export interface LimitsInput {
  min_margin_pct: number; max_cost_usd: number; max_payment_usd?: number; pay_new_suppliers?: boolean; days?: number; reason: string;
}

export interface StandingOrder {
  order_id: string; source_deal_id: string; buyer: string; supplier: string | null; hs_code: string; market: string;
  quantity_mt: number; every: "week" | "month"; interval: number; next_date: string; end_date: string | null;
  max_orders: number | null; buyer_price_usd: number | null; limits: LimitsInput | null;
  status: "active" | "paused" | "ended"; opened: number;
  runs: { due: string; at: string; deal_id: string | null; problem: string | null }[];
}
export interface StandingOrderInput {
  quantity_mt: number; every: "week" | "month"; interval: number; next_date: string;
  end_date?: string; max_orders?: number; buyer_price_usd?: number; limits?: LimitsInput;
}
export type StandingStep = "pause" | "resume" | "end" | "open-now";

export interface TelegramStatus {
  bot_token_set: boolean; chat_id_set: boolean; public_address_ok: boolean; buttons_on: boolean;
  bot_username: string | null; people: { email: string; telegram_name: string | null; linked_at: string | null }[];
  me_linked: boolean; last_error: string | null; waiting_updates: number;
}

export interface Connection {
  id: string; name: string; gives: string;
  settings: { name: string; where: string; set: boolean; for: "connect" | "use" }[];
  webhook: { address: string | null; secret_name: string | null; secret_set: boolean; called_at: string | null; refused_at: string | null } | null;
  note: string | null; can_test: boolean;
  last_test: { ok: boolean; detail: string; at: string; by: string; seconds: number } | null;
  /** connected: only the sign-in works; proven: a real order, payment or message went through. */
  state: "missing" | "refused" | "connected" | "untested" | "proven";
  working?: boolean; optional?: boolean; test_system?: boolean; used_at?: string | null; problem?: string | null;
}
export interface Connections { public_address: string | null; sandbox: boolean; providers: Connection[] }

export const AutopilotApi = {
  limits: (dealId: string) => api.get<LimitsView>(`/deals/${dealId}/limits`).then((r) => r.data),
  setLimits: (dealId: string, body: LimitsInput) => api.put<LimitsView>(`/deals/${dealId}/limits`, body).then((r) => r.data),
  endLimits: (dealId: string, reason: string) => api.post<LimitsView>(`/deals/${dealId}/limits/end`, { reason }).then((r) => r.data),
  standingOrders: () => api.get<StandingOrder[]>("/deals/standing-orders").then((r) => r.data),
  createStandingOrder: (dealId: string, body: StandingOrderInput) =>
    api.post<StandingOrder>(`/deals/${dealId}/standing-order`, body).then((r) => r.data),
  stepStandingOrder: (orderId: string, step: StandingStep) =>
    api.post<StandingOrder>(`/deals/standing-orders/${orderId}/${step}`, {}).then((r) => r.data),
  telegram: () => api.get<TelegramStatus>("/hitl-approval/telegram").then((r) => r.data),
  connectTelegram: () => api.post<TelegramStatus>("/hitl-approval/telegram/connect", {}).then((r) => r.data),
  linkTelegram: () => api.post<{ url: string; expires_at: string }>("/hitl-approval/telegram/link", {}).then((r) => r.data),
  unlinkTelegram: (email: string) => api.delete("/hitl-approval/telegram/link", { params: { email } }).then((r) => r.data),
  testTelegram: () => api.post<{ sent: boolean }>("/hitl-approval/telegram/test", {}).then((r) => r.data),
  connections: () => api.get<Connections>("/health/connections").then((r) => r.data),
  testConnection: (id: string) => api.post<Connection>(`/health/connections/${id}/test`, {}).then((r) => r.data),
};

/** Under the deal's own key, so every action on the deal page refreshes it. */
export const useDealLimits = (dealId: string, on = true) =>
  useQuery({ queryKey: ["deal", dealId, "limits"], queryFn: () => AutopilotApi.limits(dealId), enabled: on });
export const useStandingOrders = () => useQuery({ queryKey: ["standing-orders"], queryFn: AutopilotApi.standingOrders });
