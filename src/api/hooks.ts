import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_BASE_PATH, SESSION_EVENT, TOKEN_KEY } from "./client";
import { isAutomationMode } from "@/lib/automationMode";
import {
  ApprovalsApi,
  AutonomyApi,
  CatalogueApi,
  CounterpartiesApi,
  DealmakerApi,
  DealsApi,
  DigestApi,
  DocugenApi,
  EscrowApi,
  ExceptionsApi,
  HealthApi,
  MatchApi,
  NegotiationApi,
  OpportunitiesApi,
  OrganizationsApi,
  ShieldApi,
  SourcingApi,
  MatchApi2,
  LearningApi,
  type AutonomyPolicyUpdate,
  type CounterpartyFilters,
  type HsPolicyStatus,
} from "./endpoints";
import type {
  AcceptanceRequest,
  EscrowRecord,
  LoadingRecordRequest,
  ApprovalRecord,
  BuyerCandidate,
  CreateDealRequest,
  ProductLine,
  RecordMilestoneRequest,
  ResolveApprovalRequest,
  UpdatePartyRequest,
} from "./types";

// ── Health ──────────────────────────────────────────────────────────────────

export function useGatewayHealth() {
  return useQuery({ queryKey: ["health", "gateway"], queryFn: HealthApi.gateway });
}

export function useDownstreamHealth() {
  return useQuery({
    queryKey: ["health", "downstream"],
    queryFn: HealthApi.downstream,
    refetchInterval: 10000,
  });
}

// Production readiness report — pure environment inspection, cheap to poll.
export function useReadiness() {
  return useQuery({
    queryKey: ["health", "readiness"],
    queryFn: HealthApi.readiness,
    refetchInterval: 30000,
  });
}

// ── Deals ───────────────────────────────────────────────────────────────────

export function useDeals(status?: string) {
  return useQuery({
    queryKey: ["deals", status ?? "all"],
    queryFn: () => DealsApi.list(status),
    refetchInterval: 15000,
  });
}

export function useLearning() {
  return useQuery({ queryKey: ["learning"], queryFn: LearningApi.learning, refetchInterval: 60000 });
}

export function useAddKnowledgeNote() {
  return useMutation({ mutationFn: LearningApi.addNote });
}

export function useKnowledgeSearch(q: string) {
  return useQuery({
    queryKey: ["knowledge-search", q],
    queryFn: () => LearningApi.search(q),
    enabled: q.trim().length >= 2,
  });
}

export function useMatchBoard(dealId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["deal", dealId, "match-board"],
    queryFn: () => MatchApi2.board(dealId as string),
    enabled: Boolean(dealId) && enabled,
    refetchInterval: 30000,
  });
}

/** The deal's supplier commitment (is the inspection waiting for the facility address?). */
export function useSupplierCommitment(dealId: string, enabled = true) {
  return useQuery({ queryKey: ["supplier-commitment", dealId], queryFn: () => DealsApi.supplierCommitment(dealId), enabled });
}

/** Buy / sell / profit per deal for the Deal Board. */
export function useBoardMoney() {
  return useQuery({ queryKey: ["deals", "board-money"], queryFn: () => DealsApi.boardMoney(), refetchInterval: 60000 });
}

/** The concession ladder of a deal's negotiation (needs our offer and the supplier's price). */
export function useConcessionLadder(dealId: string, enabled = true) {
  return useQuery({ queryKey: ["concession-ladder", dealId], queryFn: () => DealsApi.concessionLadder(dealId), enabled, retry: false });
}

/** USD/INR for showing an Indian supplier's INR figure beside the USD price (hourly). */
export function useUsdInr() {
  return useQuery({ queryKey: ["fx", "usd-inr"], queryFn: () => DealsApi.usdInr(), staleTime: 3_600_000 });
}

/** The prospect desk: every open prospect with its worth, whose move it is and the next moves. */
export function useProspectDesk() {
  return useQuery({
    queryKey: ["prospect-desk"],
    queryFn: () => MatchApi2.desk(),
    refetchInterval: 60000,
  });
}

