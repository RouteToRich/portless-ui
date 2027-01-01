import { api, authApi } from "./client";
import type {
  DealProfit,
  AutomationCaseDetail,
  CustomsImportReport,
  AutomationCaseRow,
  AutomationStatus,
  KillSwitchState,
  ComplianceCheck,
  ComplianceRecord,
  LoadingRecord,
  LoadingRecordRequest,
  ApprovalRecord,
  AutonomyLevel,
  BuyerCandidate,
  CatalogueView,
  Counterparty,
  ValidationStatus,
  CreateDealRequest,
  Deal,
  DealException,
  DealJournal,
  DealLedger,
  DealTimeline,
  DealCorrespondenceLog,
  DigestSendResult,
  OperatorDigest,
  ProductLine,
  QuoteRecord,
  MatchBoard,
  BuyerRequirement,
  SupplierOffer,
  RecordMilestoneRequest,
  RfqRecord,
  TrackingPollResult,
  ShipmentView,
  InspectionType,
  DealmakerDealDocuments,
  DocumentRecord,
  DownstreamHealth,
  EmailHistoryRecord,
  EnrichmentResult,
  AcceptanceRequest,
  EscrowRecord,
  FreightRecord,
  MatchScore,
  NegotiationEmailThread,
  NegotiationResponse,
  NegotiationRound,
  NegotiationSession,
  AuthUser,
  Opportunity,
  ProfitInputsState,
  ExportIncentive,
  ScanReport,
  ProspectSummary,
  CounterpartyProfile,
  DirectorySummary,
  DirectoryPage,
  Organization,
  QcRecord,
  ReadinessReport,
  ResolveApprovalRequest,
  TokenResponse,
  TradeSourcesResponse,
  UpdatePartyRequest,
  RunRoundRequest,
} from "./types";

// Thin wrappers around the backend (through the gateway at /api/*) and auth-service (/auth/*).

// Sign-in, sign-up and sign-out are auth-service's, through the gateway's
// /auth/* (authApi). `account_id` names PortLess's app account, so a user is
// resolved IN this application (see config/accounts.ts).
export const AuthApi = {
  register: (payload: { email: string; name: string; password: string; account_id: string }) =>
    authApi.post<TokenResponse>("/auth/register", payload).then((r) => r.data),
  login: (payload: { email: string; password: string; account_id: string }) =>
    authApi.post<TokenResponse>("/auth/login", payload).then((r) => r.data),
  // Revokes the token at auth-service. The backend may keep honouring it for
  // up to its token-check cache (60 s); the UI drops it immediately.
  logout: () => authApi.post<void>("/auth/logout").then(() => undefined),
  // The caller as PortLess sees them: organization + Portless-staff flag,
  // which auth-service knows nothing about (backend /identity/me).
  me: () => api.get<AuthUser>("/identity/me").then((r) => r.data),
};

// Organizations admin — Portless platform staff only (403 for everyone else).
export const OrganizationsApi = {
  list: () => api.get<Organization[]>("/identity/organizations").then((r) => r.data),
  create: (name: string) =>
    api.post<Organization>("/identity/organizations", { name }).then((r) => r.data),
  listUsers: () => api.get<AuthUser[]>("/identity/users").then((r) => r.data),
  assignUserOrg: (userId: string, orgId: string) =>
    api
      .patch<AuthUser>(`/identity/users/${userId}/organization`, { org_id: orgId })
      .then((r) => r.data),
};

export const HealthApi = {
  gateway: () => api.get<{ status: string; service: string; test_system?: boolean }>("/health").then((r) => r.data),
  downstream: () => api.get<DownstreamHealth>("/health/downstream").then((r) => r.data),
  // Production readiness gate (shared/readiness.py): every stub / fallback the
  // pipeline is currently running on, ok / warn / fail per check.
  readiness: () => api.get<ReadinessReport>("/health/readiness").then((r) => r.data),
};

// Prospect match board: buyer requirements × supplier offers, scored.
export const MatchApi2 = {
  board: (dealId: string) => api.get<MatchBoard>(`/deals/${dealId}/match-board`).then((r) => r.data),
  // Every open prospect: worth, whose move, next moves (shared/orchestration/prospect_desk.py).
  desk: () => api.get<ProspectSummary[]>("/deals/prospects/desk", { timeout: 60_000 }).then((r) => r.data),
  // Park (no reminders, record kept) / unpark / drop (CANCELLED with the reason) a prospect.
  park: (dealId: string, reason: string, until?: string) =>
    api.post(`/deals/${dealId}/prospect/park`, { reason, until: until || null }).then((r) => r.data),
  unpark: (dealId: string) => api.post(`/deals/${dealId}/prospect/unpark`).then((r) => r.data),
  // Re-send now every outreach / RFQ e-mail that failed in transport (tries left).
  retrySends: (dealId: string) => api.post<Record<string, number>>(`/deals/${dealId}/retry-sends`).then((r) => r.data),
  drop: (dealId: string, reason: string) => api.post(`/deals/${dealId}/prospect/drop`, { reason }).then((r) => r.data),
  evaluate: (dealId: string) => api.post(`/deals/${dealId}/match/evaluate`).then((r) => r.data),
  // Ask the other quoted suppliers to match or beat the best quote (opens a SEND_BEST_AND_FINAL gate).
  bestAndFinal: (dealId: string) => api.post<{ approval_id: string }>(`/deals/${dealId}/match/best-and-final`).then((r) => r.data),
  indicativeOffer: (dealId: string, candidateId: string, offerId: string) =>
    api.post<{ approval_id: string }>(`/deals/${dealId}/match/indicative-offer`, { candidate_id: candidateId, offer_id: offerId })
      .then((r) => r.data),
  confirm: (dealId: string, candidateId: string, offerId: string) =>
    api.post<{ approval_id: string }>(`/deals/${dealId}/match/confirm`, { candidate_id: candidateId, offer_id: offerId })
      .then((r) => r.data),
  setRequirement: (dealId: string, candidateId: string, req: BuyerRequirement) =>
    api.put(`/deals/${dealId}/buyer-candidates/${candidateId}/requirement`, req).then((r) => r.data),
  addOffer: (dealId: string, offer: SupplierOffer) =>
    api.post(`/deals/${dealId}/supplier-offers`, offer).then((r) => r.data),
};

