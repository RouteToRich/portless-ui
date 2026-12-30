import { api } from "@/api/client";

/** The private pages of a deal's buyer, suppliers, customs agent and forwarders, and the steps PortLess may take by itself. */

export interface PartyFile {
  id: string; name: string; mime: string; size: number; sha256: string; by: string; at: string; via: "page" | "e-mail";
  /** Compared with the order: fits, differs, look (a person has to read it) or photo. */
  status: "fits" | "differs" | "look" | "photo" | null; kind: string | null; why: string | null; differences: string[];
  /** Still waits for a corrected file or for us. */
  open: boolean; settled_by: string | null; asked_at: string | null;
}
export interface ForwarderQuote { total_usd: number | null; valid_until: string | null; transit_days: number | null; free_days: number | null; chosen: boolean; can_choose: boolean }
export interface PartyPage {
  /** "buyer", "supplier", "customs", "freight-…", or "leg-…" when several suppliers share the order. */
  role: string; email: string | null;
  /** false: a supplier that no longer has a part of this order; its files stay readable. */
  current: boolean; link: string | null; opened_at: string | null;
  whatsapp: boolean; whatsapp_error: string | null; files: PartyFile[];
  name: string | null; lang: string | null; quote: ForwarderQuote | null;
}
export interface PartyPages { public_address_ok: boolean; whatsapp_on: boolean; pages: PartyPage[] }

export interface TrustStep {
  action: string; label: string; by_itself: boolean; approvals: number; deals: number; needed: number; deals_needed: number;
  ready: boolean; answer: "yes" | "no" | "taken_back" | null; answered_by: string | null; answered_at: string | null; note: string | null;
}
export type TrustAnswer = "yes" | "no" | "take_back";

export const PortalApi = {
  pages: (dealId: string) => api.get<PartyPages>(`/portal/deals/${dealId}`).then((r) => r.data),
  newLink: (dealId: string, role: string) =>
    api.post<{ role: string; link: string | null }>(`/portal/deals/${dealId}/${role}/new-link`, {}).then((r) => r.data),
  file: (dealId: string, role: string, fileId: string) =>
    api.get(`/portal/deals/${dealId}/${role}/files/${fileId}`, { responseType: "blob" }).then((r) => r.data as Blob),
  settleFile: (dealId: string, role: string, fileId: string) =>
    api.post(`/portal/deals/${dealId}/${role}/files/${fileId}/settle`, {}).then((r) => r.data),
  askCorrection: (dealId: string, role: string, fileId: string) =>
    api.post<{ sent: boolean; to: string }>(`/portal/deals/${dealId}/${role}/files/${fileId}/ask-correction`, {}).then((r) => r.data),
  chooseForwarder: (dealId: string, forwarderId: string) =>
    api.post<{ total_usd: number; delivered?: boolean }>(`/portal/deals/${dealId}/forwarders/${forwarderId}/choose`, {}).then((r) => r.data),
  trust: () => api.get<TrustStep[]>("/hitl-approval/trust").then((r) => r.data),
  answerTrust: (action: string, answer: TrustAnswer) =>
    api.post<TrustStep[]>(`/hitl-approval/trust/${action}`, { answer }).then((r) => r.data),
};
