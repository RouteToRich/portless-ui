import { api } from "@/api/client";

/** The private pages of a deal's buyer and suppliers, and the steps PortLess may take by itself. */

export interface PartyFile { id: string; name: string; mime: string; size: number; sha256: string; by: string; at: string }
export interface PartyPage {
  /** "buyer", "supplier", or "leg-…" when several suppliers share the order. */
  role: string; email: string | null;
  /** false: a supplier that no longer has a part of this order; its files stay readable. */
  current: boolean; link: string | null; opened_at: string | null;
  whatsapp: boolean; whatsapp_error: string | null; files: PartyFile[];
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
  trust: () => api.get<TrustStep[]>("/hitl-approval/trust").then((r) => r.data),
  answerTrust: (action: string, answer: TrustAnswer) =>
    api.post<TrustStep[]>(`/hitl-approval/trust/${action}`, { answer }).then((r) => r.data),
};