// Knowledge-service (RAG) notes + the outcome feedback loop.
export const LearningApi = {
  learning: () => api.get<{ evidence: Record<string, unknown>; offer_pricing: unknown;
                            track_records: Record<string, unknown>; recent: unknown[] }>("/hitl-approval/learning")
    .then((r) => r.data),
  addNote: (note: { subject_type: string; subject_id: string; text: string; author?: string | null }) =>
    api.post<{ queued: boolean }>("/trade-min/knowledge/notes", note).then((r) => r.data),
  search: (q: string) =>
    api.get<{ enabled: boolean; results: { text: string; metadata: Record<string, string>; graph_fact: boolean }[] }>(
      "/trade-min/knowledge/search", { params: { q } }).then((r) => r.data),
};

// Supplier side of a prospect: the RFQs sent and the quotes back.
export const SourcingApi = {
  rfqs: (dealId: string) => api.get<RfqRecord[]>(`/sourcing/deals/${dealId}/rfqs`).then((r) => r.data),
  quotes: (dealId: string) => api.get<QuoteRecord[]>(`/sourcing/deals/${dealId}/quotes`).then((r) => r.data),
};

export interface BoardSupplier { name: string; quantity_mt: number; state: string; problem: boolean }

export const DealsApi = {
  /** Scans → prospects → interested → matched → PI → paid (counts, conversion, median days, cost). */
  funnel: (days = 90) => api.get<{
    days: number; steps: { step: string; count: number; conversion_pct: number | null; median_days: number | null }[];
    cost: { apify_scan_usd: number; emails_sent: number; apify_usd_per_paid_deal: number | null };
    biggest_drop: { step: string; conversion_pct: number } | null;
  }>("/deals/funnel", { params: { days } }).then((r) => r.data),
  /** Concession steps from our last offer to the walk-away price when the buyer counters. */
  concessionLadder: (dealId: string) => api.get<{
    ask: number; walk_away: number; counter?: number | null; stop: number; note: string; margin_floor_pct: number;
    steps: { move: number; price: number; concede_usd: number }[];
  }>(`/deals/${dealId}/concession-ladder`).then((r) => r.data),
  /** Buy price, sell price and profit per deal (firm from PI / PO / settlement, else estimates). */
  boardMoney: () => api.get<Record<string, {
    sell_usd_per_mt?: number | null; sell_basis: string; buy_usd_per_mt?: number | null; buy_basis: string;
    quantity_mt?: number | null; profit_usd?: number | null; profit_basis: string;
    /** Filled for an order with several suppliers. */
    suppliers?: BoardSupplier[];
  }>>("/deals/board/money").then((r) => r.data),
  /** Supplier commitment: firm order request, PO acknowledgement, goods-ready date, facility address wait. */
  supplierCommitment: (dealId: string) =>
    api.get<{ status?: string; facility_address_status?: string | null; facility_address_asked_at?: string | null }>(
      `/deals/${dealId}/supplier-commitment`).then((r) => r.data),
  /** USD/INR the console shows beside USD supplier prices (source live / fallback). */
  usdInr: () => api.get<{ currency: string; rate: number | null; source: string }>("/deals/fx/usd-inr").then((r) => r.data),
  list: (status?: string) =>
    api.get<Deal[]>("/deals", { params: status ? { status } : undefined }).then((r) => r.data),
  get: (dealId: string) => api.get<Deal>(`/deals/${dealId}`).then((r) => r.data),
  create: (payload: CreateDealRequest) => api.post<Deal>("/deals", payload).then((r) => r.data),
  updateStatus: (dealId: string, targetStatus: string, reason?: string) =>
    api
      .patch<Deal>(`/deals/${dealId}/status`, { target_status: targetStatus, reason })
      .then((r) => r.data),
  // Operator correction of a counterparty (stamped contact_source="operator",
  // never overwritten by a later actor run).
  updateParty: (dealId: string, role: "buyer" | "supplier", payload: UpdatePartyRequest) =>
    api.patch<Deal>(`/deals/${dealId}/parties/${role}`, payload).then((r) => r.data),
  // Identify + verify the parties on the PortLess Apify actors (contact finder,
  // e-mail check, OFAC/UN/EU/UK sanctions + LEI + VIES screening).
  enrich: (dealId: string, opts?: { screen?: boolean; contacts?: boolean }) =>
    api
      .post<EnrichmentResult>(`/deals/${dealId}/enrich`, undefined, {
        params: { screen: opts?.screen ?? true, contacts: opts?.contacts ?? true },
      })
      .then((r) => r.data),
  // Sale − supplier = spread − PortLess costs = profit.
  profit: (dealId: string) =>
    api.get<DealProfit>(`/deals/${dealId}/profit`).then((r) => r.data),
  // Trade compliance: trade / payer / shipment checks, loading + seal, open holds.
  compliance: (dealId: string) =>
    api.get<ComplianceRecord>(`/deals/${dealId}/compliance`).then((r) => r.data),
  complianceCheck: (dealId: string) =>
    api.post<ComplianceCheck>(`/deals/${dealId}/compliance/check`).then((r) => r.data),
  // Every dated fact of the deal from every service, merged and sorted.
  timeline: (dealId: string) =>
    api.get<DealTimeline>(`/deals/${dealId}/timeline`).then((r) => r.data),
  // Every e-mail to / from the buyer and the supplier with its delivery outcome.
  notifications: (dealId: string) =>
    api.get<DealCorrespondenceLog>(`/deals/${dealId}/notifications`).then((r) => r.data),
  // Hand-over pack (deal, parties, PI/PO, document hashes, orders, ledger +
  // journal, approvals, exceptions, correspondence, timeline, SHA-256).
  evidencePackJson: (dealId: string) =>
    api
      .get<Record<string, unknown>>(`/deals/${dealId}/evidence-pack`, { params: { format: "json" } })
      .then((r) => r.data),
  evidencePackHtml: (dealId: string) =>
    fetchFileBlob(`/deals/${dealId}/evidence-pack?format=html`, "text/html"),
  // Buyer outreach funnel (shared/orchestration/outreach.py).
  addBuyerCandidate: (dealId: string, candidate: BuyerCandidate) =>
    api.post<Deal>(`/deals/${dealId}/buyer-candidates`, candidate).then((r) => r.data),
  startOutreach: (dealId: string) =>
    api
      .post<{ deal_id: string; contacted: number; waiting_for_buyer: boolean }>(
        `/deals/${dealId}/outreach/start`
      )
      .then((r) => r.data),
  skipBuyerCandidate: (dealId: string, candidateId: string) =>
    api
      .post<{ deal_id: string; candidate_id: string; advanced?: number; exhausted?: boolean }>(
        `/deals/${dealId}/buyer-candidates/${candidateId}/skip`
      )
      .then((r) => r.data),
};

