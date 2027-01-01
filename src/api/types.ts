// Types mirror the backend Pydantic DTOs (shared/domain/models.py + service schemas).

export type DealStatus =
  | "DRAFT"
  | "MATCHING"
  | "NEGOTIATING"
  | "NEGOTIATION_AGREED"
  | "NEGOTIATION_FAILED"
  | "PI_SENT"
  | "PI_ACCEPTED"
  | "ESCROW_PENDING"
  | "ESCROW_FUNDED"
  | "PO_ISSUED"
  | "SUPPLIER_DISPATCH_READY"
  | "QC_PASSED"
  | "QC_FAILED"
  | "IN_TRANSIT"
  | "CLEARED"
  | "PAID"
  | "DISPUTE"
  | "CANCELLED"
  | "REFUNDED";

export type AutonomyLevel = "L0" | "L1" | "L2" | "L3";

export type EmailStatus = "ok" | "risky" | "invalid" | "unverified";
export type SanctionsStatus = "clear" | "review" | "block" | "unchecked";

// An address a party no longer has (Party.address_history).
export interface AddressChange {
  address: string;
  source?: string | null;
  replaced_at: string;
  replaced_by?: string | null;
}

export interface Party {
  party_id?: string | null;
  role: "buyer" | "supplier";
  legal_name: string;
  country: string;
  gstin?: string | null;
  iec?: string | null;
  vat_number?: string | null;
  verification_status?: string | null;
  credit_status?: string | null;
  risk_score?: number | null;
  // Contact — filled by the Apify company-contact-finder actor, the opportunity
  // signal, or an operator edit (contact_source = "operator" is never overwritten).
  email?: string | null;
  website?: string | null;
  phone?: string | null;
  address?: string | null;
  // Who gave the current address, and the earlier ones it replaced (oldest first).
  address_source?: string | null;
  address_history?: AddressChange[];
  contact_source?: string | null;
  contact_confidence?: number | null;
  email_status?: EmailStatus | string | null;
  // Counterparty screening — Apify counterparty-check actor (OFAC/UN/EU/UK, LEI, VIES).
  sanctions_status?: SanctionsStatus | string | null;
  sanctions_reason?: string | null;
  sanctions_checked_at?: string | null;
  sanctions_evidence_url?: string | null;
  lei?: string | null;
  vat_valid?: boolean | null;
  enriched_at?: string | null;
}

// PATCH /deals/{id}/parties/{role} — operator correction of a counterparty.
export interface UpdatePartyRequest {
  legal_name?: string;
  country?: string;
  email?: string;
  website?: string;
  phone?: string;
  address?: string;
  gstin?: string;
  iec?: string;
  vat_number?: string;
  verification_status?: string;
}

// POST /deals/{id}/enrich — Apify contact finder + sanctions screening result.
export interface PartyEnrichment {
  legal_name?: string | null;
  country?: string | null;
  email?: string | null;
  email_status?: string | null;
  website?: string | null;
  phone?: string | null;
  address?: string | null;
  vat_number?: string | null;
  vat_valid?: boolean | null;
  lei?: string | null;
  contact_source?: string | null;
  contact_confidence?: number | null;
  sanctions_status?: string | null;
  sanctions_reason?: string | null;
  screening?: Record<string, unknown> | null;
}

export interface EnrichmentResult {
  deal_id: string;
  buyer?: PartyEnrichment | null;
  supplier?: PartyEnrichment | null;
  actors_used: string[];
  warnings: string[];
  blocked: boolean;
  deal: Deal;
}

/** One seller candidate's Composite Match Score breakdown (Match Engine),
 *  captured on the deal at creation so matching info survives the originating
 *  opportunity being removed from the Opportunity Radar. */
export interface MatchResult {
  match_id: string;
  supplier_id: string;
  company_name?: string;
  composite_score: number;
  gatekeeper_passed: boolean;
  arbitrage_score: number;
  proximity_score: number;
  reliability_score: number;
  decision: "SOURCE" | "DISCARD";
  fob_price_usd?: number | null;
  supplier_to_port_km?: number | null;
  // Scan-time check of this supplier (trade_min/validation.py) and why.
  verification?: "verified" | "unverified" | "failed";
  verification_reasons?: string[];
}

export type BuyerCandidateStatus =
  | "pending"
  | "contacted"
  | "followed_up"
  | "interested"
  | "declined"
  | "no_reply"
  | "selected";

/** One buyer the scan identified for the deal — the outreach funnel works
 *  through them in order until one replies with interest
 *  (shared/orchestration/outreach.py). */
export interface BuyerCandidate {
  candidate_id: string;
  legal_name: string;
  country: string;
  email?: string | null;
  website?: string | null;
  phone?: string | null;
  source?: string | null;
  fit_score?: number | null;
  /** Scan-time check of this buyer (failed ones are never candidates). */
  validation_status?: "verified" | "unverified" | "failed" | null;
  pitch_angle?: string | null;
  quantity_mt?: number | null;
  status: BuyerCandidateStatus | string;
  contacted_at?: string | null;
  followed_up_at?: string | null;
  replied_at?: string | null;
  reply_preview?: string | null;
  email_id?: string | null;
  /** Why the last e-mail to this candidate did not go out (e.g. no mailbox configured). */
  send_error?: string | null;
  send_attempts?: number;
  requirement?: BuyerRequirement | null;
  indicative_offer?: IndicativeOffer | null;
  reply_address?: string | null;
}

// Prospect matching — services/deals/schemas.py + shared/orchestration/matchmaking.py
export interface BuyerRequirement {
  grade?: string | null;
  packaging?: string | null;
  quantity_mt?: number | null;
  delivery_window?: string | null;
  delivery_by_days?: number | null;
  incoterm?: string | null;
  destination_port?: string | null;
  target_price_usd_per_mt?: number | null;
  target_price_incoterm?: string | null;
  target_price_basis?: "stated" | "counter" | "accepted_offer" | null;
  certifications?: string[];
  payment_terms?: string | null;
  notes?: string | null;
  source?: string | null;
  confidence?: number | null;
  updated_at?: string | null;
}

export interface IndicativeOffer {
  offer_id: string;
  price_low_usd_per_mt: number;
  price_high_usd_per_mt: number;
  incoterm: string;
  destination_port?: string | null;
  quantity_mt?: number | null;
  sent_at?: string | null;
  response?: "accepted" | "countered" | "declined" | null;
  responded_at?: string | null;
}

export interface SupplierOffer {
  offer_id: string;
  supplier_id: string;
  company_name?: string;
  email?: string | null;
  grade?: string | null;
  fob_price_usd_per_mt?: number | null;
  moq_mt?: number | null;
  capacity_mt_per_month?: number | null;
  lead_time_days?: number | null;
  port_of_loading?: string | null;
  certifications?: string[];
  payment_terms?: string | null;
  validity_days?: number | null;
  gst_verified?: boolean | null;
  iec_active?: boolean | null;
  verification_failed?: boolean;
  quote_id?: string | null;
  source?: string | null;
  origin_deal_id?: string | null;
  received_at?: string | null;
}

export interface PriceEstimate {
  hs_code: string;
  side: "buyer" | "supplier";
  market?: string | null;
  median?: number | null;
  p25?: number | null;
  p75?: number | null;
  sigma?: number | null;
  n_observations: number;
  prior?: number | null;
  prior_source?: string | null;
  confidence: "none" | "prior" | "low" | "medium" | "high";
}

export interface PricePoint {
  value?: number | null;
  basis: string;
  sigma?: number | null;
  incoterm?: string | null;
}

export interface LandedCost {
  fob_usd_per_mt: number;
  freight_usd_per_mt: number;
  inspection_usd_per_mt: number;
  insurance_pct: number;
  escrow_fee_pct: number;
  margin_floor_pct: number;
  incoterm: string;
  cost_usd_per_mt: number;
  min_offer_usd_per_mt: number;
}

