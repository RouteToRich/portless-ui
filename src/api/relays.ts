/** Staff relays for what a supplier or provider said outside e-mail (phone, WhatsApp,
 * portal), plus the deal's cost sheet / market check / packing and the radar's lane freight
 * and profit accuracy (review board B-18). Every relay is recorded with the person in the
 * audit log on the backend. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type { ApprovalRecord } from "./types";

export type QcProviderStatus = "REQUESTED" | "CONFIRMED" | "INSPECTED" | "REPORT_ISSUED" | "CANCELLED";

/** Several products in one order (order_lines.py). */
export interface OrderLineInput {
  product: string; hs_code: string; quantity_mt: number; buyer_price: number; supplier_price: number;
  quality?: string | null; packing?: string | null;
}
export interface OrderLineView extends OrderLineInput {
  line_no: number; sell: number; buy: number; amount: number; cost: number; margin_usd: number; margin_pct: number;
  loses_money: boolean; loaded_mt: number | null;
}
export interface OrderLinesView {
  deal_id: string; lines: OrderLineView[]; can_edit: boolean; why_not: string | null; quantity_mt?: number;
  total_sell?: number; total_buy?: number; average_sell?: number; average_buy?: number; costs_known?: boolean; invoiced?: boolean;
}

export interface CostSheetLine {
  key: string;
  label: string;
  usd_per_mt: number;
  pct_of_price: number;
  paid_by: string;
  source: string;
  note: string;
}
export interface CostSheet {
  quantity_mt: number;
  market: string | null;
  supplier_price_basis: string;
  lines: CostSheetLine[];
  fixed_usd_per_mt: number;
  pct_of_price: number;
  warnings: string[];
  inspection_phases?: number;
  container_choice?: { boxes: Record<string, number>; usd: number; usd_per_mt: number | null; fill_pct: number;
    fill_suggestion_mt: number; usd_per_mt_if_filled?: number | null; quoted: string[]; estimated: string[] };
  container_plan?: { containers_20: number; containers_40: number; capacity_mt: number; fill_pct: number;
    spare_mt: number; fill_suggestion_mt: number };
  supplier_price_usd_per_mt: number | null;
  margin_floor_pct: number | null;
  min_buyer_price_usd_per_mt: number | null;
  agreed_price_usd_per_mt: number | null;
  net_margin_at_agreed_pct: number | null;
}
export interface MarketCheck { verdict: string; summary: string; reasons: string[]; risks: string[] }
export interface PackingView {
  description: string | null;
  special: boolean;
  surcharge_usd_per_mt: number;
  in_supplier_price: boolean;
  qc_checks: string[];
}
export interface LaneRate {
  market: string;
  container_type: string;
  origin_port: string;
  usd_per_container: number;
  container_mt: number;
  usd_per_mt: number;
  provider: string;
  quoted_at: string | null;
  note: string | null;
}
export interface AccuracyRow {
  deal_id: string; hs_code: string; market: string;
  estimated_margin_usd: number; realised_margin_usd: number; ratio: number;
}
export interface Accuracy {
  rows: AccuracyRow[];
  by_hs: Record<string, { deals: number; median_ratio: number }>;
  overall: { deals: number; median_ratio: number } | null;
}

export interface ReorderDue {
  deal_id: string; buyer: string | null; hs_code: string; market: string; orders: number;
  usual_gap_days: number; next_order_due: string; overdue_days: number;
}

export interface DgftStatus { loaded: boolean; count: number; loaded_at: string | null; loaded_by: string | null;
  age_days: number | null; stale: boolean }
export interface ExportCertificates {
  required: { kind: string; label: string; certificate: { number: string; issued_on: string | null; issuer: string | null;
    valid_until?: string | null; not_needed?: string | null } | null }[];
  missing: string[]; enforced: boolean; after_booking?: string[];
}
/** How the bill of lading reaches the buyer; wait_for = why it may not be handed over yet. */
export interface BillOfLading {
  number: string | null; booked: boolean; eta: string | null; wait_for: string[];
  handover: { form: "original" | "telex_release" | "sea_waybill"; sent_on: string; courier: string | null; tracking: string | null;
    received_on: string | null } | null;
}
/** Cargo insurance of a shipment (backend shared/orchestration/cargo_cover.py). */
export interface CargoInsurance {
  declaration?: { certificate_no: string; insurer: string | null; sum_insured_usd: number | null; premium_usd?: number | null };
  cover?: { channel: string; status: "declared" | "pending" | "waiting" | "failed" | "buying" | "insured"; booking_id?: string;
    premium_usd?: number; limit_usd?: number; can_accept?: boolean; problem?: string | null };
  arrangement: { needed: boolean; channel: string; not_ready: string | null; todo: string | null; sum_insured_usd: number | null };
}
export interface IndiaLists { current: boolean;
  lists: { key: string; label: string; count: number; read_at: string | null; problem: string | null }[] }