export const OpportunitiesApi = {
  // counterparties="verified" → each opportunity lists only the buyers / suppliers that
  // passed the scan-time check (counts of the rest in counterparty_counts).
  list: (counterparties: "verified" | "all" = "verified") =>
    api.get<Opportunity[]>("/trade-min/opportunities", { params: { counterparties } }).then((r) => r.data),
  // Opportunities are marked CONVERTED (not deleted) when a deal is created,
  // so the originating record stays fetchable by id for the deal Overview tab.
  get: (opportunityId: string) =>
    api.get<Opportunity>(`/trade-min/opportunities/${opportunityId}`).then((r) => r.data),
  // Before a deal: fill what can be filled without contacting anyone, score the best pairs again.
  rescore: (opportunityId: string, counterparties: "verified" | "all" = "verified") =>
    api
      .post<Opportunity>(`/trade-min/opportunities/${opportunityId}/rescore`, null, {
        params: { counterparties },
        timeout: 10 * 60 * 1000, // paid Apify runs (contact finder, screening)
      })
      .then((r) => r.data),
  // The real prices behind the profit (export statistics, supplier asking prices, duties, incentives,
  // freight index): a background job of a few minutes, so start it and read its state.
  profitInputs: () => api.get<ProfitInputsState>("/trade-min/profit-inputs").then((r) => r.data),
  refreshProfitInputs: () => api.post<ProfitInputsState>("/trade-min/profit-inputs/refresh").then((r) => r.data),
  incentives: () => api.get<ExportIncentive[]>("/trade-min/incentives").then((r) => r.data),
  putIncentive: ({ hs_code, confirmed_by: _by, ...body }: ExportIncentive) =>
    api.put<ExportIncentive>(`/trade-min/incentives/${hs_code}`, body).then((r) => r.data),
  // A scan runs every product × market corridor with paid Apify runs — minutes,
  // not seconds — so it gets its own 15-minute limit instead of the 2-minute default.
  scan: (payload: {
    hs_codes?: string[];
    target_markets?: string[];
    worldwide_search?: boolean;
    product_names?: Record<string, string>;
  }) => api.post<Opportunity[]>("/trade-min/scan", payload, { timeout: 15 * 60 * 1000 }).then((r) => r.data),
  // Record the export policy of an HS code checked against ITC-HS Schedule 2 (staff).
  confirmHsPolicy: (hs: string, status: HsPolicyStatus, note: string, licenceRef?: string) =>
    api.put(`/deals/compliance/hs-policy/${hs}`, { status, note, licence_ref: licenceRef ?? null }).then((r) => r.data),
  // What the last scan did per product × market, with the reason a corridor was dropped.
  scanReport: () => api.get<ScanReport | null>("/trade-min/scan/report").then((r) => r.data),
  // The HS code picker: codes matching a code prefix or product words, with names.
  hsSearch: (q: string) =>
    api
      .get<{ results: { code: string; name: string | null; description: string | null; search_name?: string | null }[] }>("/trade-min/hs-search", {
        params: { q, limit: 20 },
      })
      .then((r) => r.data.results),
  // Which demand / buyer / seller / enrichment sources the scanner can reach
  // (live / stub / open) — incl. the PortLess-owned Apify actors.
  sources: () => api.get<TradeSourcesResponse>("/trade-min/sources").then((r) => r.data),
};

export interface CounterpartyFilters {
  hs_code?: string;
  market?: string;
  /** ISO-2 country of the company itself — "IN" lists Indian suppliers only. */
  country?: string;
  q?: string;
  limit?: number;
  /** Scan-time check result; omit for every record. */
  validation?: ValidationStatus;
  /** Relationship stage (relationships.py). */
  stage?: string;
  /** Only companies outreach may write to. */
  contactable?: boolean;
  sort?: string;
  order?: "asc" | "desc";
}

// Every buyer / supplier a scan found — with or without an opportunity or deal.
/** A local supplier added by hand (services/trade_min/manual_suppliers.py). */
export interface ManualSupplierInput {
  name: string; contact_person?: string; email?: string; phone?: string; whatsapp?: string; website?: string;
  address?: string; country?: string; gstin?: string; iec?: string; udyam?: string; fssai?: string; apeda?: string;
  hs_codes?: string | string[]; grades?: string | string[]; capacity_mt_per_month?: number; moq_mt?: number;
  usual_price?: number; price_currency?: "INR" | "USD"; price_basis?: "FOB" | "EXW"; port_of_loading?: string;
  port_km?: number; bank_name?: string; bank_ifsc?: string; bank_account_last4?: string;
}