/** Park / unpark / drop a prospect from the desk. */
export function useProspectControl() {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ["prospect-desk"] });
    qc.invalidateQueries({ queryKey: ["deals"] });
  };
  return {
    park: useMutation({ mutationFn: ({ dealId, reason, until }: { dealId: string; reason: string; until?: string }) =>
      MatchApi2.park(dealId, reason, until), onSuccess: done }),
    unpark: useMutation({ mutationFn: (dealId: string) => MatchApi2.unpark(dealId), onSuccess: done }),
    retrySends: useMutation({ mutationFn: (dealId: string) => MatchApi2.retrySends(dealId), onSuccess: done }),
    drop: useMutation({ mutationFn: ({ dealId, reason }: { dealId: string; reason: string }) =>
      MatchApi2.drop(dealId, reason), onSuccess: done }),
  };
}

export function useMatchActions(dealId: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["deal", dealId] });
    qc.invalidateQueries({ queryKey: ["deals"] });
    qc.invalidateQueries({ queryKey: ["approvals"] });
  };
  const evaluate = useMutation({ mutationFn: () => MatchApi2.evaluate(dealId), onSuccess: invalidate });
  const offer = useMutation({
    mutationFn: (p: { candidateId: string; offerId: string }) => MatchApi2.indicativeOffer(dealId, p.candidateId, p.offerId),
    onSuccess: invalidate,
  });
  const confirm = useMutation({
    mutationFn: (p: { candidateId: string; offerId: string }) => MatchApi2.confirm(dealId, p.candidateId, p.offerId),
    onSuccess: invalidate,
  });
  const setRequirement = useMutation({
    mutationFn: (p: { candidateId: string; req: import("./types").BuyerRequirement }) =>
      MatchApi2.setRequirement(dealId, p.candidateId, p.req),
    onSuccess: invalidate,
  });
  const addOffer = useMutation({
    mutationFn: (offer: import("./types").SupplierOffer) => MatchApi2.addOffer(dealId, offer),
    onSuccess: invalidate,
  });
  const bestAndFinal = useMutation({ mutationFn: () => MatchApi2.bestAndFinal(dealId), onSuccess: invalidate });
  return { evaluate, offer, confirm, setRequirement, addOffer, bestAndFinal };
}

export function useDealRfqs(dealId: string | undefined) {
  return useQuery({
    queryKey: ["deal", dealId, "rfqs"],
    queryFn: () => SourcingApi.rfqs(dealId as string),
    enabled: Boolean(dealId),
    refetchInterval: 30000,
  });
}

export function useDealQuotes(dealId: string | undefined) {
  return useQuery({
    queryKey: ["deal", dealId, "quotes"],
    queryFn: () => SourcingApi.quotes(dealId as string),
    enabled: Boolean(dealId),
    refetchInterval: 30000,
  });
}

export function useDeal(dealId: string | undefined) {
  return useQuery({
    queryKey: ["deal", dealId],
    queryFn: () => DealsApi.get(dealId as string),
    enabled: Boolean(dealId),
  });
}

export function useCreateDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateDealRequest) => DealsApi.create(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      // The source opportunity flips to CONVERTED server-side — refetch so
      // the radar's "Start Deal" button reflects that without a manual reload.
      qc.invalidateQueries({ queryKey: ["opportunities"] });
    },
  });
}

// Operator correction of a deal party's identity / contact.
export function useUpdateParty(dealId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ role, payload }: { role: "buyer" | "supplier"; payload: UpdatePartyRequest }) =>
      DealsApi.updateParty(dealId, role, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal", dealId] });
      qc.invalidateQueries({ queryKey: ["supplier-commitment", dealId] });
      qc.invalidateQueries({ queryKey: ["deals"] });
    },
  });
}

// Run the Apify contact finder + sanctions screening on the deal's parties.
export function useEnrichDeal(dealId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opts?: { screen?: boolean; contacts?: boolean }) =>
      DealsApi.enrich(dealId, opts),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal", dealId] });
      qc.invalidateQueries({ queryKey: ["deals"] });
    },
  });
}

// Every dated fact of the deal (status changes, gates, e-mails, documents,
// orders, money, exceptions, outreach) — the Timeline tab.
export function useDealTimeline(dealId: string | undefined, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["deal-timeline", dealId],
    queryFn: () => DealsApi.timeline(dealId as string),
    enabled: Boolean(dealId) && (options?.enabled ?? true),
    refetchInterval: 20000,
  });
}

// Correspondence log: what the buyer and the supplier were told, and whether it arrived.
export function useDealNotifications(dealId: string | undefined, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["deal-notifications", dealId],
    queryFn: () => DealsApi.notifications(dealId as string),
    enabled: Boolean(dealId) && (options?.enabled ?? true),
    refetchInterval: 20000,
  });
}