export interface PairScore {
  candidate_id: string;
  buyer_name: string;
  buyer_status: string;
  offer_id: string;
  supplier_id: string;
  supplier_name: string;
  origin_deal_id?: string | null;
  quantity_mt: number;
  feasible: boolean;
  blockers: string[];
  missing: string[];
  buyer_price: PricePoint;
  supplier_price: PricePoint;
  landed?: LandedCost | null;
  margin_usd_per_mt?: number | null;
  margin_pct?: number | null;
  p_margin?: number | null;
  spec_fit: number;
  engagement: number;
  reliability: number;
  timing_fit: number;
  probability: number;
  probability_raw?: number | null;
  calibrated?: boolean;
  buyer_history?: { deals: number; signed: number; failed: number; factor: number } | null;
  supplier_history?: { deals: number; completed: number; bad: number; failed: number; factor: number } | null;
  expected_value_usd: number;
  firm: boolean;
  next_step: string;
  max_supplier_fob_usd_per_mt?: number | null;
  target_supplier_fob_usd_per_mt?: number | null;
  min_buyer_price_usd_per_mt?: number | null;
  target_buyer_price_usd_per_mt?: number | null;
  supplier_cut_needed_usd_per_mt?: number | null;
  incentive_usd_per_mt?: number | null;
  freight_basis?: string | null;
  quote_age_days?: number | null;
  quote_expires_in_days?: number | null;
}

export interface MatchBoard {
  deal_id: string;
  hs_code: string;
  market?: string | null;
  status: string;
  priors: { buyer?: number | null; supplier?: number | null; source?: string | null; tariff_pct?: number | null };
  buyer_estimate: PriceEstimate;
  supplier_estimate: PriceEstimate;
  buyers: { candidate_id: string; legal_name: string; country: string; status: string; email?: string | null;
            requirement?: BuyerRequirement | null; indicative_offer?: IndicativeOffer | null }[];
  offers: SupplierOffer[];
  pairs: PairScore[];
  min_probability: number;
  assumptions: Record<string, number | string | null>;
  next_actions: string[];
  learning?: {
    calibration_active: boolean;
    resolved_matches: number;
    calibration_error?: number | null;
    offer_pricing?: { responses: number; acceptance_rate?: number | null; price_nudge: number };
  };
  expired_offers?: { supplier_id: string; company_name?: string; fob_price_usd_per_mt?: number | null; received_at?: string | null }[];
  best_quote_usd_per_mt?: number | null;
  quote_spread_pct?: number | null;
  target_margin_pct?: number | null;
}

// GET /deals/prospects/desk — every open prospect the way a trader works them.
export interface DeskAction {
  kind: "confirm" | "send_offer" | "push_supplier" | "push_buyer" | "best_and_final" | "reconfirm_quote"
    | "contact_buyers" | "chase_quotes" | "fix_mailbox" | "wait" | "park" | "drop";
  text: string;
  owner: string;
}

export interface ProspectSummary {
  deal_id: string;
  hs_code: string;
  market?: string | null;
  status: string;
  created_at?: string | null;
  age_days?: number | null;
  last_activity_at?: string | null;
  idle_days?: number | null;
  stalled: boolean;
  waiting_on: "us" | "buyers" | "buyer" | "suppliers";
  waiting_detail: string;
  buyers_total: number;
  buyers_contacted: number;
  buyers_interested: number;
  buyers_declined: number;
  quotes: number;
  best_quote_usd_per_mt?: number | null;
  quote_spread_pct?: number | null;
  quotes_expiring: number;
  quotes_expired: number;
  undelivered: number;
  best_buyer?: string | null;
  best_supplier?: string | null;
  margin_usd_per_mt?: number | null;
  margin_pct?: number | null;
  probability?: number | null;
  expected_value_usd?: number | null;
  firm: boolean;
  quantity_mt?: number | null;
  max_supplier_fob_usd_per_mt?: number | null;
  min_buyer_price_usd_per_mt?: number | null;
  supplier_cut_needed_usd_per_mt?: number | null;
  radar_expected_profit_usd?: number | null;
  radar_margin_usd_per_mt?: number | null;
  // Effort spent on it — so prospects that eat time without moving show up.
  emails_sent?: number;
  replies?: number;
  operator_touches?: number;
  apify_cost_usd?: number | null;
  busy_not_moving?: boolean;
  // Parked from the desk: no reminders until unparked (or parked_until passes).
  parked?: boolean;
  parked_until?: string | null;
  parked_reason?: string | null;
  priority: number;
  actions: DeskAction[];
}

// Sourcing — services/sourcing/schemas.py
export interface RfqDispatchResult {
  supplier_id: string;
  contact_id?: string | null;
  channel: string;
  email?: string | null;
  ext_rfq_id?: string | null;
  success: boolean;
  error?: string | null;
}

export interface RfqRecord {
  rfq_id: string;
  deal_id: string;
  hs_code: string;
  supplier_ids: string[];
  dispatch_results: RfqDispatchResult[];
  quantity_mt?: number | null;
  target_price_usd?: number | null;
  status: "PENDING" | "COMPLETE" | "PARTIAL" | "FAILED" | string;
  dispatched_at?: string | null;
  expires_at?: string | null;
}

export interface QuoteRecord {
  quote_id: string;
  rfq_id: string;
  deal_id: string;
  supplier_id: string;
  company_name?: string;
  unit_price_usd: number;
  quantity_mt?: number | null;
  lead_time_days?: number | null;
  re_scored_cms?: number | null;
  re_scored_decision?: string | null;
  status: string;
  received_at?: string | null;
}

