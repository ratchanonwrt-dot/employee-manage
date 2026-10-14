import type { PaymentChannel } from "@prisma/client";

// Client-safe (no prisma): labels shared by the employee edit forms, the
// payroll summary and the exports. The shared-account agents themselves live in
// the PaymentAgent table (HR adds them on /payroll/agents) — load them with
// loadPaymentAgents() in src/lib/paymentAgents.ts.

/** A transfer agent as the forms need it. `legacyChannel` = the old enum value
 * the agent replaced, so a member still stored as e.g. FLOY shows as that agent. */
export interface PaymentAgentOption {
  id: string;
  label: string;
  legacyChannel: PaymentChannel | null;
  isActive: boolean;
}

export const OWN_ACCOUNT_LABEL = "บัญชีตัวเอง";
export const CASH_LABEL = "เงินสด";

// Kept for labels of old values in change history (and anything not yet
// re-saved) — new agents never get an enum value, they're PaymentAgent rows.
export const PAYMENT_CHANNEL_LABEL: Record<PaymentChannel, string> = {
  OWN_ACCOUNT: OWN_ACCOUNT_LABEL,
  CASH: CASH_LABEL,
  FLOY: "บัญชี Floy (WIN PYE PHYO)",
  DAR: "บัญชี Dar (SANDAR MYINT)",
  WAY: "บัญชี WAY (TUN WIN HLAING)",
  YU: "บัญชี YU (YU YU NWAL)",
  NAY: "บัญชี NAY (NAY LA)",
  CHO: "บัญชี Cho (CHO CHO WIN)",
  AGENT: "ตัวแทนรับเงินโอน",
};

/** "ENT KYAW HTOO (Kyaw)" → "ENT KYAW HTOO" — the nickname already leads the label. */
export function plainName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

/** "บัญชี Kyaw (ENT KYAW HTOO)" — same shape as the original hard-coded labels. */
export function agentLabel(nickname: string, holderName: string): string {
  return `บัญชี ${nickname.trim()} (${plainName(holderName)})`;
}

/** The <select> value an employee form starts from: "AGENT:<id>" when the
 * person pays through an agent (directly, or via an old enum value the agent
 * replaced), otherwise their OWN_ACCOUNT/CASH channel. */
export function channelSelectValue(
  e: { paymentChannel: string; paymentAgentId?: string | null },
  agents: PaymentAgentOption[]
): string {
  if (e.paymentAgentId) return `AGENT:${e.paymentAgentId}`;
  const legacy = agents.find((a) => a.legacyChannel === e.paymentChannel);
  if (legacy) return `AGENT:${legacy.id}`;
  return e.paymentChannel;
}

/** Inverse of channelSelectValue — what the PATCH body sends. */
export function parseChannelSelectValue(value: string): { paymentChannel: PaymentChannel; paymentAgentId: string | null } {
  if (value.startsWith("AGENT:")) return { paymentChannel: "AGENT", paymentAgentId: value.slice(6) };
  return { paymentChannel: value as PaymentChannel, paymentAgentId: null };
}
