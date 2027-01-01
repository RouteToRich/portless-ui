/** Customs agents (who file the Shipping Bill) and forwarders (who quote the sea freight). */
import { useQuery } from "@tanstack/react-query";
import { api } from "./client";

export interface CustomsAgent {
  agent_id: string;
  firm: string;
  licence_no: string;
  licence_valid_until: string | null;
  ports: string[];
  email: string;
  phone: string | null;
  charges_per_shipment_usd: number | null;
  charges_per_container_usd: number | null;
  licence: { state: "ok" | "soon" | "lapsed" | "no_date" | "stopped"; days_left: number | null };
  /** What the customs office last published about the licence (Mumbai and Kolkata only). */
  notice?: { status: string; since: string | null; url: string | null; stopped: boolean } | null;
  notice_checked_at?: string | null;
  /** Which of PortLess's own papers the agent holds (it must, before it may file). */
  kyc: { sent: boolean; sent_on: string | null; authorisation_ref: string | null; missing_facts: string[]; resend_needed: boolean; ok: boolean };
}
export interface Forwarder { forwarder_id: string; name: string; email: string; lanes: string[]; phone: string | null }

/** Orders with one route and ship week that forwarders were asked to price together. */
export interface SharedOffer {
  forwarder_id: string; forwarder: string; total_usd: number; per_order: Record<string, number>; valid_until: string | null; valid: boolean;
  transit_days: number | null; free_days: number | null; sailing: string | null;
  /** Less than the same orders alone; null when one of them has no price of its own yet. */
  saving_usd: number | null;
}
export interface SharedGroup {
  group_id: string; status: "asked" | "chosen"; pol: string; pod: string; leaves_from: string;
  orders: { deal_id: string; from: string; boxes: Record<string, number>; product: string; quantity_mt: number; alone_usd: number | null }[];
  asked: string[]; delivered: number; alone_usd: number | null; offers: SharedOffer[];
  chosen: { forwarder_id: string; forwarder: string; total_usd: number } | null; fell_out: string[];
}

export type AgentInput = Omit<CustomsAgent, "agent_id" | "licence" | "kyc"> & { agent_id?: string };
export type ForwarderInput = Omit<Forwarder, "forwarder_id"> & { forwarder_id?: string };

const id = encodeURIComponent;

export const PartnersApi = {
  agents: () => api.get<{ agents: CustomsAgent[] }>("/deals/cha/agents").then((r) => r.data.agents),
  saveAgent: (body: AgentInput) => api.put("/deals/cha/agents", body).then((r) => r.data),
  removeAgent: (agentId: string) => api.delete(`/deals/cha/agents/${id(agentId)}`).then((r) => r.data),
  papersSent: (agentId: string, sent_on: string, authorisation_ref: string) =>
    api.post(`/deals/cha/agents/${id(agentId)}/kyc`, { sent_on, authorisation_ref }).then((r) => r.data),
  forwarders: () => api.get<{ forwarders: Forwarder[] }>("/deals/freight/forwarders").then((r) => r.data.forwarders),
  saveForwarder: (body: ForwarderInput) => api.put("/deals/freight/forwarders", body).then((r) => r.data),
  shared: () => api.get<{ groups: SharedGroup[]; days: number }>("/deals/freight/shared").then((r) => r.data),
  chooseShared: (groupId: string, forwarderId: string) =>
    api.post<{ delivered?: boolean }>(`/deals/freight/shared/${id(groupId)}/choose/${id(forwarderId)}`, {}).then((r) => r.data),
  removeForwarder: (forwarderId: string) => api.delete(`/deals/freight/forwarders/${id(forwarderId)}`).then((r) => r.data),
};

export const useCustomsAgents = () => useQuery({ queryKey: ["customs-agents"], queryFn: PartnersApi.agents });
export const useSharedBookings = () => useQuery({ queryKey: ["shared-bookings"], queryFn: PartnersApi.shared });
export const useForwarders = () => useQuery({ queryKey: ["forwarders"], queryFn: PartnersApi.forwarders });