export interface Deal {
  deal_id: string;
  operator_id: string;
  hs_code: string;
  market?: string | null;
  status: DealStatus;
  autonomy_profile: AutonomyLevel;
  margin_floor_pct?: number | null;
  est_margin_usd?: number | null;
  realized_margin_usd?: number | null;
  /** Profit as % of the sale (PI) value, after PortLess's own costs. */
  est_margin_pct?: number | null;
  realized_margin_pct?: number | null;
  /** The Opportunity Radar's numbers when the prospect started (kept unchanged). */
  radar_estimate?: (Partial<OpportunityProfit> & { flags?: string[]; opportunity_id?: string; taken_at?: string }) | null;
  parties: Party[];
  // Trade-Min / Match Engine linkage (seeded at deal creation)
  opportunity_id?: string | null;
  match_results?: MatchResult[];
  winning_supplier_id?: string | null;
  winning_cms?: number | null;
  buyer_target_price_usd?: number | null;
  buyer_price_source?: string | null;
  /** Shipment quantity the buyer asked for (RFQ lead / negotiation). */
  quantity_mt?: number | null;
  /** Buyer outreach funnel — every identified buyer, in contact order. */
  buyer_candidates?: BuyerCandidate[];
  /** Written quotes of the prospect's suppliers. */
  supplier_offers?: SupplierOffer[];
  /** Each supplier's share when one order is filled by several. */
  supplier_legs?: { leg_id: string; status: string }[];
  /** Where the pre-shipment inspection stands — kept by the backend
   *  (shared/orchestration/qc_status.py); null before the PO. */
  qc_status?: QcStatus | null;
  qc_status_detail?: string | null;
  qc_status_at?: string | null;
  /** Escrow provider holding (or chosen to hold) the buyer's money —
   *  shared/orchestration/escrow_status.py. */
  escrow_provider?: EscrowProvider | null;
  /** Who chose it: buyer (their e-mail) / operator / pi / default. */
  escrow_provider_source?: string | null;
  escrow_status?: DealEscrowStatus | null;
  escrow_status_detail?: string | null;
  escrow_status_at?: string | null;
  /** QC phases the buyer asked for (DUPRO / PSI / PEO) and where each stands. */
  inspection_types?: InspectionType[];
  inspection_types_source?: string | null;
  inspections?: InspectionPhase[];
  /** Where the shipment stands with the carrier — shared/orchestration/freight_status.py. */
  freight_status?: FreightStatus | null;
  freight_status_detail?: string | null;
  freight_status_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export type EscrowProvider = "tazapay" | "escrow_com";

export type InspectionType = "DUPRO" | "PSI" | "PEO";

export interface InspectionPhase {
  type: InspectionType;
  label: string;
  status: "PLANNED" | "BOOKED" | "SCHEDULED" | "INSPECTED" | "DECISION_NEEDED" | "PASSED" | "FAILED" | "BOOKING_FAILED";
  provider?: string | null;
  inspection_date?: string | null;
  result?: string | null;
  order_number?: string | null;
  tpo_id?: string | null;
}

// shared/domain/enums.py::FreightStatus
export type FreightStatus =
  | "NOT_BOOKED"
  | "BOOKING_FAILED"
  | "BOOKING_REQUESTED"
  | "BOOKING_REJECTED"
  | "BOOKING_CONFIRMED"
  | "DOCS_PENDING"
  | "BL_ISSUED"
  | "LOADED"
  | "DEPARTED"
  | "ARRIVED"
  | "DISCHARGED"
  | "DELIVERED";

// GET /shield-link/deals/{id}/shipment — services/shield_link/freight.py::shipment_view
export interface ShipmentEvent {
  event_id?: string | null;
  event_type?: string | null;
  code: string;
  classifier: string;
  at?: string | null;
  location?: { name?: string | null; unlocode?: string | null; country?: string | null };
  vessel?: string | null;
  voyage?: string | null;
  equipment_reference?: string | null;
  milestone?: string | null;
}

export interface ShipmentContainer {
  equipment_reference: string;
  iso_code?: string | null;
  tare_kg?: number | null;
  seal?: string | null;
  last_event?: string | null;
  last_event_at?: string | null;
  location?: string | null;
}

export interface ShipmentView {
  deal_id: string;
  freight_status?: FreightStatus | null;
  freight_status_detail?: string | null;
  booking: null | {
    tpo_id: string;
    provider: string;
    carrier?: string | null;
    booking_reference?: string | null;
    booking_status?: string | null;
    status: string;
    origin_port?: string | null;
    destination_port?: string | null;
    vessel?: string | null;
    voyage?: string | null;
    etd?: string | null;
    eta?: string | null;
    transport_document_reference?: string | null;
    ebl_status?: string | null;
    ebl_issued_at?: string | null;
    vgm_status?: string | null;
    vgm_submitted_at?: string | null;
    last_milestone?: string | null;
    last_milestone_at?: string | null;
    delivered_at?: string | null;
    last_polled_at?: string | null;
    note?: string | null;
  };
  containers?: ShipmentContainer[];
  events?: ShipmentEvent[];
}

// shared/domain/enums.py::EscrowStatus (the deal's escrow status line)
export type DealEscrowStatus =
  | "OPEN_FAILED"
  | "AWAITING_FUNDING"
  | "PARTIALLY_FUNDED"
  | "FUNDED"
  | "WITH_PROVIDER"
  | "RELEASING"
  | "ACCEPTANCE_WINDOW"
  | "DISPUTED"
  | "SETTLED"
  | "REFUNDED";

// shared/domain/enums.py::QcStatus
export type QcStatus =
  | "AWAITING_PO_ACK"
  | "AWAITING_READY_DATE"
  | "NOT_BOOKED"
  | "BOOKING_FAILED"
  | "REQUESTED"
  | "SCHEDULED"
  | "INSPECTED"
  | "OVERDUE"
  | "RESULT_PENDING"
  | "REINSPECTION"
  | "PASSED"
  | "FAILED";

// GET /deals/{id}/timeline — shared/orchestration/evidence.py::build_timeline
export type TimelineKind =
  | "deal"
  | "status"
  | "outreach"
  | "sourcing"
  | "negotiation"
  | "email"
  | "gate"
  | "document"
  | "operations"
  | "money"
  | "exception";

export interface TimelineEvent {
  at: string;
  kind: TimelineKind | string;
  title: string;
  detail?: string | null;
  ref?: string | null;
  actor?: string | null;
  source?: string | null;
}

export interface DealTimeline {
  deal_id: string;
  status: string;
  events: TimelineEvent[];
  count: number;
  warnings: string[];
}

/** Scan-time check of a buyer / supplier (backend services/trade_min/validation.py).
 *  verified = sanctions clear + deliverable e-mail + no registry red flag;
 *  failed = sanctions block / GST or IEC inactive / DGFT denied; unverified = not checked yet. */
export type ValidationStatus = "verified" | "unverified" | "failed";

export interface CounterpartyValidation {
  status: ValidationStatus;
  reasons: string[];
  email?: string | null;
  sanctions?: string;
  sanctions_reason?: string | null;
  evidence_url?: string | null;
  gst?: string | null;
  iec?: string | null;
  dgft_denied?: string | null;
  phone?: string | null;
  phone_e164?: string | null;
  whatsapp?: string | null;
  import_refusals?: string[];
  export_board?: "listed" | "not_listed" | "unchecked" | null;
  checked_at?: string | null;
}

export interface SellerCandidate {
  candidate_id: string;
  company_name: string;
  location_city?: string | null;
  location_state?: string | null;
  estimated_fob_price_usd?: number | null;
  annual_capacity_mt?: number | null;
  source?: string | null;
  listing_url?: string | null;
  supplier_to_port_km?: number | null;
  // Apify india-supplier actor: contact + credentials
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  gstin?: string | null;
  iec?: string | null;
  fit_score?: number | null;
  price_unit?: string | null;
  validation?: CounterpartyValidation | null;
  /** Pre-deal rescore: the price book's estimate when the supplier stated no price (never a quote). */
  fob_estimate_usd_per_mt?: number | null;
  fob_estimate_basis?: string | null;
  address?: string | null;
  /** What the supplier's own site says it does. */
  fit_reason?: string | null;
  /** "domain" when the name could only be read from the website address. */
  name_source?: string | null;
  /** Data-quality warnings: product_mismatch, name_from_domain. */
  flags?: string[];
}

export interface MatchFactor {
  key: string;
  label: string;
  score: number | null;
  reason: string;
}

export type MatchGrade = "Perfect" | "Strong" | "Good" | "Fair" | "Weak" | "Blocked";

export interface PairMatch {
  buyer_index: number;
  buyer_name: string;
  buyer_country: string;
  seller_id: string;
  seller_name: string;
  score: number;
  grade: MatchGrade;
  confidence: number;
  buyer_view: number;
  seller_view: number;
  margin_pct?: number | null;
  margin_usd_per_mt?: number | null;
  buyer_price_usd_per_mt?: number | null;
  buyer_price_basis?: string | null;
  landed_cost_usd_per_mt?: number | null;
  factors: MatchFactor[];
  blockers: string[];
  improve: string[];
  recommended: boolean;
  /** Both sides passed the counterparty check (verified pairs rank first). */
  verified?: boolean;
  unverified_sides?: string[];
}

export interface BuyerSignal {
  buyer_name: string;
  buyer_country: string;
  company_id?: string | null;
  signal_type?: string | null;
  source?: string | null;
  unit_price_usd?: number | null;
  price_unit?: string | null;
  estimated_order_value_usd?: number | null;
  annual_volume_mt?: number | null;
  risk_score?: number | null;
  urgency_tier?: number | null;
  contact_url?: string | null;
  // Apify buyer actors: contact + fit
  website?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  fit_score?: number | null;
  fit_reason?: string | null;
  pitch_angle?: string | null;
  quantity?: number | null;
  quantity_unit?: string | null;
  shipments_12m?: number | null;
  hs_codes?: string[];
  last_import_date?: string | null;
  validation?: CounterpartyValidation | null;
  name_source?: string | null;
  /** Data-quality warnings: role_suspect (looks like an Indian exporter), name_from_domain. */
  flags?: string[];
}

export interface TariffData {
  applied_duty_pct?: number | null;
  gst_vat_pct?: number | null;
  /** Import duty subtracted from the gap. VAT is shown but not subtracted (reclaimed by the importer). */
  total_landed_cost_add_pct?: number | null;
  /** False when no tariff source answered: the 0 % duty is unconfirmed. */
  verified?: boolean;
  /** Additional duty on Indian goods inside applied_duty_pct (US Section 301 …). */
  extra_duty_pct?: number | null;
  /** Where the duty comes from, in one sentence. */
  note?: string | null;
  ntb_flags?: string[];
  rules_of_origin?: string | null;
}

export interface Opportunity {
  opportunity_id: string;
  hs_code: string;
  market: string;
  arbitrage_rank: number;
  source?: string | null;
  status?: "ACTIVE" | "MARGINAL" | "EXPIRED" | "CONVERTED" | null;
  seller_candidates?: SellerCandidate[];
  buyer_signals?: BuyerSignal[];
  // Buyer × seller pair matching (backend services/trade_min/pair_match.py)
  pair_matches?: PairMatch[];
  best_match_score?: number | null;
  /** The best-match score comes from a fully verified pair. */
  best_match_verified?: boolean | null;
  // Enrichment fields returned by GET /trade-min/opportunities (EnrichedOpportunity)
  currency?: string | null;
  scanned_at?: string | null;
  demand_index?: number | null;
  price_gap_pct?: number | null;
  net_price_gap_pct?: number | null;
  active_rfq_count?: number | null;
  active_tender_count?: number | null;
  urgency_tier?: number | null;
  tariff_data?: TariffData | null;
  tariff_viable?: boolean | null;
  confidence_score?: number | null;
  /** One line per part of the confidence score (sources, live demand, tariff, suppliers, verified counterparties). */
  confidence_basis?: string[];
  expires_at?: string | null;
  // What the destination market actually pays per MT (UN Comtrade unit value
  // via the export-market actor) — the real buyer price anchor.
  price_benchmark_usd_per_mt?: number | null;
  price_benchmark_source?: string | null;
  // Scan-time counterparty check: counts over the whole opportunity, and which
  // counterparties buyer_signals / seller_candidates hold in this response.
  counterparty_counts?: Partial<Record<"buyers" | "suppliers", Record<ValidationStatus, number>>>;
  counterparty_filter?: "verified" | "all";
  // Pre-deal rescore (POST /trade-min/opportunities/{id}/rescore)
  rescored_at?: string | null;
  rescore?: OpportunityRescore | null;
  // Corridor facts from the export-market actor (UN Comtrade)
  market_avg_usd_per_mt?: number | null;
  india_to_market_usd_per_mt?: number | null;
  india_world_fob_usd_per_mt?: number | null;
  import_value_usd?: number | null;
  import_growth_pct?: number | null;
  india_share_pct?: number | null;
  competitors?: { country: string; share_pct?: number | null; unit_value_usd_per_mt?: number | null }[];
  india_price_advantage_pct?: number | null;
  freight_pct?: number | null;
  gap_suspect?: boolean;
  gap_note?: string | null;
  // Expected profit (backend services/trade_min/profit.py) — the radar's order
  profit?: OpportunityProfit | null;
  flags?: string[];
  corridor_deals?: { deal_id: string; status: string; opportunity_id?: string | null }[];
  data_period?: string | null;
  market_data_flags?: string[];
  export_policy?: {
    status?: string; severity?: "block" | "review" | "info"; message?: string;
    destination_severity?: string | null; destination_message?: string | null;
  } | null;
  market_check?: { verdict?: "go" | "caution" | "avoid" | "unchecked"; summary?: string; checked_at?: string | null } | null;
  import_requirements?: string[];
  scan_cost?: { runs: number; usd: number } | null;
  readiness?: ReadinessCheck[];
}

export interface ReadinessCheck {
  key: string;
  label: string;
  status: "ok" | "warn" | "fail";
  detail: string;
}

export interface OpportunityProfit {
  buyer_min_cif_usd_per_mt?: number | null;
  supplier_max_fob_usd_per_mt?: number | null;
  buyer_price_usd_per_mt?: number | null;
  buyer_price_basis?: "buyer_quote" | "price_book" | "india_exports" | "india_to_market" | "market_average" | null;
  buyer_price_note?: string | null;
  supplier_price_usd_per_mt?: number | null;
  supplier_price_basis?: "supplier_quote" | "price_book" | "supplier_listings" | "mandi" | "india_export_average" | null;
  supplier_price_note?: string | null;
  landed_cost_usd_per_mt?: number | null;
  freight_usd_per_mt?: number | null;
  margin_usd_per_mt?: number | null;
  margin_pct?: number | null;
  container_mt: number;
  margin_per_container_usd?: number | null;
  lot_mt: number;
  lot_basis: string;
  p_close?: number | null;
  p_close_basis: string[];
  expected_profit_usd?: number | null;
  estimated: boolean;
  meets_floor?: boolean | null;
  margin_floor_pct?: number | null;
  expected_profit_low_usd?: number | null;
  expected_profit_high_usd?: number | null;
  range_basis?: string | null;
  incentive_usd_per_mt?: number | null;
  incentive_basis?: string | null;
  /** What the rates on file would add once staff confirm eligibility; never part of the margin. */
  incentive_potential_usd_per_mt?: number | null;
  incentive_potential_basis?: string | null;
  /** Freight at the public container index of the region: a stress test, not this lane's price. */
  freight_benchmark_usd_per_mt?: number | null;
  freight_benchmark_note?: string | null;
  margin_at_freight_benchmark_usd_per_mt?: number | null;
  freight_basis?: string | null;
  container_type?: string;
  supplier_price_low_usd_per_mt?: number | null;
  supplier_price_high_usd_per_mt?: number | null;
  usd_inr?: number | null;
  usd_inr_source?: string | null;
  mandi_trend?: { direction: "rising" | "falling" | "flat"; change_pct: number; days: number; points: number; advice: string } | null;
  annual_potential_usd?: number | null;
  annual_basis?: string | null;
  correction_factor?: number | null;
  correction_basis?: string | null;
  missing?: { what: string; how: string; action: string }[];
}

// GET /trade-min/profit-inputs — the running or last refresh of the real prices behind the profit.
export interface ProfitInputsState {
  running: boolean;
  started_at?: string;
  finished_at?: string;
  by?: string;
  error?: string | null;
  steps?: Record<string, { status: "running" | "ok" | "fresh" | "failed"; detail: string }>;
  opportunities?: number;
  changed?: number;
  runs?: number;
  usd?: number;
}

// RoDTEP / RoSCTL / duty drawback of one HS code (GET / PUT /trade-min/incentives).
export interface ExportIncentive {
  hs_code: string;
  rodtep_pct: number;
  rodtep_cap_usd_per_mt?: number | null;
  rodtep_valid_until?: string | null;
  drawback_pct: number;
  drawback_cap_usd_per_mt?: number | null;
  rosctl_pct: number;
  rosctl_cap_usd_per_mt?: number | null;
  eligible_confirmed: boolean;
  confirmed_by?: string | null;
  source?: string | null;
  note?: string | null;
}

// GET /trade-min/scan/report — what the last scan did per product × market.
export interface ScanCorridorResult {
  hs_code: string;
  market: string;
  result: "opportunity" | "dropped" | "error";
  reason: string;
  opportunity_id?: string | null;
}

export interface ScanReport {
  scan_id: string;
  started_at: string;
  finished_at?: string | null;
  corridors: ScanCorridorResult[];
  opportunities: number;
  dropped: number;
  errors: number;
}

export interface RescorePair {
  buyer: string;
  seller: string;
  before: { score: number; grade: MatchGrade; confidence: number };
  after: { score: number; grade: MatchGrade; confidence: number };
  still_needed: string[];
  blockers: string[];
}

export interface OpportunityRescore {
  at: string;
  pairs: RescorePair[];
  changes: string[];
  note: string;
}

// GET /trade-min/sources — which demand / buyer / seller / enrichment sources
// the scanner can reach right now (incl. the PortLess-owned Apify actors).
export type SourceMode = "live" | "stub" | "open";
export type SourceRole = "demand" | "buyers" | "sellers" | "tariff" | "enrichment" | "screening";

/** A buyer or supplier a scan found (GET /trade-min/buyers | /trade-min/suppliers) —
 *  kept whether or not the scan produced an opportunity or a deal. */
// A staff decision on a counterparty whose sanctions screening returned "review".
export interface ScreeningReview {
  decision: "clear" | "fail";
  reason: string;
  by: string;
  at: string;
  previous_sanctions: string;
  previous_reason?: string | null;
  evidence_url?: string | null;
  /** A first "clear" waiting for a second, different person (two-person rule). */
  pending?: boolean;
}

// A staff note on a company, optionally with a follow-up date (company_notes.py).
export interface CompanyRelation {
  kind: "buys" | "wants" | "sells" | "makes" | "stopped" | "supplies" | "buys_from" | "holds";
  what: string;
  sentence: string;
  hs_code?: string;
  source?: string;
  at: string;
}

export interface CompanyNote {
  note_id: string;
  text: string;
  by: string;
  at: string;
  remind_at?: string | null;
  done_at?: string | null;
  done_by?: string | null;
}

export interface SupplierDocumentRecord {
  doc_id: string;
  kind: string;
  filename: string;
  valid_until?: string | null;
}

export interface Counterparty {
  documents?: SupplierDocumentRecord[];
  bank_verified_at?: string | null;
  id: string;
  role: "buyer" | "supplier";
  name: string;
  country: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  contact_url: string | null;
  source: string;
  sources: string[];
  fit_score: number | null;
  fit_reason: string | null;
  gstin: string | null;
  iec: string | null;
  /** Suppliers: USD/MT when the source states a price. */
  estimated_fob_price_usd: number | null;
  hs_codes: string[];
  markets: string[];
  /** Every opportunity a scan ever found it in (history). */
  opportunity_ids: string[];
  /** Those the Opportunity Radar lists now; null when the server could not tell. */
  open_opportunity_ids?: string[] | null;
  /** "opportunity <id>" or why the latest scan produced none. */
  last_outcome: string;
  times_seen: number;
  first_seen_at: string;
  last_seen_at: string;
  validation?: CounterpartyValidation | null;
  /** Data-quality flags from the scans: role_suspect, product_mismatch, name_from_domain. */
  flags?: string[];
  /** Buyers, from uploaded customs records: last arrival and the exporters it buys from now. */
  last_import_date?: string | null;
  current_suppliers?: { name: string; country?: string | null; shipments?: number | null }[];
  /** Never written to again (replied "not interested", or set by staff). */
  do_not_contact?: boolean;
  dnc_reason?: string | null;
  dnc_at?: string | null;
  // Staff decisions on a sanctions "review" result (audit trail, oldest first).
  screening_reviews?: ScreeningReview[];
  notes?: CompanyNote[];
  /** What the company said about itself in its e-mails and our notes, each with the sentence it stands on. */
  relations?: CompanyRelation[];
  /** Facts staff entered for a supplier added by hand (source "manual"). */
  manual?: Record<string, unknown> | null;
  /** Where PortLess stands with the company across every prospect and deal. */
  relationship?: CounterpartyRelationship | null;
  /** 0–100: who to work with first. */
  score?: number | null;
  score_basis?: string[];
}

export type RelationshipStage =
  | "new" | "contacted" | "replied" | "interested" | "quoted" | "in_deal" | "traded" | "declined" | "do_not_contact";

export interface CounterpartyRelationship {
  stage: RelationshipStage;
  prospects: number;
  deals_active: number;
  deals_won: number;
  contacted?: number;
  replied?: number;
  reply_rate?: number | null;
  interested?: number;
  declined?: number;
  quotes?: number;
  last_contact_at?: string | null;
  last_reply_at?: string | null;
  last_quote_usd_per_mt?: number | null;
  last_quote_at?: string | null;
  target_price_usd_per_mt?: number | null;
  requirement?: string | null;
  quote_vs_median_pct?: number | null;
}

// GET /trade-min/{buyers|suppliers}/{id}/profile — one company, everything needed to act on it.
export interface CounterpartyEngagement {
  deal_id: string;
  hs_code: string;
  market?: string | null;
  deal_status: string;
  prospect: boolean;
  as: "candidate" | "quote" | "party";
  status: string;
  last_at?: string | null;
  reply?: string | null;
  target_price_usd_per_mt?: number | null;
  offer?: string | null;
  price_usd_per_mt?: number | null;
  moq_mt?: number | null;
  lead_time_days?: number | null;
}

export interface CounterpartyEvent {
  at: string;
  kind: string;
  text: string;
  deal_id?: string | null;
}

export interface CounterpartyAction {
  kind: "blocked" | "open_deal" | "add_to_prospect" | "open_opportunity" | "check" | "find_contact" | "follow_up" | string;
  label: string;
  deal_id?: string;
  opportunity_id?: string;
}

/** What an upload of US customs records brought. */
export interface CustomsImportReport {
  added: number;
  updated: number;
  skipped: number;
  importers: { id: string; name: string; new: boolean; annual_mt: number | null; shipments: number | null;
    last_import: string | null; suppliers: { name: string; country?: string | null; shipments?: number | null }[];
    email: string | null; do_not_contact: boolean }[];
  /** Importers without an e-mail, biggest first, for the contact finder. */
  find_contacts: string[];
  period?: { from: string | null; to: string | null } | null;
  note?: string | null;
}

export interface CounterpartyProfile {
  company: Counterparty;
  /** How much it buys (import records or its own words). */
  volume?: { line?: string | null; potential?: { annual_mt?: number | null; next_order_due?: string | null } | null } | null;
  engagements: CounterpartyEngagement[];
  /** Every e-mail with the company across its prospects and deals, newest first. */
  correspondence?: { deal_id: string; email_id: string; direction: string; address: string; subject: string;
    status: string; kind?: string | null; at?: string | null }[];
  timeline: CounterpartyEvent[];
  open_prospects: { deal_id: string; hs_code: string; market?: string | null; buyers: number; quotes: number; created_at?: string | null }[];
  next_actions: CounterpartyAction[];
  blocked_reason?: string | null;
}

// GET /trade-min/directory/{buyers|suppliers}/page — one page of the directory with the total.
export interface DirectoryPage {
  items: Counterparty[];
  total: number;
  offset: number;
  limit: number;
  sort: string;
  order: "asc" | "desc";
}

// GET /trade-min/directory/summary — the book at a glance.
export interface DirectoryRoleSummary {
  total: number;
  stages: Record<string, number>;
  verified: number;
  contactable: number;
  do_not_contact: number;
  new_this_week: number;
  new_by_product: [string, number][];
  new_by_country: [string, number][];
  hot: { id: string; name: string; country?: string | null; stage?: string; at: string; score?: number | null }[];
  top: { id: string; name: string; country?: string | null; score?: number | null; stage?: string }[];
}

export type DirectorySummary = Record<"buyer" | "supplier", DirectoryRoleSummary>;

export interface TradeSource {
  name: string;
  label: string;
  role: SourceRole | string;
  provider: string;
  actor?: string | null;
  mode: SourceMode | string;
  detail: string;
  /** External slot: the actor is built outside /actor-pipeline (e.g. carrier tracking). */
  external?: boolean;
}

export interface TradeSourcesResponse {
  apify: {
    token_present: boolean;
    owner: string;
    ai_tier: boolean;
    max_items: number;
    /** APIFY_MAX_RUNS_PER_DAY (0 / absent = unlimited) and runs started today. */
    max_runs_per_day?: number | null;
    runs_today?: number | null;
  };
  live_count: number;
  total: number;
  sources: TradeSource[];
}

// GET/PUT /trade-min/catalogue — shared/catalogue.py
export interface ProductLine {
  product_id: string;
  hs_code: string;
  name: string;
  products: string[];
  markets: string[];
  seller_profile?: string | null;
  default_quantity_mt?: number | null;
  /** Tonnes of this product in a 20' box; light goods carry more freight per tonne. */
  container_mt?: number | null;
  container_type?: string | null;
  min_order_mt?: number | null;
  active: boolean;
  notes?: string | null;
}

export interface CatalogueCorridor {
  hs_code: string;
  name: string;
  market: string;
}

export interface CatalogueView {
  products: ProductLine[];
  updated_by?: string | null;
  updated_at?: string | null;
  corridors: CatalogueCorridor[];
  defaults: { hs_codes: string[]; markets: string[] };
  active: boolean;
}

// GET /hitl-approval/digest — shared/orchestration/digest.py
export interface DigestApprovalRow {
  count: number;
  oldest_hours: number;
  money_usd: number;
  countersign: number;
}

export interface OperatorDigest {
  generated_at: string;
  text?: string;
  approvals: {
    pending_total?: number;
    by_action?: Record<string, DigestApprovalRow>;
    oldest_hours?: number;
    items?: {
      approval_id: string;
      deal_id: string;
      action: string;
      age_hours?: number | null;
      financial_impact_usd?: number | null;
      deep_link?: string | null;
    }[];
  };
  deals: {
    active?: number;
    by_status?: Record<string, number>;
    stalled?: { deal_id: string; status: string; hours: number }[];
    waiting_for_buyer?: number;
  };
  exceptions: {
    open_total?: number;
    by_status?: Record<string, number>;
    items?: { exception_id: string; deal_id: string; status: string; category?: string | null; age_hours?: number | null }[];
  };
  money: {
    escrows?: number;
    in_escrow?: number;
    released_total?: number;
    net_to_portless?: number;
    payouts_total?: number;
    supplier_balance_due?: number;
    unreconciled?: string[];
    disputed?: number;
    windows_open?: number;
    currency?: string;
  };
  apify: { runs_today?: number; max_runs_per_day?: number };
  warnings: string[];
}

export interface DigestSendResult {
  telegram: boolean;
  email: { to: string; outcome: string }[];
  text: string;
}

// GET /health/readiness — production readiness gate (shared/readiness.py).
export type ReadinessStatus = "ok" | "warn" | "fail";

export interface ReadinessCheck {
  id: string;
  category: string;
  label: string;
  status: ReadinessStatus;
  detail: string;
}

export interface ReadinessReport {
  profile: "dev" | "staging" | "production" | string;
  enforced: boolean;
  ready: boolean;
  fail_count: number;
  warn_count: number;
  generated_at: string;
  checks: ReadinessCheck[];
}

export interface Approval {
  approval_id: string;
  deal_id: string;
  action: string;
  summary?: string | null;
  financial_impact_usd?: number | null;
  risk_flags: string[];
  status: string;
  expires_at?: string | null;
  default_on_timeout: string;
  deep_link?: string | null;
}

/** One operator's APPROVE on a four-eyes gate (FOUR_EYES_THRESHOLD_USD). */
export interface ApprovalSignature {
  approved_by: string;
  approved_at: string;
  note?: string | null;
}

export interface ApprovalRecord {
  approval_id: string;
  deal_id: string;
  action: string;
  summary: string | null;
  financial_impact_usd: number | null;
  risk_flags: string[];
  autonomy_level: AutonomyLevel;
  status: "PENDING" | "APPROVED" | "REJECTED" | "AUTO_APPROVED" | "TIMED_OUT";
  expires_at: string | null;
  default_on_timeout: "APPROVE" | "REJECT";
  deep_link: string | null;
  callback_payload: Record<string, unknown>;
  decision: "APPROVE" | "REJECT" | null;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  modified_body: string | null;
  // Four-eyes: money gates at/above the threshold need two distinct approvers.
  required_approvals?: number;
  approvals?: ApprovalSignature[];
  approvals_remaining?: number;
  /** How the action behind an approval went: RUNNING, DONE, FAILED or LOST (the server stopped before the end). */
  callback_state?: string | null;
  callback_error?: string | null;
  /** Why the deal's own limits let it through, or why they did not. */
  limits_note?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DealException {
  exception_id: string;
  deal_id: string;
  category?: string | null;
  status: string;
  severity?: string | null;
  summary?: string | null;
  root_cause?: string | null;
  raised_at?: string | null;
  source_event?: string | null;
  decision?: string | null;
  approval_id?: string | null;
  resolution_note?: string | null;
  remediation_plan: string[];
}

export type DownstreamHealth = Record<string, string>;

// Auth
// The caller as PortLess sees them (backend GET /identity/me): auth-service's
// identity plus the organization and Portless-staff flag kept by PortLess.
export interface AuthUser {
  user_id: string;
  email: string;
  name: string;
  org_id: string | null;
  is_portless: boolean;
  created_at?: string | null;
  /** A record from before sign-in moved to auth-service — nobody can sign in as it. */
  legacy?: boolean;
}

// auth-service's TokenResponse (POST /auth/login, /auth/register, /auth/refresh-token).
export interface TokenResponse {
  access_token: string;
  token_type: string;
  user?: {
    user_id: string;
    email: string;
    name: string;
    accounts?: { account_id: string; name?: string; selected?: boolean }[];
    is_admin?: boolean;
  };
}

// Organizations (Portless platform staff only — see /identity/organizations, /identity/users)
export interface Organization {
  org_id: string;
  name: string;
  created_by: string;
  known_emails: string[];
  created_at: string;
}

export interface CreateDealRequest {
  operator_id: string;
  hs_code: string;
  market: string;
  autonomy_profile?: AutonomyLevel;
  margin_floor_pct?: number | null;
  opportunity_id?: string | null;
  parties?: Party[];
}

// Negotiation types
export interface NegotiationSession {
  negotiation_id: string;
  deal_id: string;
  trade_match_id: string;
  buyer_id: string;
  seller_id: string;
  product_code: string;
  status: "STARTED" | "ROUND" | "AGREED" | "FAILED" | "HITL_PENDING" | "ESCALATED";
  round_no: number;
  current_bid: number | null;
  current_ask: number | null;
  agreed_price: number | null;
  margin_at_current: number | null;
  hitl_required: boolean;
  created_at: string;
  updated_at: string;
}

export interface NegotiationRound {
  round_id: string;
  negotiation_id: string;
  deal_id: string;
  round_no: number;
  party: "buyer" | "supplier";
  channel: string;
  inbound_price: number | null;
  inbound_message: string | null;
  outbound_message: string;
  orchestrator_routing: string;
  margin_at_round: number | null;
  hitl_required: boolean;
  created_at: string;
}

export interface EmailHistoryRecord {
  email_id: string;
  negotiation_id: string;
  deal_id: string;
  round_no: number;
  direction: "outbound" | "inbound";
  party: "buyer" | "supplier";
  to_address: string;
  from_address: string;
  subject: string;
  body: string;
  original_body: string | null;
  approval_id: string | null;
  status:
    | "draft"
    | "pending_approval"
    | "sent"
    | "modified_sent"
    | "rejected"
    | "failed"
    | "blocked"
    | "received"
    /** Approved, but no outbound mailbox is configured — logged, NOT delivered. */
    | "logged_only"
    /** A deal notice that could not be addressed (no thread / no address). */
    | "skipped";
  /** negotiation (agent draft) · followup · notification (templated deal e-mail) · outreach_* · rfq … */
  kind?: string;
  /** For kind "notification": which deal notice (pi_issued, escrow_funded, qc_passed …). */
  notice_kind?: string | null;
  /** Why the send-time safety check refused it (status "blocked"). */
  block_reason?: string | null;
  /** Why it did not reach the counterparty (logged_only / skipped / failed). */
  delivery_note?: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NegotiationResponse {
  round: NegotiationRound;
  session: NegotiationSession;
}

export interface NegotiationEmailThread extends NegotiationSession {
  buyer_target_price: number;
  supplier_quote_price: number;
  emails: EmailHistoryRecord[];
  pending_approval_count: number;
}

/** One word for whether a counterparty e-mail arrived. */
export type EmailDelivery =
  | "delivered"
  | "logged_only"
  | "pending"
  | "skipped"
  | "failed"
  | "blocked"
  | "rejected"
  | "received";

/** GET /deals/{id}/notifications — mirrors notifications.deal_correspondence_log */
export interface CorrespondenceEntry {
  email_id: string;
  party: "buyer" | "supplier" | string;
  direction: "outbound" | "inbound";
  kind: string;
  notice_kind: string | null;
  label: string;
  stage: string | null;
  status: EmailHistoryRecord["status"];
  delivery: EmailDelivery;
  delivery_note: string | null;
  to_address: string;
  from_address: string;
  subject: string;
  body: string;
  approval_id: string | null;
  at: string;
  created_at: string;
}

export interface DealCorrespondenceLog {
  deal_id: string;
  mailbox_configured: boolean;
  notifications_enabled: boolean;
  summary: Record<string, Partial<Record<EmailDelivery, number>>>;
  entries: CorrespondenceEntry[];
}

/** Mirrors RoundRequest in agents/negotiation_agent/schemas.py: the price and the side are required. */
export interface RunRoundRequest {
  counter_price: number;
  party: "buyer" | "supplier";
  inbound_message?: string | null;
}

// Escrow, QC, Freight, Docugen — mirror services/escrow_guard/schemas.py
export type EscrowStatus =
  | "PENDING"
  | "PARTIALLY_FUNDED"
  | "FUNDED"
  | "RELEASED"
  | "REFUNDED"
  | "FAILED";
export type TrancheTrigger = "PO_ISSUED" | "QC_PASSED" | "CLEARED" | "ACCEPTED";

export interface Tranche {
  tranche_id: string;
  trigger: TrancheTrigger | string;
  pct: number;
  amount?: number | null;
  /** SUBMITTED — the proof is with the escrow provider; the money stays in
   *  escrow until the provider pays it out (Tazapay verification / the buyer
   *  accepting the Escrow.com milestone). */
  status: "PENDING" | "SUBMITTED" | "RELEASED";
  proof_refs: string[];
  ext_ref?: string | null;
  released_at?: string | null;
  submitted_at?: string | null;
  provider_item_id?: string | null;
  provider_documents?: string[];
  /** What confirmed the payout: provider / webhook / poll / staff. */
  release_source?: string | null;
}

/** Part of the buyer's money that goes back while the order goes on (services/escrow_guard/money_back.py). */
export interface MoneyBack {
  money_back_id: string;
  /** failed_goods: the goods failed the final inspection again and the buyer chooses. */
  kind: "short_loaded" | "partly_bad" | "failed_goods";
  choice?: "lower_price" | "other_supplier" | "cancel" | null;
  /** Another supplier was offered to the buyer. */
  can_replace?: boolean;
  /** The failed inspection; empty on the row for money already paid out before a cancellation. */
  inspection?: string | null;
  status: "NEEDS_FACTS" | "ASKED" | "OFFERED" | "AGREED" | "PAYING" | "PAID" | "REFUSED" | "WITHDRAWN";
  amount: number;
  /** How much less the supplier is owed because of it. */
  supplier_amount: number;
  /** The missing or the bad tonnes. */
  quantity_mt?: number | null;
  ordered_mt?: number | null;
  loaded_mt?: number | null;
  reason: string;
  paid_by?: "escrow" | "bank" | null;
  note?: string | null;
  created_at: string;
  paid_at?: string | null;
}

// GET /escrow-guard/deals/{id}/hold — EscrowResponse
export interface EscrowRecord {
  escrow_id: string;
  deal_id: string;
  provider: string;
  amount: number;
  currency: string;
  status: EscrowStatus | string;
  ext_ref?: string | null;
  client_secret?: string | null;
  funded_at?: string | null;
  funded_amount?: number | null;
  created_at: string;
  payment_method?: string | null;
  checkout_url?: string | null;
  released_total: number;
  refunded_total: number;
  fee_pct?: number | null;
  fees_total: number;
  shortfall?: number | null;
  settled_at?: string | null;
  tranches: Tranche[];
  inspection_deadline?: string | null;
  /** Goods delivered (carrier milestone / operator); window opens once proof tranches released. */
  delivery_confirmed_at?: string | null;
  inspection_opened_at?: string | null;
  /** What opened the window: delivery / proof / fallback / operator. */
  inspection_trigger?: string | null;
  buyer_accepted_at?: string | null;
  disputed: boolean;
  disputed_at?: string | null;
  provider_display?: string | null;
  /** The provider's own status word at the last read. */
  provider_status?: string | null;
  provider_checked_at?: string | null;
  /** Proof sent to the provider, payout not confirmed yet. */
  submitted_total?: number;
  money_back?: MoneyBack[];
}

// GET /escrow-guard/deals/{id}/journal — services/escrow_guard/journal.py
export interface JournalEntry {
  seq: number;
  at?: string | null;
  event: string;
  debit: string;
  credit: string;
  amount: number;
  currency: string;
  ref?: string | null;
  memo?: string | null;
}

export interface DealJournal {
  deal_id: string;
  currency: string;
  escrow_id?: string | null;
  provider?: string | null;
  entries: JournalEntry[];
  balances: Record<string, number>;
  debits_total: number;
  credits_total: number;
  balanced: boolean;
  issues: string[];
  accounts: Record<string, string>;
  generated_at: string;
}

export type PayoutKind = "supplier_payout" | "supplier_balance";

// PayoutResponse
export interface PayoutRecord {
  payout_id: string;
  deal_id: string;
  payee_id: string;
  amount: number;
  currency: string;
  status: "REQUESTED" | "PROCESSING" | "COMPLETED" | "FAILED" | string;
  ext_ref?: string | null;
  completed_at?: string | null;
  created_at: string;
  kind: PayoutKind | string;
  total_owed?: number | null;
}

// GET /escrow-guard/deals/{id}/ledger and GET /escrow-guard/ledgers
export interface AutomationRun {
  run_id: string;
  status: string;
  scope: string;
  planned?: number;
  done?: number;
  totals?: Record<string, number>;
  started_at?: string;
  finished_at?: string;
}

export interface AutomationStatus {
  database: string;
  catalogue: { sha: string; cases: number; iterations: number };
  run: AutomationRun | null;
  test_data: Record<string, number>;
  test_data_total: number;
  live_counterparties: { buyer: number; supplier: number };
}

export interface AutomationCaseRow {
  tc_id: string;
  title: string;
  phase: string;
  layer: string;
  priority: string;
  kind: string;
  iterations: number;
  status: string;
  passed: number;
  failed: number;
  duration_ms: number;
  error: string | null;
}

export interface AutomationResult {
  status: string;
  row?: Record<string, string>;
  error?: string | null;
  deal_id?: string | null;
  duration_ms?: number;
  steps: { text: string; ok: boolean; detail?: string }[];
  emails: { to: string; subject: string; body: string }[];
  transcript?: string;
}

export interface AutomationCaseDetail {
  tc_id: string;
  run_id: string | null;
  definition: { title: string; steps: string[] };
  results: AutomationResult[];
}

export interface KillSwitchState {
  paused: boolean;
  reason: string | null;
  by: string | null;
  at: string | null;
  /** Stopped only because the stored state cannot be read (database not reachable) — nobody paused. */
  unreadable?: boolean;
}

export interface AcceptanceRequest {
  approval_id: string;
  status: string;
  deal_id: string;
  escrow_id: string;
}

export interface DealLedger {
  deal_id: string;
  currency: string;
  provider?: string | null;
  escrow_id?: string | null;
  status?: string | null;
  principal: number;
  funded_amount?: number | null;
  shortfall?: number | null;
  released_total: number;
  refunded_total: number;
  outstanding: number;
  fees_total: number;
  net_to_portless: number;
  payouts_total: number;
  payouts_pending: number;
  available_for_payout: number;
  retained_until_acceptance?: number;
  supplier_owed?: number | null;
  supplier_balance_due?: number | null;
  realized_margin?: number | null;
  /** PortLess's own costs booked per deal (freight, inspection, insurance, escrow fee, CHA, documents …). */
  portless_costs?: Record<string, number>;
  portless_costs_basis?: Record<string, string>;
  portless_costs_total?: number;
  tranches: Tranche[];
  payouts: PayoutRecord[];
  inspection_deadline?: string | null;
  disputed: boolean;
  settled: boolean;
  reconciled: boolean;
  issues: string[];
}

export interface QcRecord {
  qc_id: string;
  deal_id: string;
  provider: string;
  status: "BOOKED" | "IN_PROGRESS" | "PASSED" | "FAILED";
  report_url: string | null;
  booked_at: string;
}

export type FreightMilestone = "DEPARTED" | "IN_TRANSIT" | "ARRIVED" | "CLEARED" | "DELIVERED";

export interface FreightRecord {
  tpo_id: string;
  deal_id: string;
  provider: string;
  status: "BOOKED" | "IN_TRANSIT" | "ARRIVED" | "CLEARED" | "DELIVERED";
  bl_number: string | null;
  eta: string | null;
  container_number?: string | null;
  last_milestone?: FreightMilestone | string | null;
  last_milestone_at?: string | null;
  delivered_at?: string | null;
}

// POST /shield-link/freight/{ref}/milestone
export interface RecordMilestoneRequest {
  milestone: FreightMilestone;
  location?: string | null;
  timestamp?: string | null;
  notes?: string | null;
  source?: string;
  /** Seal number(s) on the bill of lading — must match the inspector's seal. */
  seal_numbers?: string[];
  container_number?: string | null;
}

// POST /shield-link/deals/{id}/track
export interface TrackingPollResult {
  status: "no_booking" | "no_reference" | "stub" | "source_refused" | "unchanged" | "ok" | "no_event" | "error" | "ignored" | string;
  deal_id: string;
  tpo_id?: string;
  milestone?: string;
  error?: string;
  /** Why the carrier lookup was refused (status "source_refused"). */
  detail?: string;
}

export interface DocumentRecord {
  document_id: string;
  deal_id: string;
  document_type: string;
  status: string;
  file_url: string | null;
  created_at: string;
}

// Match score — mirrors shared/domain/models.py MatchScore (the CMS formula's
// actual components: arbitrage / proximity / reliability, not price/margin/risk).
export interface MatchScore {
  composite_score: number;
  arbitrage_score: number;
  proximity_score: number;
  reliability_score: number;
  gatekeeper_passed?: boolean;
}

// DealMaker contracts (PI/PO) for a deal — GET /dealmaker/deals/{id}/documents.
// storage_uri is a Google Drive webViewLink when Drive is configured.
export interface DealmakerContract {
  status: string;
  storage_uri?: string | null;
  total_value?: number | null;
  agreed_price?: number | null;
  issued_at?: string | null;
}
export interface DealmakerDealDocuments {
  deal_id: string;
  pi: (DealmakerContract & { pi_id: string }) | null;
  po: (DealmakerContract & { po_id: string }) | null;
}

// SSE event
export interface ApprovalStreamEvent {
  event: string;
  data: ApprovalRecord;
}

// Resolve payload
export interface ResolveApprovalRequest {
  decision: "APPROVE" | "REJECT";
  resolved_by: string;
  note?: string;
  modified_body?: string;
}

// ── Trade compliance (GET /deals/{id}/compliance) ──────────────────────────
export type ComplianceSeverity = "block" | "review" | "info";

export interface ComplianceFinding {
  code: string;
  severity: ComplianceSeverity;
  message: string;
  data?: Record<string, unknown>;
}

export interface ComplianceCheck {
  stage: string;
  status: "clear" | "review" | "block";
  findings: ComplianceFinding[];
  checked_at: string;
}

export interface LoadingRecord {
  container_numbers: string[];
  seal_numbers: string[];
  loaded_quantity_mt?: number | null;
  lines?: { line_no: number; loaded_mt: number }[];
  hs_code?: string | null;
  goods_description?: string | null;
  inspector_ref?: string | null;
  photos: string[];
  container_surveys?: ContainerSurvey[];
  source: string;
  recorded_at: string;
}

/** GET /deals/{id}/profit — from sale value to PortLess's profit, line by line. */
export interface ProfitCostLine {
  key: string;
  label: string;
  usd: number;
  per_mt: number;
  pct_of_sale: number;
  /** actual = provider fee / escrow charge; incurred = booked, valued at the estimate; estimate = not yet incurred */
  status: "actual" | "incurred" | "estimate";
}

export interface DealProfit {
  deal_id: string;
  quantity_mt: number;
  currency: string;
  sale_value: number;
  buyer_price_per_mt: number;
  sale_basis: string;
  supplier_cost: number;
  supplier_price_per_mt: number;
  supplier_basis: string;
  gross_spread: number;
  gross_spread_pct: number;
  costs: ProfitCostLine[];
  costs_total: number;
  costs_pct: number;
  net_profit: number;
  net_profit_pct: number;
  realized_margin?: number | null;
  estimates_left: number;
}

export interface ComplianceRecord {
  deal_id: string;
  trade: ComplianceCheck | null;
  shipment: ComplianceCheck | null;
  payer: ComplianceCheck | null;
  loading: LoadingRecord | null;
  bl_seal_numbers: string[];
  holds: string[];
  cleared_holds: string[];
  updated_at: string;
}

// POST /shield-link/deals/{id}/loading
export interface LoadingRecordRequest {
  container_numbers: string[];
  seal_numbers: string[];
  loaded_quantity_mt?: number | null;
  /** Several products in one order: what was loaded of each. */
  lines?: { line_no: number; loaded_mt: number }[];
  hs_code?: string | null;
  goods_description?: string | null;
  inspector_ref?: string | null;
  photos?: string[];
  container_surveys?: ContainerSurvey[];
  source?: string;
}

/** Empty-container survey of one box before stuffing. */
export interface ContainerSurvey {
  container: string;
  status: "passed" | "rejected";
  surveyor?: string;
  defects?: string;
}