export interface RealisationRow { shipping_bill_number: string | null; shipping_bill_date: string | null; currency: string;
  invoice_value: number; realised: number; outstanding: number; deadline: string | null; days_left: number | null;
  status: string; filed_by: string; deal_id?: string }

export interface ResumeResult { status_before: string; status: string; waiting_for: string[]; detail: string;
  failed_actions: { approval_id: string; action: string; error: string | null }[] }
export interface Registration { kind: string; number: string; expires_on: string | null }

/** Space on a ship, reserved before the goods are loaded (backend services/shield_link/space.py). */
export interface ShipSpace {
  held: boolean; carrier: string; booking_reference: string | null; booking_status: string | null; vessel: string | null;
  voyage: string | null; etd: string | null; eta: string | null; given_back: string | null; tell_carrier: boolean; cancel_fee_usd: number | null;
}

export const RelaysApi = {
  resume: (dealId: string) => api.post<ResumeResult>(`/deals/${dealId}/resume`, {}).then((r) => r.data),
  retryApproval: (approvalId: string) =>
    api.post<ApprovalRecord>(`/hitl-approval/approvals/${approvalId}/retry`, {}).then((r) => r.data),
  acceptPi: (piId: string, acceptedBy: string, notes: string) =>
    api.post(`/dealmaker/pi/${piId}/accept`, { accepted_by: acceptedBy, notes }).then((r) => r.data),
  pasteEmail: (body: { from_address: string; subject: string; body_text: string; party: string; negotiation_id?: string }) =>
    api.post("/email-processor/inbound/manual", body).then((r) => r.data),
  escrowProvider: (dealId: string, provider: string, reason: string) =>
    api.put(`/deals/${dealId}/escrow-provider`, { provider, reason }).then((r) => r.data),
  buyerPermit: (dealId: string, body: { name: string; number: string; valid_until?: string }) =>
    api.put(`/deals/${dealId}/buyer-permits`, body).then((r) => r.data),
  manualFreight: (dealId: string, body: { carrier: string; booking_reference: string; vessel?: string; voyage?: string;
    etd?: string; eta?: string; bill_of_lading?: string; container_numbers: string[]; cost_usd?: number; evidence: string }) =>
    api.post(`/shield-link/deals/${dealId}/freight/manual`, body).then((r) => r.data),
  shipSpace: (dealId: string) => api.get<{ space: ShipSpace | null }>(`/shield-link/deals/${dealId}/space`).then((r) => r.data.space),
  reserveSpace: (dealId: string, body: { carrier: string; booking_reference: string; vessel?: string; voyage?: string; etd?: string;
    eta?: string; cost_usd?: number; evidence: string }) => api.post(`/shield-link/deals/${dealId}/space`, body).then((r) => r.data),
  cancelSpace: (dealId: string, body: { reason: string; fee_usd?: number }) =>
    api.post(`/shield-link/deals/${dealId}/space/cancel`, body).then((r) => r.data),
  spaceFee: (dealId: string, body: { fee_usd: number; evidence: string }) =>
    api.post(`/shield-link/deals/${dealId}/space/fee`, body).then((r) => r.data),
  recordPayout: (payoutId: string, body: { outcome: string; reference: string; reason: string }) =>
    api.post(`/escrow-guard/payouts/${payoutId}/record`, body).then((r) => r.data),
  clearHold: (dealId: string, code: string, reason: string, evidenceRef?: string) =>
    api.post(`/deals/${dealId}/compliance/holds/${code}/clear`, { reason, evidence_ref: evidenceRef }).then((r) => r.data),
  registrations: () => api.get<{ held: Record<string, Registration>; kinds: string[] }>("/deals/compliance/registrations").then((r) => r.data),
  putRegistration: (kind: string, number: string, expiresOn?: string) =>
    api.put(`/deals/compliance/registrations/${kind}`, { number, expires_on: expiresOn ?? null }).then((r) => r.data),
  supplierDocument: (id: string, body: { kind: string; filename: string; content_b64: string; mime_type: string }) =>
    api.post(`/trade-min/suppliers/${encodeURIComponent(id)}/documents`, body).then((r) => r.data),
  bankVerified: (id: string, docId: string, note: string) =>
    api.post(`/trade-min/suppliers/${encodeURIComponent(id)}/bank-verified`, { doc_id: docId, note }).then((r) => r.data),
  confirmOrder: (dealId: string, reason: string) =>
    api.post(`/deals/${dealId}/supplier-commitment/confirm`, { reason }).then((r) => r.data),
  nextSupplier: (dealId: string, reason: string) =>
    api.post(`/deals/${dealId}/supplier-commitment/next`, { reason }).then((r) => r.data),
  poAck: (dealId: string, reason: string) =>
    api.post(`/deals/${dealId}/supplier-commitment/po-ack`, { reason }).then((r) => r.data),
  readyDate: (dealId: string, body: { ready_date: string; produced_pct?: number; packed_pct?: number; note?: string }) =>
    api.post(`/shield-link/deals/${dealId}/qc-readiness`, body).then((r) => r.data),
  facilityAddress: (dealId: string, address: string) =>
    api.patch(`/deals/${dealId}/parties/supplier`, { address }).then((r) => r.data),
  qcStatus: (ref: string, body: { status: QcProviderStatus; result?: "PASS" | "FAIL"; inspection_date?: string;
    report_url?: string; notes?: string }) => api.post(`/shield-link/qc/${ref}/status`, body).then((r) => r.data),
  qcPoll: (dealId: string) => api.post(`/shield-link/deals/${dealId}/qc/poll`, {}).then((r) => r.data),
  qcReschedule: (tpoId: string, body: { inspection_date: string; reason: string }) =>
    api.post(`/shield-link/qc/${tpoId}/reschedule`, body).then((r) => r.data),
  providerConfirmed: (escrowId: string, trancheId: string, body: { provider_ref: string; reason: string }) =>
    api.post(`/escrow-guard/escrows/${escrowId}/tranches/${trancheId}/provider-confirmed`, body).then((r) => r.data),
  costSheet: (dealId: string) => api.get<CostSheet>(`/deals/${dealId}/cost-sheet`).then((r) => r.data)
    .catch((e) => { if (e?.response?.status === 404) return null; throw e; }),
  marketCheck: (dealId: string) => api.get<MarketCheck>(`/deals/${dealId}/market-check`).then((r) => r.data)
    .catch((e) => { if (e?.response?.status === 404) return null; throw e; }),
  packing: (dealId: string) => api.get<PackingView>(`/deals/${dealId}/packing`).then((r) => r.data),
  setPacking: (dealId: string, text: string) => api.put(`/deals/${dealId}/packing`, { text }).then((r) => r.data),
  freightLanes: () => api.get<LaneRate[]>("/trade-min/freight-lanes").then((r) => r.data),
  putFreightLane: (body: { market: string; container_type: string; usd_per_container: number; container_mt?: number; note?: string }) =>
    api.put("/trade-min/freight-lanes", body).then((r) => r.data),
  accuracy: () => api.get<Accuracy>("/trade-min/profit/accuracy").then((r) => r.data),
  reorder: (dealId: string, quantityMt?: number) =>
    api.post<{ deal_id: string }>(`/deals/${dealId}/reorder`, quantityMt ? { quantity_mt: quantityMt } : {}).then((r) => r.data),
  reordersDue: () => api.get<ReorderDue[]>("/deals/reorders/due").then((r) => r.data),
  dgftStatus: () => api.get<DgftStatus>("/deals/compliance/dgft-denied").then((r) => r.data),
  dgftLookup: (iec: string, denied: boolean, note?: string) =>
    api.put(`/deals/compliance/dgft-denied/${encodeURIComponent(iec)}`, { denied, note: note || null }).then((r) => r.data),
  indiaLists: () => api.get<IndiaLists>("/deals/compliance/india-lists").then((r) => r.data),
  readIndiaLists: () => api.post<IndiaLists>("/deals/compliance/india-lists/read", {}).then((r) => r.data),
  billOfLading: (dealId: string) => api.get<BillOfLading>(`/deals/${dealId}/bill-of-lading`).then((r) => r.data),
  handOverBill: (dealId: string, body: { form: string; sent_on: string; courier?: string; tracking?: string }) =>
    api.post<BillOfLading>(`/deals/${dealId}/bill-of-lading/handover`, body).then((r) => r.data),
  billReceived: (dealId: string, received_on: string) =>
    api.post<BillOfLading>(`/deals/${dealId}/bill-of-lading/received`, { received_on }).then((r) => r.data),
  dgftLoad: (csv: string) => api.put("/deals/compliance/dgft-denied", { csv }).then((r) => r.data),
  manualCustoms: (dealId: string, body: { shipping_bill_number: string; shipping_bill_date: string;
    let_export_order_date?: string; port?: string; evidence?: string }) =>
    api.post(`/shield-link/deals/${dealId}/customs/manual`, body).then((r) => r.data),
  acceptExposure: (dealId: string, reason: string) =>
    api.post(`/deals/${dealId}/exposure/accept`, { reason }).then((r) => r.data),
  exportCertificates: (dealId: string) =>
    api.get<ExportCertificates>(`/deals/${dealId}/export-certificates`).then((r) => r.data),
  recordCertificate: (dealId: string, body: { kind: string; number?: string; issued_on?: string;
    valid_until?: string; not_needed?: string; issuer?: string; evidence?: string }) =>
    api.post<ExportCertificates>(`/deals/${dealId}/export-certificates`, body).then((r) => r.data),
  insurance: (dealId: string) => api.get<CargoInsurance>(`/deals/${dealId}/insurance`).then((r) => r.data),
  arrangeInsurance: (dealId: string, maxPremiumUsd?: number) =>
    api.post<NonNullable<CargoInsurance["cover"]>>(`/deals/${dealId}/insurance/arrange`, { max_premium_usd: maxPremiumUsd }).then((r) => r.data),
  declareInsurance: (dealId: string, body: { certificate_no: string; insurer?: string; sum_insured_usd?: number; premium_usd?: number }) =>
    api.post(`/deals/${dealId}/insurance/declaration`, body).then((r) => r.data),
  insuranceCertificate: (dealId: string) =>
    api.get(`/deals/${dealId}/insurance/certificate`, { responseType: "blob" }).then((r) => r.data as Blob),
  realisation: (dealId: string) =>
    api.get<{ shipping_bills: RealisationRow[] }>(`/deals/${dealId}/realisation`).then((r) => r.data),
  realisationOpen: () => api.get<RealisationRow[]>("/deals/realisation/open").then((r) => r.data),
  orderLines: (dealId: string) => api.get<OrderLinesView>(`/deals/${dealId}/lines`).then((r) => r.data),
  putOrderLines: (dealId: string, lines: OrderLineInput[]) => api.put<OrderLinesView>(`/deals/${dealId}/lines`, { lines }).then((r) => r.data),
  readOrderList: (text: string) =>
    api.post<{ lines: { product: string; hs_code: string; quantity_mt: number; price: number | null }[] }>("/deals/order-lines/read", { text }).then((r) => r.data),
  prearranged: (body: Record<string, unknown>) => api.post<{ deal_id: string }>("/deals/prearranged", body).then((r) => r.data),
};