// Buyer outreach funnel actions: contact the next candidates / skip one / add one.
export function useOutreach(dealId: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["deal", dealId] });
    qc.invalidateQueries({ queryKey: ["deals"] });
    qc.invalidateQueries({ queryKey: ["approvals"] });
    qc.invalidateQueries({ queryKey: ["deal-timeline", dealId] });
  };
  const start = useMutation({
    mutationFn: () => DealsApi.startOutreach(dealId),
    onSuccess: invalidate,
  });
  const skip = useMutation({
    mutationFn: (candidateId: string) => DealsApi.skipBuyerCandidate(dealId, candidateId),
    onSuccess: invalidate,
  });
  const add = useMutation({
    mutationFn: (candidate: BuyerCandidate) => DealsApi.addBuyerCandidate(dealId, candidate),
    onSuccess: invalidate,
  });
  return { start, skip, add };
}

export function useUpdateDealStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      dealId,
      targetStatus,
      reason,
    }: {
      dealId: string;
      targetStatus: string;
      reason?: string;
    }) => DealsApi.updateStatus(dealId, targetStatus, reason),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["deal", vars.dealId] });
    },
  });
}

// ── Opportunities ────────────────────────────────────────────────────────────

export type CounterpartyView = "verified" | "all";
const COUNTERPARTY_VIEW_KEY = "portless.radar.counterparties";

/** The radar's "Verified only / All" counterparty toggle — remembered in this browser.
 *  Default verified: only buyers / suppliers that passed the scan-time check. */
export function getCounterpartyView(): CounterpartyView {
  try {
    return localStorage.getItem(COUNTERPARTY_VIEW_KEY) === "all" ? "all" : "verified";
  } catch {
    return "verified";
  }
}

export function setCounterpartyView(view: CounterpartyView): void {
  try {
    localStorage.setItem(COUNTERPARTY_VIEW_KEY, view);
  } catch {
    // storage unavailable: the toggle still applies to this page
  }
}

export function useOpportunities(counterparties: CounterpartyView = "verified") {
  return useQuery({
    queryKey: ["opportunities", counterparties],
    queryFn: () => OpportunitiesApi.list(counterparties),
  });
}

/** Pre-deal rescore of an opportunity's best buyer × seller pairs. */
export function useRescoreOpportunity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, view }: { id: string; view?: CounterpartyView }) => OpportunitiesApi.rescore(id, view),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["opportunities"] }),
  });
}

/** The refresh of the real prices behind the profit; the radar reloads when it ends. */
export function useProfitInputs() {
  const qc = useQueryClient();
  const wasRunning = useRef(false);
  const query = useQuery({
    queryKey: ["profit-inputs"],
    queryFn: OpportunitiesApi.profitInputs,
    refetchInterval: (q) => (q.state.data?.running ? 5000 : false),
  });
  const running = Boolean(query.data?.running);
  useEffect(() => {
    if (wasRunning.current && !running) qc.invalidateQueries({ queryKey: ["opportunities"] });
    wasRunning.current = running;
  }, [running, qc]);
  return query;
}

export function useRefreshProfitInputs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: OpportunitiesApi.refreshProfitInputs,
    onSuccess: (state) => qc.setQueryData(["profit-inputs"], state),
  });
}

/** Staff confirm that PortLess can claim the rates on file; the radar then counts them as income. */
export function useConfirmIncentive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (hsCode: string) => {
      const digits = hsCode.replace(/\D/g, "");
      const entries = await OpportunitiesApi.incentives();
      const entry = entries
        .filter((e) => digits.startsWith(e.hs_code))
        .sort((a, b) => b.hs_code.length - a.hs_code.length)[0];
      if (!entry) throw new Error(`No incentive rate on file for HS ${hsCode}`);
      return OpportunitiesApi.putIncentive({ ...entry, eligible_confirmed: true });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["opportunities"] }),
  });
}

/** Fetch the originating opportunity of a deal (record persists as CONVERTED).
 *  retry disabled: a 404 (e.g. in-memory store cleared by a server restart)
 *  should immediately fall back to the deal's own snapshot, not spin. */
export function useOpportunity(opportunityId: string | null | undefined) {
  return useQuery({
    queryKey: ["opportunity", opportunityId],
    queryFn: () => OpportunitiesApi.get(opportunityId as string),
    enabled: Boolean(opportunityId),
    retry: false,
    staleTime: 5 * 60 * 1000, // converted opportunities are immutable
  });
}