export const CounterpartiesApi = {
  list: (role: "buyer" | "supplier", filters: CounterpartyFilters = {}) =>
    api
      .get<Counterparty[]>(role === "buyer" ? "/trade-min/buyers" : "/trade-min/suppliers", {
        params: Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== "")),
      })
      .then((r) => r.data),
  /** Run the sanctions / e-mail / GST-IEC check now for one directory record. */
  validate: (role: "buyer" | "supplier", id: string) =>
    api.post<Counterparty>(`/trade-min/${role}s/${encodeURIComponent(id)}/validate`).then((r) => r.data),
  /** Put a company on / take it off the do-not-contact list (staff; reason required to put on). */
  setContactPreference: (role: "buyer" | "supplier", id: string, doNotContact: boolean, reason?: string) =>
    api.put<Counterparty>(`/trade-min/${role}s/${encodeURIComponent(id)}/contact-preference`,
      { do_not_contact: doNotContact, reason }).then((r) => r.data),
  /** A staff note on a company (optional follow-up date); also goes to knowledge memory. */
  addNote: (role: "buyer" | "supplier", id: string, text: string, remindAt?: string) =>
    api.post<Counterparty>(`/trade-min/${role}s/${encodeURIComponent(id)}/notes`,
      { text, remind_at: remindAt || null }).then((r) => r.data),
  noteDone: (role: "buyer" | "supplier", id: string, noteId: string) =>
    api.post<Counterparty>(`/trade-min/${role}s/${encodeURIComponent(id)}/notes/${noteId}/done`).then((r) => r.data),
  /** Add a supplier by hand (checks run on save); 409 = duplicate unless force. */
  addSupplier: (body: ManualSupplierInput, force = false) =>
    api.post<Counterparty>("/trade-min/suppliers", body, { params: force ? { force: true } : {} }).then((r) => r.data),
  /** Supply first: a prospect for this supplier's product in a market, with the directory's buyers. */
  startProspect: (id: string, market: string, hsCode?: string, quantityMt?: number) =>
    api.post<{ deal_id: string; buyers: number; introductions: number; hs_code: string; market: string }>(
      `/trade-min/suppliers/${encodeURIComponent(id)}/start-prospect`,
      { market, hs_code: hsCode || null, quantity_mt: quantityMt || null }).then((r) => r.data),
  editSupplier: (id: string, body: ManualSupplierInput) =>
    api.put<Counterparty>(`/trade-min/suppliers/${encodeURIComponent(id)}`, body).then((r) => r.data),
  deleteSupplier: (id: string) => api.delete(`/trade-min/suppliers/${encodeURIComponent(id)}`).then(() => true),
  /** CSV import; dry run reports without saving or running paid checks. */
  importSuppliers: (csv: string, dryRun: boolean) =>
    api.post<{ dry_run: boolean; accepted: { row: number; name: string }[];
      duplicates: { row: number; name: string; existing: string; why?: string }[];
      invalid: { row: number; name?: string | null; errors: string[] }[];
      created: { row: number; id: string; check: string }[]; checks_note?: string | null }>(
      "/trade-min/suppliers/import", csv, { params: { dry_run: dryRun }, headers: { "Content-Type": "text/csv" } }).then((r) => r.data),
  /** US customs records (file or pasted table) → the real importers of the product, in the buyer list. */
  importCustomsRecords: (body: Blob, p: { hsCode: string; product?: string | null; filename?: string;
    company?: string; companyRole?: "supplier" | "importer" }) =>
    api.post<CustomsImportReport>("/trade-min/buyers/customs-records", body, {
      params: { hs_code: p.hsCode, product: p.product || undefined, filename: p.filename || undefined,
        company: p.company || undefined, company_role: p.company ? p.companyRole : undefined },
      headers: { "Content-Type": "application/octet-stream" }, timeout: 280_000 }).then((r) => r.data),
  /** Website, e-mail and phone for imported companies that have none. */
  customsContacts: (ids: string[]) =>
    api.post<{ asked: number; found: number; error?: string }>("/trade-min/buyers/customs-records/contacts", { ids },
      { timeout: 280_000 }).then((r) => r.data),
  /** Probable duplicate companies (same company e-mail domain, phone or name in one country). */
  duplicates: (role: "buyer" | "supplier") =>
    api.get<{ ids: string[]; names: string[]; reasons: string[]; keep_suggested: string }[]>(
      `/trade-min/directory/${role}s/duplicates`).then((r) => r.data),
  /** Fold ``merge`` into ``keep`` (staff). */
  merge: (role: "buyer" | "supplier", keep: string, merge: string[]) =>
    api.post<Counterparty>(`/trade-min/directory/${role}s/merge`, { keep, merge }).then((r) => r.data),
  /** Bulk action on selected companies; a check without confirm only answers its Apify cost. */
  bulk: (role: "buyer" | "supplier", body: { ids: string[]; action: "check" | "do_not_contact" | "add_to_prospect"; reason?: string; deal_id?: string; confirm?: boolean }) =>
    api.post<{ action: string; done?: number; failed?: number; confirm_needed?: boolean; runs_estimate?: number; note?: string; results?: { id: string; ok: boolean; detail: string }[] }>(
      `/trade-min/directory/${role}s/bulk`, body).then((r) => r.data),
  /** The filtered directory as a CSV file (same filters as the page). */
  exportCsv: (role: "buyer" | "supplier", filters: Record<string, string | boolean | undefined>) =>
    api.get<Blob>(`/trade-min/directory/${role}s/export.csv`, {
      params: Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== "" && v !== false)),
      responseType: "blob",
    }).then((r) => r.data),
  /** Companies whose sanctions screening returned "review" — waiting for a staff decision. */
  screeningReview: () => api.get<Counterparty[]>("/trade-min/screening/review").then((r) => r.data),
  /** Clear or fail a "review" screening with a reason (staff; kept on the record). */
  resolveScreening: (role: "buyer" | "supplier", id: string, decision: "clear" | "fail", reason: string) =>
    api.post<Counterparty>(`/trade-min/${role}s/${encodeURIComponent(id)}/screening-review`,
      { decision, reason }).then((r) => r.data),
  /** One company: score, relationship, engagements, timeline, open prospects, next actions. */
  profile: (role: "buyer" | "supplier", id: string) =>
    api.get<CounterpartyProfile>(`/trade-min/${role}s/${encodeURIComponent(id)}/profile`).then((r) => r.data),
  /** Buyer → the prospect's outreach funnel; supplier → its match board with the quote pending. */
  addToProspect: (role: "buyer" | "supplier", id: string, dealId: string) =>
    api.post<{ deal_id: string; added: string; next: string }>(
      `/trade-min/${role}s/${encodeURIComponent(id)}/add-to-prospect`, { deal_id: dealId }).then((r) => r.data),
  /** One page of the directory with the total (sorted and filtered over the whole directory). */
  page: (role: "buyer" | "supplier", filters: CounterpartyFilters & { offset?: number; limit?: number } = {}) =>
    api
      .get<DirectoryPage>(`/trade-min/directory/${role}s/page`, {
        params: Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== "")),
      })
      .then((r) => r.data),
  /** The book at a glance. */
  summary: () => api.get<DirectorySummary>("/trade-min/directory/summary").then((r) => r.data),
  /** Store the current clean-up (names, roles) on every directory record (staff). */
  cleanDirectory: () => api.post<{ changed: number }>("/trade-min/directory/clean").then((r) => r.data),
};