export const useOrderLines = (dealId: string) => useQuery({ queryKey: ["order-lines", dealId], queryFn: () => RelaysApi.orderLines(dealId) });
export const useCostSheet = (dealId: string) => useQuery({ queryKey: ["cost-sheet", dealId], queryFn: () => RelaysApi.costSheet(dealId) });
export const useMarketCheck = (dealId: string) => useQuery({ queryKey: ["market-check", dealId], queryFn: () => RelaysApi.marketCheck(dealId) });
export const usePacking = (dealId: string) => useQuery({ queryKey: ["packing", dealId], queryFn: () => RelaysApi.packing(dealId) });
export const useFreightLanes = () => useQuery({ queryKey: ["freight-lanes"], queryFn: RelaysApi.freightLanes });
export const useReordersDue = () => useQuery({ queryKey: ["reorders-due"], queryFn: RelaysApi.reordersDue });
export const useDgftStatus = () => useQuery({ queryKey: ["dgft-status"], queryFn: RelaysApi.dgftStatus });
export const useIndiaLists = () => useQuery({ queryKey: ["india-lists"], queryFn: RelaysApi.indiaLists });
export const useBillOfLading = (dealId: string) =>
  useQuery({ queryKey: ["bill-of-lading", dealId], queryFn: () => RelaysApi.billOfLading(dealId) });