// Data-source status for the Opportunity Radar header (live / stub / open).
export function useTradeSources() {
  return useQuery({
    queryKey: ["trade-sources"],
    queryFn: OpportunitiesApi.sources,
    staleTime: 60 * 1000,
  });
}

const WORLDWIDE_KEY = "portless.scan.worldwide";

/** The "Worldwide" scan toggle: also search buyers and suppliers in every country.
 *  Remembered in this browser; every scan button reads it. Default on. */
export function getWorldwideSearch(): boolean {
  try {
    return localStorage.getItem(WORLDWIDE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setWorldwideSearch(on: boolean): void {
  try {
    localStorage.setItem(WORLDWIDE_KEY, String(on));
  } catch {
    // storage unavailable: the toggle still applies to this page's scans
  }
}

export function useScanOpportunities() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["scan"],
    mutationFn: (
      opts: {
        worldwide?: boolean;
        // A scan for one chosen product (HS picker): its code, the markets to search and the
        // product name the Apify search uses. Without them the scan runs the catalogue / defaults.
        hs_codes?: string[];
        target_markets?: string[];
        product_names?: Record<string, string>;
      } | void,
    ) =>
      OpportunitiesApi.scan({
        worldwide_search: opts?.worldwide ?? getWorldwideSearch(),
        ...(opts?.hs_codes?.length ? { hs_codes: opts.hs_codes } : {}),
        ...(opts?.target_markets?.length ? { target_markets: opts.target_markets } : {}),
        ...(opts?.product_names ? { product_names: opts.product_names } : {}),
      }),
    // Even a failed / timed-out scan request has already stored what it found
    // (the backend keeps scanning and recording), so refresh either way.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["opportunities"] });
      qc.invalidateQueries({ queryKey: ["counterparties"] });
      qc.invalidateQueries({ queryKey: ["scan-report"] });
    },
  });
}

/** Confirm an HS code's export policy from the radar (staff); the list re-reads it. */
export function useConfirmHsPolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ hs, status, note, licenceRef }: { hs: string; status: HsPolicyStatus; note: string; licenceRef?: string }) =>
      OpportunitiesApi.confirmHsPolicy(hs, status, note, licenceRef),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["opportunities"] }),
  });
}

/** The last scan's per-corridor result: opportunity, or why it was dropped. */
export function useScanReport() {
  return useQuery({
    queryKey: ["scan-report"],
    queryFn: () => OpportunitiesApi.scanReport(),
    staleTime: 30_000,
  });
}

/** Buyers or suppliers the scanner found — independent of opportunities and deals.
 *  Polls every 10 s while a scan is running so companies appear as they are found. */
/** Run the scan-time check now for one buyer / supplier of the directory. */
export function useValidateCounterparty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ role, id }: { role: "buyer" | "supplier"; id: string }) => CounterpartiesApi.validate(role, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["counterparties"] });
      qc.invalidateQueries({ queryKey: ["opportunities"] });
    },
  });
}

export function useCounterparties(
  role: "buyer" | "supplier",
  filters: CounterpartyFilters = {},
  options: { live?: boolean; enabled?: boolean } = {}
) {
  return useQuery({
    queryKey: ["counterparties", role, filters],
    queryFn: () => CounterpartiesApi.list(role, filters),
    refetchInterval: options.live ? 10_000 : false,
    enabled: options.enabled ?? true,
  });
}

/** Do-not-contact switch for one directory company. */
export function useContactPreference() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ role, id, doNotContact, reason }: { role: "buyer" | "supplier"; id: string; doNotContact: boolean; reason?: string }) =>
      CounterpartiesApi.setContactPreference(role, id, doNotContact, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["counterparties"] }),
  });
}

/** Notes and follow-ups on a company. */
export function useCompanyNotes() {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ["counterparty-profile"] });
    qc.invalidateQueries({ queryKey: ["counterparties"] });
  };
  return {
    add: useMutation({ mutationFn: ({ role, id, text, remindAt }: { role: "buyer" | "supplier"; id: string; text: string; remindAt?: string }) =>
      CounterpartiesApi.addNote(role, id, text, remindAt), onSuccess: done }),
    done: useMutation({ mutationFn: ({ role, id, noteId }: { role: "buyer" | "supplier"; id: string; noteId: string }) =>
      CounterpartiesApi.noteDone(role, id, noteId), onSuccess: done }),
  };
}

/** The sanctions "review" queue (staff). */
export function useScreeningReview() {
  return useQuery({ queryKey: ["counterparties", "screening-review"], queryFn: CounterpartiesApi.screeningReview });
}

