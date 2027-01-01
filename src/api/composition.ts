import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";

/** One buyer with one to several suppliers (backend: shared/orchestration/composition.py). */
export interface LegPlan {
  supplier_id: string; company_name: string; quantity_mt: number; price_usd_per_mt: number;
  offered_mt?: number | null; moq_mt?: number | null; incoterm?: string; port?: string | null;
  ready_by?: string | null; valid_until?: string | null; verified?: boolean | null;
  cost_usd_per_mt: number; margin_usd: number; margin_pct: number;
}
export interface Combination {
  buyer_id: string; buyer_name: string; buyer_price_usd_per_mt: number; incoterm: string;
  destination_port?: string | null; buyer_quantity_mt: number; shipment_by?: string | null; quantity_mt: number;
  legs: LegPlan[]; revenue_usd: number; cost_usd: number; margin_usd: number; margin_pct: number;
  probability: number; expected_margin_usd: number; earliest_validity?: string | null; freight_plan?: string;
  risks?: string[]; notes?: string[];
}
export interface FirmOffer {
  offer_id: string; side: "buyer" | "supplier"; counterparty_id: string; company_name: string;
  grade?: string | null; quantity_mt?: number | null; min_quantity_mt?: number | null;
  price_usd_per_mt?: number | null; incoterm?: string | null; port?: string | null; date_by?: string | null;
  valid_until?: string | null; verified?: boolean | null; source: string; origin_deal_id?: string | null;
}
export type LegStatus = "proposed" | "requested" | "confirmed" | "declined" | "no_reply" | "replaced" | "cancelled";
export interface SupplierLeg {
  leg_id: string; supplier_id: string; company_name: string; quantity_mt: number; price_usd_per_mt: number;
  status: LegStatus; incoterm?: string | null; port_of_loading?: string | null; ready_date?: string | null;
  po_id?: string | null; po_ack?: string | null; qc_result?: "PASS" | "FAIL" | null; loaded_mt?: number | null;
  /** null = the payouts could not be read. */
  paid_usd?: number | null; paying_usd?: number | null;
  requested_at?: string | null; request_delivered?: boolean | null; replaced_leg_id?: string | null; note?: string | null;
  /** What this supplier offered and the order does not take. */
  rest_mt?: number; rest_deal_id?: string | null; state?: string;
}
/** The cheapest containers per supplier: each fills its own boxes. */
export interface ContainerChoice { leg_id: string; boxes: Record<string, number>; usd: number; usd_per_mt: number | null; fill_pct: number; fill_suggestion_mt?: number }
export interface SupplierContainers { suppliers?: ContainerChoice[]; usd: number }
export interface CompositionResult {
  decision: "close_now" | "wait" | "none"; decision_reason: string; best: Combination | null;
  best_single: Combination | null; alternatives: Combination[]; rejected: string[]; pending_quotes: number;
  expected_gain_usd: number; what_would_change: string[];
}
export interface ThreadBound { min_offer_usd_per_mt?: number | null; max_fob_usd_per_mt?: number | null; basis?: string }
export interface CompositionView {
  enabled: boolean;
  state: { proposed?: { approval_id?: string | null } | null; approved?: { at: string } | null };
  live_offers: FirmOffer[]; result: CompositionResult | null; thread_bounds: Record<string, ThreadBound>;
  legs: SupplierLeg[]; qc: string | null;
}
export interface CompositionSettings {
  enabled: boolean; source: "console" | "environment"; updated_by?: string | null; updated_at?: string | null;
  reason?: string | null; max_suppliers: number; quantity_tolerance_pct: number; require_verified: boolean; min_score: number;
}
export interface FirmOfferInput {
  side: string; counterparty_id: string; price_usd_per_mt: number; quantity_mt?: number; min_quantity_mt?: number;
  port?: string; date_by?: string; valid_until?: string; note?: string;
}

export const CompositionApi = {
  view: (dealId: string) => api.get<CompositionView>(`/deals/${dealId}/composition`).then((r) => r.data),
  settings: () => api.get<CompositionSettings>("/deals/composition/settings").then((r) => r.data),
  turn: (enabled: boolean, reason: string) =>
    api.put<CompositionSettings>("/deals/composition/settings", { enabled, reason }).then((r) => r.data),
  run: (dealId: string) =>
    api.post<{ decision?: string; reason?: string; approval_id?: string; skipped?: string }>(`/deals/${dealId}/composition/run`, {}).then((r) => r.data),
  recordOffer: (dealId: string, body: FirmOfferInput) => api.post(`/deals/${dealId}/firm-offers`, body).then((r) => r.data),
  withdrawOffer: (dealId: string, body: { side: string; counterparty_id: string; reason: string }) =>
    api.post(`/deals/${dealId}/firm-offers/withdraw`, body).then((r) => r.data),
  answer: (dealId: string, legId: string, answer: "confirmed" | "declined", reason: string) =>
    api.post<{ approval_id?: string; replaced?: boolean }>(`/deals/${dealId}/legs/${legId}/answer`, { answer, reason }).then((r) => r.data),
  requestAgain: (dealId: string, legId: string) =>
    api.post<{ sent: boolean }>(`/deals/${dealId}/legs/${legId}/request`, {}).then((r) => r.data),
  poAck: (dealId: string, legId: string, readyDate?: string) =>
    api.post(`/deals/${dealId}/legs/${legId}/po-ack`, { ready_date: readyDate || null }).then((r) => r.data),
  containers: (dealId: string) => api.get<SupplierContainers>(`/deals/${dealId}/containers`).then((r) => r.data),
  sellRest: (dealId: string, legId: string, market?: string) =>
    api.post<{ deal_id: string; buyers: number; introductions: number; quantity_mt: number }>(`/deals/${dealId}/legs/${legId}/sell-rest`, { market: market || null }).then((r) => r.data),
  cancel: (dealId: string, legId: string, reason: string) =>
    api.post(`/deals/${dealId}/legs/${legId}/cancel`, { reason, buyer_consent: true }).then((r) => r.data),
};

/** Under the deal's own key, so every action on the deal page refreshes it. */
export const useComposition = (dealId: string, on: boolean) => useQuery({
  queryKey: ["deal", dealId, "composition"], queryFn: () => CompositionApi.view(dealId), enabled: on, refetchInterval: 120_000,
});