export const useExportCertificates = (dealId: string) =>
  useQuery({ queryKey: ["export-certificates", dealId], queryFn: () => RelaysApi.exportCertificates(dealId) });
export const useCargoInsurance = (dealId: string) =>
  useQuery({ queryKey: ["cargo-insurance", dealId], queryFn: () => RelaysApi.insurance(dealId) });
export const useRealisation = (dealId: string) =>
  useQuery({ queryKey: ["realisation", dealId], queryFn: () => RelaysApi.realisation(dealId) });
export const useRealisationOpen = () => useQuery({ queryKey: ["realisation-open"], queryFn: RelaysApi.realisationOpen });
export const useAccuracy = () => useQuery({ queryKey: ["profit-accuracy"], queryFn: RelaysApi.accuracy });

/** After a relay: everything on the deal page that may have moved. */
export function useRelayRefresh(dealId: string) {
  const qc = useQueryClient();
  return () => {
    for (const key of ["deal", "supplier-commitment", "qc-records", "escrow-hold", "escrow-ledger", "approvals",
      "packing", "cost-sheet", "order-lines", "deal-timeline", "deal-compliance", "dealmaker-documents", "shipment", "export-certificates", "bill-of-lading", "cargo-insurance", "realisation", "ship-space"]) {
      qc.invalidateQueries({ queryKey: [key, dealId] });
    }
    qc.invalidateQueries({ queryKey: ["approvals"] });
  };
}

export function usePutFreightLane() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: RelaysApi.putFreightLane,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["freight-lanes"] }),
  });
}