export type OnTimeout = "APPROVE" | "REJECT";

export interface AutonomyActionPolicy {
  action: string;
  label: string;
  description: string;
  default: AutonomyLevel;
  override: AutonomyLevel | null;
  env: AutonomyLevel | null;
  effective: AutonomyLevel;
  source: "override" | "env" | "default" | "money_ceiling" | "value_threshold" | string;
  follows_deal_profile: boolean;
  money_moving: boolean;
  // v2 gate settings (timeouts, on-timeout default, value threshold)
  timeout_seconds: number;
  timeout_override: number | null;
  default_timeout_seconds: number;
  default_on_timeout: OnTimeout;
  on_timeout_override: OnTimeout | null;
  auto_approve_below_usd: number | null;
  threshold_override: number | null;
}

export interface AutonomyPolicyResponse {
  money_ceiling: AutonomyLevel;
  /** Global value threshold for money gates (null = every money gate waits for a human). */
  money_auto_approve_below_usd: number | null;
  actions: AutonomyActionPolicy[];
}

/** Per-action gate override; omit a key to leave it, null to clear it. */
export interface GateOverride {
  level?: AutonomyLevel | null;
  timeout_seconds?: number | null;
  default_on_timeout?: OnTimeout | null;
  auto_approve_below_usd?: number | null;
}

export interface AutonomyPolicyUpdate {
  levels?: Record<string, AutonomyLevel | null>;
  gates?: Record<string, GateOverride | null>;
  money_auto_approve_below_usd?: number | null;
  set_money_threshold?: boolean;
  updated_by?: string;
}

// Per-action autonomy policy (shared/orchestration/autonomy_policy.py) — the
// Autonomy Settings page reads the effective level / timeout / on-timeout
// default / value threshold per action class and writes overrides; null clears
// an override so env/default applies again.
export const AutomationApi = {
  status: () => api.get<AutomationStatus>("/automation/status").then((r) => r.data),
  cases: (runId?: string | null) =>
    api
      .get<{ run_id: string | null; cases: AutomationCaseRow[] }>("/automation/cases", { params: runId ? { run_id: runId } : undefined })
      .then((r) => r.data),
  caseDetail: (tcId: string, runId?: string | null) =>
    api
      .get<AutomationCaseDetail>(`/automation/cases/${tcId}`, { params: runId ? { run_id: runId } : undefined })
      .then((r) => r.data),
  start: (payload: { scope: "all" | "catalogue" | "journeys" | "live"; phase?: string }) =>
    api.post<{ run_id: string }>("/automation/runs", payload).then((r) => r.data),
  stop: () => api.post("/automation/runs/stop").then((r) => r.data),
  clear: (scope: "test_data" | "everything") =>
    api.post<{ database: string; deleted: number }>("/automation/clear", { scope }).then((r) => r.data),
  diagnostics: () => api.get<Record<string, unknown>>("/automation/diagnostics").then((r) => r.data),
  /** Live buyer / supplier directory copied into the automation database, mailboxes made .invalid. */
  copyDirectory: () =>
    api.post<{ database: string; copied: { buyer: number; supplier: number } }>("/automation/copy-directory").then((r) => r.data),
};

export const AutonomyApi = {
  killSwitch: () => api.get<KillSwitchState>("/hitl-approval/kill-switch").then((r) => r.data),
  /** Re-read the stored state now (when it was unreadable). */
  recheckKillSwitch: () =>
    api.get<KillSwitchState>("/hitl-approval/kill-switch", { params: { refresh: true } }).then((r) => r.data),
  setKillSwitch: (payload: { paused: boolean; reason: string }) =>
    api.post<KillSwitchState>("/hitl-approval/kill-switch", payload).then((r) => r.data),
  get: () =>
    api.get<AutonomyPolicyResponse>("/hitl-approval/autonomy-policy").then((r) => r.data),
  save: (update: AutonomyPolicyUpdate) =>
    api
      .put<AutonomyPolicyResponse>("/hitl-approval/autonomy-policy", {
        levels: update.levels ?? {},
        gates: update.gates ?? {},
        money_auto_approve_below_usd: update.money_auto_approve_below_usd ?? null,
        set_money_threshold: update.set_money_threshold ?? false,
        updated_by: update.updated_by ?? "operator",
      })
      .then((r) => r.data),
};

// Daily operator digest (shared/orchestration/digest.py): pending gates, deals
// per stage, stalls, open exceptions, money, Apify spend.
export const DigestApi = {
  get: () => api.get<OperatorDigest>("/hitl-approval/digest").then((r) => r.data),
  send: () => api.post<DigestSendResult>("/hitl-approval/digest/send").then((r) => r.data),
};