/** Clear / fail one company in the review queue. */
export function useResolveScreening() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ role, id, decision, reason }: { role: "buyer" | "supplier"; id: string; decision: "clear" | "fail"; reason: string }) =>
      CounterpartiesApi.resolveScreening(role, id, decision, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["counterparties"] }),
  });
}

/** One company's profile (opened from the directory). */
export function useCounterpartyProfile(role: "buyer" | "supplier", id: string | null) {
  return useQuery({
    queryKey: ["counterparty-profile", role, id],
    queryFn: () => CounterpartiesApi.profile(role, id as string),
    enabled: Boolean(id),
  });
}

/** Add a directory company to an open prospect. */
export function useAddToProspect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ role, id, dealId }: { role: "buyer" | "supplier"; id: string; dealId: string }) =>
      CounterpartiesApi.addToProspect(role, id, dealId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["counterparty-profile"] });
      qc.invalidateQueries({ queryKey: ["counterparties"] });
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["prospect-desk"] });
    },
  });
}

/** One page of the directory with the total; the previous page stays on screen while the next loads. */
export function useDirectoryPage(
  role: "buyer" | "supplier",
  filters: CounterpartyFilters & { offset?: number; limit?: number },
  options: { live?: boolean; enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: ["counterparties", "page", role, filters],
    queryFn: () => CounterpartiesApi.page(role, filters),
    placeholderData: keepPreviousData,
    refetchInterval: options.live ? 10_000 : false,
    enabled: options.enabled ?? true,
  });
}

/** The directory at a glance. */
export function useDirectorySummary() {
  return useQuery({ queryKey: ["directory-summary"], queryFn: () => CounterpartiesApi.summary(), refetchInterval: 60000 });
}

/** Store the directory clean-up (names, roles). */
export function useCleanDirectory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => CounterpartiesApi.cleanDirectory(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["counterparties"] }),
  });
}

// ── Approvals ────────────────────────────────────────────────────────────────

export function useApprovals(status?: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["approvals", status ?? "all"],
    queryFn: () => ApprovalsApi.list(status),
    refetchInterval: 10000,
    enabled: options?.enabled ?? true,
  });
}

export function useApproval(approvalId: string | undefined) {
  return useQuery({
    queryKey: ["approval", approvalId],
    queryFn: () => ApprovalsApi.get(approvalId as string),
    enabled: Boolean(approvalId),
  });
}

export function useResolveApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      approvalId,
      payload,
    }: {
      approvalId: string;
      payload: ResolveApprovalRequest;
    }) => ApprovalsApi.resolve(approvalId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["approvals"] });
    },
  });
}

// ── Approvals SSE stream ─────────────────────────────────────────────────────

