import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";

/** Everything that waits for a person, buyers' own requests, and yearly agreements. */

export interface TodayItem {
  id: string; kind: string; title: string; why: string; deal_id: string | null; money_usd: number | null;
  answer: "approve" | "look" | "reply" | "retry" | "do"; suggestion: string;
  /** Console page that settles it. */
  path: string; since: string | null; until: string | null;
}
export interface DailyList { generated_at: string; total: number; to_approve: number; items: TodayItem[]; not_read: string[] }

export interface BuyerRequest {
  request_id: string; status: "new" | "confirmed" | "check" | "starting" | "started" | "refused"; company: string; country: string;
  product: string; hs_code: string | null; details: string; quantity_mt: number; port: string; when: string; target_price: number | null;
  name: string; email: string; phone: string; website: string; reasons: string[]; mail_sent: boolean; deal_id: string | null; created_at: string;
}
export interface BuyerRequests { page: string | null; requests: BuyerRequest[] }

export interface AgreementInput {
  quantity_mt: number; every: "week" | "month"; interval: number; start: string; end: string; rule: "fixed" | "indexed"; base_price_usd: number;
  index?: "mandi" | "named"; index_name?: string; index_value?: number; share_pct?: number; floor_usd?: number; ceiling_usd?: number;
}
export interface Agreement extends AgreementInput {
  contract_id: string; deal_id: string; buyer: string; buyer_email: string; hs_code: string; market: string;
  status: "draft" | "sent" | "accepted" | "ended" | "withdrawn"; accepted_by: string | null; accepted_at: string | null; sent_at: string | null;
  problem: string | null; price_now_usd: number | null; price_basis: string; index_label: string | null;
  /** The document has gaps, so it cannot be sent. */
  misses_facts: boolean; delivered?: boolean | null;
}

export const TodayApi = {
  list: () => api.get<DailyList>("/hitl-approval/daily-list").then((r) => r.data),
  requests: () => api.get<BuyerRequests>("/portal/requests").then((r) => r.data),
  startRequest: (id: string, hs_code?: string) =>
    api.post<{ deal_id: string }>(`/portal/requests/${id}/start`, hs_code ? { hs_code } : {}).then((r) => r.data),
  refuseRequest: (id: string, reason: string) => api.post(`/portal/requests/${id}/refuse`, { reason }).then((r) => r.data),
  agreements: (dealId?: string) =>
    api.get<Agreement[]>("/deals/agreements", { params: dealId ? { deal_id: dealId } : {} }).then((r) => r.data),
  createAgreement: (dealId: string, body: AgreementInput) => api.post<Agreement>(`/deals/${dealId}/agreement`, body).then((r) => r.data),
  agreementDocument: (id: string) =>
    api.get(`/deals/agreements/${id}/document`, { responseType: "blob" }).then((r) => r.data as Blob),
  indexValue: (id: string, value: number, on: string) =>
    api.post<Agreement>(`/deals/agreements/${id}/index-value`, { value, on }).then((r) => r.data),
  stepAgreement: (id: string, step: "send" | "end") => api.post<Agreement>(`/deals/agreements/${id}/${step}`, {}).then((r) => r.data),
};

export const useDailyList = () => useQuery({ queryKey: ["daily-list"], queryFn: TodayApi.list, refetchInterval: 60000 });
export const useBuyerRequests = () => useQuery({ queryKey: ["buyer-requests"], queryFn: TodayApi.requests });
export const useAgreements = (dealId?: string) =>
  useQuery({ queryKey: ["agreements", dealId ?? "all"], queryFn: () => TodayApi.agreements(dealId) });