// Product catalogue / corridors (shared/catalogue.py) — what PortLess sells
// and where; drives scan defaults, actor inputs and outreach e-mails.
export const CatalogueApi = {
  get: () => api.get<CatalogueView>("/trade-min/catalogue").then((r) => r.data),
  save: (products: ProductLine[], updatedBy = "operator") =>
    api
      .put<CatalogueView>("/trade-min/catalogue", { products, updated_by: updatedBy })
      .then((r) => r.data),
};

export const ApprovalsApi = {
  list: (status?: string) =>
    api
      .get<ApprovalRecord[]>("/hitl-approval/approvals", {
        params: status ? { status } : undefined,
      })
      .then((r) => r.data),
  get: (approvalId: string) =>
    api.get<ApprovalRecord>(`/hitl-approval/approvals/${approvalId}`).then((r) => r.data),
  resolve: (approvalId: string, payload: ResolveApprovalRequest) =>
    api
      .post<ApprovalRecord>(`/hitl-approval/approvals/${approvalId}/resolve`, payload)
      .then((r) => r.data),
};

/** Export policy of an HS code; "licensed" needs the DGFT licence reference. */
export type HsPolicyStatus = "free" | "restricted" | "licensed" | "prohibited";

interface RawException {
  exception_id: string;
  deal_id: string;
  status: string;
  category?: string | null;
  severity?: string | null;
  summary?: string | null;
  root_cause?: string | null;
  raised_at?: string | null;
  source_event?: string | null;
  decision?: string | null;
  approval_id?: string | null;
  resolution_note?: string | null;
  remediation_steps?: { step: number; description: string; status?: string }[];
}

// The Exception Resolver's own routes (/exception-resolver/exceptions…); the old /exceptions
// paths existed only on the standalone gateway, so the page answered 404 on the monolith.
function normalizeException(raw: RawException): DealException {
  return {
    exception_id: raw.exception_id,
    deal_id: raw.deal_id,
    category: raw.category ?? null,
    status: raw.status,
    severity: raw.severity ?? null,
    summary: raw.summary ?? null,
    root_cause: raw.root_cause ?? null,
    raised_at: raw.raised_at ?? null,
    source_event: raw.source_event ?? null,
    decision: raw.decision ?? null,
    approval_id: raw.approval_id ?? null,
    resolution_note: raw.resolution_note ?? null,
    remediation_plan: (raw.remediation_steps ?? [])
      .sort((a, b) => a.step - b.step)
      .map((s) => (s.status && s.status !== "PENDING" ? `${s.description} (${s.status.toLowerCase()})` : s.description)),
  };
}

export const ExceptionsApi = {
  get: (exceptionId: string) =>
    api.get<RawException>(`/exception-resolver/exceptions/${exceptionId}`).then((r) => normalizeException(r.data)),
  list: () =>
    api.get<{ items: RawException[]; total: number }>("/exception-resolver/exceptions", { params: { limit: 200 } })
      .then((r) => (r.data.items ?? []).map(normalizeException)),
};

export const NegotiationApi = {
  getSessions: (dealId: string) =>
    api
      .get<NegotiationSession[]>("/negotiation-agent/negotiations", {
        params: { deal_id: dealId },
      })
      .then((r) => r.data),
  getSession: (negotiationId: string) =>
    api
      .get<NegotiationSession>(`/negotiation-agent/negotiations/${negotiationId}`)
      .then((r) => r.data),
  getRounds: (negotiationId: string) =>
    api
      .get<NegotiationRound[]>(`/negotiation-agent/negotiations/${negotiationId}/rounds`)
      .then((r) => r.data),
  getEmails: (negotiationId: string) =>
    api
      .get<EmailHistoryRecord[]>(`/negotiation-agent/negotiations/${negotiationId}/emails`)
      .then((r) => r.data),
  getEmailThreads: (dealId?: string) =>
    api
      .get<NegotiationEmailThread[]>("/negotiation-agent/email-threads", {
        params: dealId ? { deal_id: dealId } : undefined,
      })
      .then((r) => r.data),
  runRound: (
    negotiationId: string,
    req: RunRoundRequest
  ) =>
    api
      .post<NegotiationResponse>(`/negotiation-agent/negotiations/${negotiationId}/round`, req)
      .then((r) => r.data),
};

// ── Deal sub-resources ──────────────────────────────────────────────────────
// These map the REAL backend response shapes (each service's schemas.py) onto
// the UI types.

// swallow a 404 into `empty` — "no record yet" is a normal state, not an error
function or404<T>(empty: T) {
  return (err: unknown): T => {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 404) return empty;
    throw err;
  };
}

// Fill the staged-escrow fields a legacy Stripe hold (or an older fixture)
// leaves out, so the Payments tab can rely on them being present.
function normalizeEscrow(raw: Partial<EscrowRecord> & { escrow_id: string; deal_id: string }): EscrowRecord {
  return {
    escrow_id: raw.escrow_id,
    deal_id: raw.deal_id,
    provider: raw.provider ?? "stripe",
    amount: raw.amount ?? 0,
    currency: raw.currency ?? "USD",
    status: raw.status ?? "PENDING",
    ext_ref: raw.ext_ref ?? null,
    client_secret: raw.client_secret ?? null,
    funded_at: raw.funded_at ?? null,
    funded_amount: raw.funded_amount ?? null,
    created_at: raw.created_at ?? new Date().toISOString(),
    payment_method: raw.payment_method ?? null,
    checkout_url: raw.checkout_url ?? null,
    released_total: raw.released_total ?? 0,
    refunded_total: raw.refunded_total ?? 0,
    fee_pct: raw.fee_pct ?? null,
    fees_total: raw.fees_total ?? 0,
    shortfall: raw.shortfall ?? null,
    settled_at: raw.settled_at ?? null,
    tranches: raw.tranches ?? [],
    inspection_deadline: raw.inspection_deadline ?? null,
    delivery_confirmed_at: raw.delivery_confirmed_at ?? null,
    inspection_opened_at: raw.inspection_opened_at ?? null,
    inspection_trigger: raw.inspection_trigger ?? null,
    buyer_accepted_at: raw.buyer_accepted_at ?? null,
    disputed: raw.disputed ?? false,
    disputed_at: raw.disputed_at ?? null,
    provider_display: raw.provider_display ?? null,
    provider_status: raw.provider_status ?? null,
    provider_checked_at: raw.provider_checked_at ?? null,
    submitted_total: raw.submitted_total ?? 0,
    money_back: raw.money_back ?? [],
  };
}