export function useApprovalStream() {
  const [events, setEvents] = useState<ApprovalRecord[]>([]);
  const [connected, setConnected] = useState(false);
  // Reconnect banner: the stream was live and dropped (or never came up) — how many tries
  // since, and a way to try again now.
  const [lostSince, setLostSince] = useState<number | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [nonce, setNonce] = useState(0);
  const qc = useQueryClient();
  // The one call that does NOT go through the gateway: a serverless gateway
  // cannot hold a stream open, so the stream is opened against the backend
  // DIRECTLY (VITE_SSE_BASE_URL, e.g. https://portless-api.onrender.com; the
  // backend's FRONTEND_URL must allow this origin). Unset, it falls back to
  // the same-origin /api path, which works with the dev proxy to a local backend.
  const baseURL = (import.meta.env.VITE_SSE_BASE_URL ?? "").trim().replace(/\/+$/, "") || API_BASE_PATH;

  useEffect(() => {
    if (isAutomationMode()) return; // the stream belongs to the live backend; pages poll here
    let es: EventSource | undefined;
    let retryTimeout: ReturnType<typeof setTimeout>;

    const connect = () => {
      es?.close();
      // EventSource can't set an Authorization header, so the token travels as
      // a query param — the backend accepts it on this one path only, and checks
      // it with auth-service like any other. Read per connect: refresh rotates it.
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) return;
      es = new EventSource(`${baseURL}/hitl-approval/stream?token=${encodeURIComponent(token)}`);

      es.onopen = () => {
        setConnected(true);
        setLostSince(null);
        setAttempts(0);
      };

      es.onmessage = (e) => {
        try {
          // The stream sends {event_type, occurred_at, approval}.
          const data = JSON.parse(e.data) as ApprovalRecord & { approval?: ApprovalRecord };
          const approval = data.approval ?? data;
          setEvents((prev) => {
            const exists = prev.find((x) => x.approval_id === approval.approval_id);
            if (exists) {
              return prev.map((x) =>
                x.approval_id === approval.approval_id ? approval : x
              );
            }
            return [approval, ...prev].slice(0, 50);
          });
          qc.invalidateQueries({ queryKey: ["approvals"] });
        } catch {
          // ignore parse errors
        }
      };

      // A backend on serverless functions cannot hold a stream open and says so: the list is
      // read every ten seconds anyway (useApprovals), so nothing is lost and nothing reconnects.
      es.addEventListener("poll", () => {
        es?.close();
        clearTimeout(retryTimeout);
        setConnected(false);
        setLostSince(null);
        setAttempts(0);
      });

      es.onerror = () => {
        setConnected(false);
        setLostSince((s) => s ?? Date.now());
        setAttempts((n) => n + 1);
        es?.close();
        clearTimeout(retryTimeout);
        retryTimeout = setTimeout(connect, 5000);
      };
    };

    // A refreshed (rotated) token: reconnect with the new one.
    const onSession = () => {
      clearTimeout(retryTimeout);
      connect();
    };

    connect();
    window.addEventListener(SESSION_EVENT, onSession);

    return () => {
      window.removeEventListener(SESSION_EVENT, onSession);
      es?.close();
      clearTimeout(retryTimeout);
    };
  }, [baseURL, qc, nonce]);

  return { events, connected, lostSince, attempts, reconnect: () => setNonce((n) => n + 1) };
}

// ── Exceptions ───────────────────────────────────────────────────────────────

export function useException(exceptionId: string | null) {
  return useQuery({
    queryKey: ["exception", exceptionId],
    queryFn: () => ExceptionsApi.get(exceptionId as string),
    enabled: Boolean(exceptionId),
  });
}

export function useExceptions() {
  return useQuery({
    queryKey: ["exceptions"],
    queryFn: ExceptionsApi.list,
    refetchInterval: 15000,
  });
}

// ── Negotiation ───────────────────────────────────────────────────────────────

export function useNegotiationSessions(dealId: string | undefined) {
  return useQuery({
    queryKey: ["negotiation-sessions", dealId],
    queryFn: () => NegotiationApi.getSessions(dealId as string),
    enabled: Boolean(dealId),
  });
}

export function useNegotiationRounds(negotiationId: string | undefined) {
  return useQuery({
    queryKey: ["negotiation-rounds", negotiationId],
    queryFn: () => NegotiationApi.getRounds(negotiationId as string),
    enabled: Boolean(negotiationId),
  });
}

export function useNegotiationEmails(negotiationId: string | undefined) {
  return useQuery({
    queryKey: ["negotiation-emails", negotiationId],
    queryFn: () => NegotiationApi.getEmails(negotiationId as string),
    enabled: Boolean(negotiationId),
    refetchInterval: 10000,
  });
}

export function useNegotiationEmailThreads(dealId?: string) {
  return useQuery({
    queryKey: ["negotiation-email-threads", dealId ?? "all"],
    queryFn: () => NegotiationApi.getEmailThreads(dealId),
    refetchInterval: 15000,
  });
}

export function useRunNegotiationRound(negotiationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: { inbound_price?: number | null; inbound_message?: string | null; party?: string }) =>
      NegotiationApi.runRound(negotiationId, req),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["negotiation-rounds", negotiationId] });
      qc.invalidateQueries({ queryKey: ["negotiation-emails", negotiationId] });
      qc.invalidateQueries({ queryKey: ["negotiation-sessions"] });
    },
  });
}

// ── Escrow ────────────────────────────────────────────────────────────────────

export function useShipment(dealId: string | undefined) {
  return useQuery({
    queryKey: ["shipment", dealId],
    queryFn: () => ShieldApi.getShipment(dealId as string),
    enabled: Boolean(dealId),
    refetchInterval: 30000,
  });
}

export function useTrackShipment(dealId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => ShieldApi.pollTracking(dealId as string),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["shipment", dealId] });
      qc.invalidateQueries({ queryKey: ["deal", dealId] });
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["approvals"] });
    },
  });
}

export function useSetInspectionPlan(dealId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (types: import("./types").InspectionType[]) => ShieldApi.setInspectionPlan(dealId as string, types),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal", dealId] });
      qc.invalidateQueries({ queryKey: ["deals"] });
    },
  });
}