export const EscrowApi = {
  // Real API: GET /escrow-guard/deals/{deal_id}/hold → single escrow, 404 when none.
  getHold: (dealId: string) =>
    api
      .get<Partial<EscrowRecord> & { escrow_id: string; deal_id: string }>(
        `/escrow-guard/deals/${dealId}/hold`
      )
      .then((r): EscrowRecord | null => normalizeEscrow(r.data))
      .catch(or404<EscrowRecord | null>(null)),
  // Per-trade money ledger: held / released / fees / payouts / supplier balance +
  // reconciliation issues. Returns an empty ledger (no 404) when there is no escrow.
  getLedger: (dealId: string) =>
    api.get<DealLedger>(`/escrow-guard/deals/${dealId}/ledger`).then((r) => r.data),
  listLedgers: () => api.get<DealLedger[]>("/escrow-guard/ledgers").then((r) => r.data),
  // Operator relays the buyer's acceptance → opens the approval gate; approving
  // it releases the final ACCEPTED-trigger tranche.
  requestAcceptance: (escrowId: string, payload: { accepted_by?: string; notes?: string }) =>
    api
      .post<AcceptanceRequest>(`/escrow-guard/escrows/${escrowId}/request-acceptance`, payload)
      .then((r) => r.data),
  // Buyer dispute within the inspection window — blocks every release.
  dispute: (escrowId: string, payload: { reason: string; raised_by?: string }) =>
    api
      .post<EscrowRecord>(`/escrow-guard/escrows/${escrowId}/dispute`, payload)
      .then((r) => normalizeEscrow(r.data)),
  // Operator asks to refund the undisbursed balance → opens the approval gate;
  // approving it sends the money back to the buyer (DISPUTE → REFUNDED).
  requestRefund: (escrowId: string, payload: { reason: string }) =>
    api
      .post<AcceptanceRequest>(`/escrow-guard/escrows/${escrowId}/request-refund`, payload)
      .then((r) => r.data),
  // Operator confirms delivery → the buyer's acceptance window starts
  // (idempotent; waits for pending proof tranches).
  openWindow: (escrowId: string, payload: { reason: string }) =>
    api
      .post<EscrowRecord>(`/escrow-guard/escrows/${escrowId}/open-window`, payload)
      .then((r) => normalizeEscrow(r.data)),
  // Read the escrow on Tazapay / Escrow.com now: buyer payment, stages paid out.
  pollProvider: (escrowId: string) =>
    api
      .post<EscrowRecord>(`/escrow-guard/escrows/${escrowId}/poll`, {})
      .then((r) => normalizeEscrow(r.data)),
  // Lift a buyer dispute (re-inspection agreed / resolved in PortLess's favour).
  clearDispute: (escrowId: string, payload: { reason: string }) =>
    api
      .post<EscrowRecord>(`/escrow-guard/escrows/${escrowId}/clear-dispute`, payload)
      .then((r) => normalizeEscrow(r.data)),
  // Double-entry journal for the deal (escrow funding, tranche releases with
  // fees and revenue, refunds, supplier payouts). 404 when there is no escrow.
  getJournal: (dealId: string) =>
    api
      .get<DealJournal>(`/escrow-guard/deals/${dealId}/journal`)
      .then((r): DealJournal | null => r.data)
      .catch(or404<DealJournal | null>(null)),
  journalCsv: (dealId: string) =>
    fetchFileBlob(`/escrow-guard/deals/${dealId}/journal?format=csv`, "text/csv"),
};

interface RawShieldOrder {
  tpo_id: string;
  deal_id: string;
  order_type: "QC" | "FREIGHT" | "CHA";
  provider: string;
  status: string;
  ext_ref?: string | null;
  eta?: string | null;
  qc_result?: string | null;
  container_number?: string | null;
  last_milestone?: string | null;
  last_milestone_at?: string | null;
  delivered_at?: string | null;
  created_at: string;
}

// Real API: GET /shield-link/deals/{deal_id}/orders → all TPOs (QC + freight + CHA)
const getShieldOrders = (dealId: string) =>
  api
    .get<{ orders: RawShieldOrder[] }>(`/shield-link/deals/${dealId}/orders`)
    .then((r) => r.data.orders ?? []);

// Provider statuses → the UI's display vocabulary (SGS says PASS/FAIL, the
// freight flow ends at COMPLETED; the UI renders PASSED/FAILED/CLEARED).
function qcStatus(o: RawShieldOrder): QcRecord["status"] {
  const s = (o.qc_result ?? o.status).toUpperCase();
  if (s === "PASS" || s === "PASSED") return "PASSED";
  if (s === "FAIL" || s === "FAILED") return "FAILED";
  if (s === "IN_PROGRESS") return "IN_PROGRESS";
  return "BOOKED";
}
function freightStatus(o: RawShieldOrder): FreightRecord["status"] {
  // The carrier milestone is the most precise state when one was recorded.
  const m = (o.last_milestone ?? "").toUpperCase();
  if (o.delivered_at || m === "DELIVERED") return "DELIVERED";
  if (m === "CLEARED") return "CLEARED";
  if (m === "ARRIVED") return "ARRIVED";
  if (m === "DEPARTED" || m === "IN_TRANSIT") return "IN_TRANSIT";
  const s = o.status.toUpperCase();
  if (s === "COMPLETED" || s === "CLEARED") return "CLEARED";
  if (s === "ARRIVED") return "ARRIVED";
  if (s === "IN_TRANSIT" || s === "IN_PROGRESS") return "IN_TRANSIT";
  return "BOOKED";
}

export const ShieldApi = {
  getQc: (dealId: string) =>
    getShieldOrders(dealId).then((orders): QcRecord[] =>
      orders
        .filter((o) => o.order_type === "QC")
        .map((o) => ({
          qc_id: o.tpo_id,
          deal_id: o.deal_id,
          provider: o.provider,
          status: qcStatus(o),
          report_url: null,
          booked_at: o.created_at,
        }))
    ),
  getFreight: (dealId: string) =>
    getShieldOrders(dealId).then((orders): FreightRecord[] =>
      orders
        .filter((o) => o.order_type === "FREIGHT")
        .map((o) => ({
          tpo_id: o.tpo_id,
          deal_id: o.deal_id,
          provider: o.provider,
          status: freightStatus(o),
          bl_number: o.ext_ref ?? null,
          eta: o.eta ?? null,
          container_number: o.container_number ?? null,
          last_milestone: o.last_milestone ?? null,
          last_milestone_at: o.last_milestone_at ?? null,
          delivered_at: o.delivered_at ?? null,
        }))
    ),
  // Operator / tracking milestone by TPO id (no provider signature). DELIVERED
  // opens the buyer's acceptance window on the escrow.
  // Inspector's supervised loading (container + seal) — freight waits for it.
  recordLoading: (dealId: string, payload: LoadingRecordRequest) =>
    api
      .post<{ status: string; deal_id: string; loading: LoadingRecord | null }>(
        `/shield-link/deals/${dealId}/loading`,
        { source: "operator", ...payload }
      )
      .then((r) => r.data),
  recordMilestone: (tpoId: string, payload: RecordMilestoneRequest) =>
    api
      .post<{ status: string; milestone: string; deal_id: string; last_milestone?: string }>(
        `/shield-link/freight/${tpoId}/milestone`,
        { source: "operator", ...payload }
      )
      .then((r) => r.data),
  // Read the deal's shipment now: Maersk booking + Track & Trace + B/L (or the tracking actor).
  pollTracking: (dealId: string) =>
    api.post<TrackingPollResult>(`/shield-link/deals/${dealId}/track`).then((r) => r.data),
  // Booking, containers, B/L / VGM state and the container event timeline.
  getShipment: (dealId: string) =>
    api.get<ShipmentView>(`/shield-link/deals/${dealId}/shipment`).then((r) => r.data),
  // Staff record the buyer's inspection requirement (DUPRO / PSI / PEO).
  setInspectionPlan: (dealId: string, types: InspectionType[], reason = "") =>
    api.put<Deal>(`/deals/${dealId}/inspection-plan`, { types, reason }).then((r) => r.data),
};

interface RawDocugenDoc {
  doc_id: string;
  deal_id: string;
  doc_type: string;
  status: string;
  storage_uri?: string | null;
  created_at: string;
}

export const DocugenApi = {
  // Real API: GET /docugen/deals/{deal_id}/documents. storage_uri is a Google
  // Drive webViewLink (or a local file:// URI when Drive isn't configured).
  getDocuments: (dealId: string) =>
    api
      .get<{ documents: RawDocugenDoc[] }>(`/docugen/deals/${dealId}/documents`)
      .then((r): DocumentRecord[] =>
        (r.data.documents ?? []).map((d) => ({
          document_id: d.doc_id,
          deal_id: d.deal_id,
          document_type: d.doc_type,
          status: d.status,
          file_url: d.storage_uri ?? null,
          created_at: d.created_at,
        }))
      ),
};

export const DealmakerApi = {
  // PI + PO for the deal (storage_uri is the Drive link once issued).
  getDealDocuments: (dealId: string) =>
    api
      .get<DealmakerDealDocuments>(`/dealmaker/deals/${dealId}/documents`)
      .then((r) => r.data),
  extendPi: (piId: string, payload: { validity_days: number; reason: string }) =>
    api.post(`/dealmaker/pi/${piId}/extend`, payload).then((r) => r.data),
};

// ── Document file streaming ─────────────────────────────────────────────────
// The stored files live in the platform's private Google Drive; the backend
// streams them through its own credentials (GET …/file). Fetched as a Blob via
// the authenticated client because a plain <a href> can't send the bearer token.
async function fetchFileBlob(path: string, fallbackType = "text/html"): Promise<Blob> {
  const r = await api.get(path, { responseType: "blob" });
  if (r.data instanceof Blob) return r.data;
  // A non-Blob body (plain string / JSON) — coerce so View/Download still work.
  return new Blob([typeof r.data === "string" ? r.data : JSON.stringify(r.data)], {
    type: fallbackType,
  });
}

export const FilesApi = {
  documentFile: (docId: string) => fetchFileBlob(`/docugen/documents/${docId}/file`),
  piFile: (piId: string) => fetchFileBlob(`/dealmaker/pi/${piId}/file`),
  poFile: (poId: string) => fetchFileBlob(`/dealmaker/po/${poId}/file`),
};

interface RawMatchScore {
  composite_score: number;
  arbitrage_score: number;
  proximity_score: number;
  reliability_score: number;
  gatekeeper_passed: boolean;
}

export const MatchApi = {
  // Real API: GET /match-engine/scores/{deal_id} — 404 when the score store
  // has no entry (e.g. in-memory store reset); callers fall back to the
  // deal's own winning_cms snapshot.
  getScore: (dealId: string) =>
    api
      .get<RawMatchScore>(`/match-engine/scores/${dealId}`)
      .then((r): MatchScore => ({
        composite_score: r.data.composite_score,
        arbitrage_score: r.data.arbitrage_score,
        proximity_score: r.data.proximity_score,
        reliability_score: r.data.reliability_score,
        gatekeeper_passed: r.data.gatekeeper_passed,
      }))
      .catch(or404<MatchScore | null>(null)),
};