export function useEscrowHold(dealId: string | undefined) {
  return useQuery({
    queryKey: ["escrow-hold", dealId],
    queryFn: () => EscrowApi.getHold(dealId as string),
    enabled: Boolean(dealId),
    refetchInterval: 15000,
  });
}

export function useDealLedger(dealId: string | undefined) {
  return useQuery({
    queryKey: ["escrow-ledger", dealId],
    queryFn: () => EscrowApi.getLedger(dealId as string),
    enabled: Boolean(dealId),
    refetchInterval: 15000,
  });
}

// Every escrow's ledger — the Money & Margin page's escrow view.
export function useEscrowLedgers() {
  return useQuery({
    queryKey: ["escrow-ledgers"],
    queryFn: EscrowApi.listLedgers,
    refetchInterval: 15000,
  });
}

// Double-entry journal of the deal (null when there is no escrow yet).
export function useDealJournal(dealId: string | undefined) {
  return useQuery({
    queryKey: ["escrow-journal", dealId],
    queryFn: () => EscrowApi.getJournal(dealId as string),
    enabled: Boolean(dealId),
    refetchInterval: 30000,
  });
}

export function useKillSwitch() {
  return useQuery({ queryKey: ["kill-switch"], queryFn: AutonomyApi.killSwitch, refetchInterval: 15000 });
}

export function useSetKillSwitch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: AutonomyApi.setKillSwitch,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["kill-switch"] }),
  });
}

export type EscrowActionKind = "accept" | "dispute" | "refund" | "open_window" | "clear_dispute" | "poll";

// Operator actions on an escrow (buyer acceptance relay, dispute, refund) —
// every one of them moves money, so the pages confirm before calling this.
export function useEscrowAction(dealId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      kind,
      escrowId,
      reason,
      actor,
    }: {
      kind: EscrowActionKind;
      escrowId: string;
      reason?: string;
      actor?: string;
    }): Promise<AcceptanceRequest | EscrowRecord> => {
      if (kind === "accept") {
        return EscrowApi.requestAcceptance(escrowId, { accepted_by: actor, notes: reason });
      }
      if (kind === "dispute") {
        return EscrowApi.dispute(escrowId, { reason: reason ?? "", raised_by: actor ?? "operator" });
      }
      if (kind === "open_window") {
        return EscrowApi.openWindow(escrowId, { reason: reason || "operator confirmed delivery" });
      }
      if (kind === "poll") {
        return EscrowApi.pollProvider(escrowId);
      }
      if (kind === "clear_dispute") {
        return EscrowApi.clearDispute(escrowId, { reason: reason || "resolved" });
      }
      return EscrowApi.requestRefund(escrowId, { reason: reason ?? "" });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["approvals"] });
      qc.invalidateQueries({ queryKey: ["escrow-hold", dealId] });
      qc.invalidateQueries({ queryKey: ["escrow-ledger", dealId] });
      qc.invalidateQueries({ queryKey: ["escrow-journal", dealId] });
      qc.invalidateQueries({ queryKey: ["escrow-ledgers"] });
      qc.invalidateQueries({ queryKey: ["deal", dealId] });
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["deal-timeline", dealId] });
    },
  });
}

// ── Shield ─────────────────────────────────────────────────────────────────────

export function useQcRecords(dealId: string | undefined) {
  return useQuery({
    queryKey: ["qc-records", dealId],
    queryFn: () => ShieldApi.getQc(dealId as string),
    enabled: Boolean(dealId),
  });
}

export function useFreightRecords(dealId: string | undefined) {
  return useQuery({
    queryKey: ["freight-records", dealId],
    queryFn: () => ShieldApi.getFreight(dealId as string),
    enabled: Boolean(dealId),
  });
}

// Operator-recorded carrier milestone (DELIVERED opens the acceptance window)
// and the on-demand carrier-tracking poll.
// Profit breakdown for one deal (404 until a buyer and supplier price exist).
export function useDealProfit(dealId: string | undefined) {
  return useQuery({
    queryKey: ["deal-profit", dealId],
    queryFn: () => DealsApi.profit(dealId as string),
    enabled: Boolean(dealId),
    refetchInterval: 30000,
    retry: false,
  });
}

// Trade compliance for one deal + re-check + supervised-loading record.
export function useDealCompliance(dealId: string | undefined) {
  return useQuery({
    queryKey: ["deal-compliance", dealId],
    queryFn: () => DealsApi.compliance(dealId as string),
    enabled: Boolean(dealId),
    refetchInterval: 30000,
  });
}

export function useComplianceActions(dealId: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["deal-compliance", dealId] });
    qc.invalidateQueries({ queryKey: ["deal", dealId] });
    qc.invalidateQueries({ queryKey: ["approvals"] });
    qc.invalidateQueries({ queryKey: ["deal-timeline", dealId] });
  };
  const recheck = useMutation({ mutationFn: () => DealsApi.complianceCheck(dealId), onSuccess: invalidate });
  const recordLoading = useMutation({
    mutationFn: (payload: LoadingRecordRequest) => ShieldApi.recordLoading(dealId, payload),
    onSuccess: invalidate,
  });
  return { recheck, recordLoading };
}

export function useFreightMilestones(dealId: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["freight-records", dealId] });
    qc.invalidateQueries({ queryKey: ["escrow-hold", dealId] });
    qc.invalidateQueries({ queryKey: ["deal", dealId] });
    qc.invalidateQueries({ queryKey: ["deals"] });
    qc.invalidateQueries({ queryKey: ["deal-timeline", dealId] });
  };
  const record = useMutation({
    mutationFn: ({ tpoId, payload }: { tpoId: string; payload: RecordMilestoneRequest }) =>
      ShieldApi.recordMilestone(tpoId, payload),
    onSuccess: invalidate,
  });
  const poll = useMutation({
    mutationFn: () => ShieldApi.pollTracking(dealId),
    onSuccess: invalidate,
  });
  return { record, poll };
}

// ── Docugen ─────────────────────────────────────────────────────────────────────

export function useDocuments(dealId: string | undefined) {
  return useQuery({
    queryKey: ["documents", dealId],
    queryFn: () => DocugenApi.getDocuments(dealId as string),
    enabled: Boolean(dealId),
  });
}

// ── DealMaker (PI / PO contracts) ──────────────────────────────────────────────

export function useDealmakerDocuments(dealId: string | undefined) {
  return useQuery({
    queryKey: ["dealmaker-documents", dealId],
    queryFn: () => DealmakerApi.getDealDocuments(dealId as string),
    enabled: Boolean(dealId),
  });
}

// ── Match Engine ──────────────────────────────────────────────────────────────

export function useMatchScore(dealId: string | undefined) {
  return useQuery({
    queryKey: ["match-score", dealId],
    queryFn: () => MatchApi.getScore(dealId as string),
    enabled: Boolean(dealId),
  });
}

// ── Autonomy policy v2 ─────────────────────────────────────────────────────────

export function useAutonomyPolicy() {
  return useQuery({ queryKey: ["autonomy-policy"], queryFn: AutonomyApi.get });
}

export function useSaveAutonomyPolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (update: AutonomyPolicyUpdate) => AutonomyApi.save(update),
    onSuccess: (data) => {
      qc.setQueryData(["autonomy-policy"], data);
    },
  });
}

// ── Catalogue / corridors ──────────────────────────────────────────────────────

export function useCatalogue() {
  return useQuery({ queryKey: ["catalogue"], queryFn: CatalogueApi.get });
}

export function useSaveCatalogue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ products, updatedBy }: { products: ProductLine[]; updatedBy?: string }) =>
      CatalogueApi.save(products, updatedBy),
    onSuccess: (data) => {
      qc.setQueryData(["catalogue"], data);
      qc.invalidateQueries({ queryKey: ["health", "readiness"] });
    },
  });
}

// ── Operator digest ───────────────────────────────────────────────────────────

export function useDigest() {
  return useQuery({ queryKey: ["digest"], queryFn: DigestApi.get, refetchInterval: 60000 });
}

export function useSendDigest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => DigestApi.send(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["digest"] }),
  });
}

// ── Organizations admin (Portless platform staff only) ─────────────────────────

export function useOrganizations() {
  return useQuery({ queryKey: ["organizations"], queryFn: OrganizationsApi.list });
}

export function useCreateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => OrganizationsApi.create(name),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["organizations"] }),
  });
}

export function useAdminUsers() {
  return useQuery({ queryKey: ["admin-users"], queryFn: OrganizationsApi.listUsers });
}

export function useAssignUserOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, orgId }: { userId: string; orgId: string }) =>
      OrganizationsApi.assignUserOrg(userId, orgId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
  });
}
