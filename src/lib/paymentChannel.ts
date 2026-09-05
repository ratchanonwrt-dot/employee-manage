import type { PaymentChannel } from "@prisma/client";

// Shared between the branch and factory employee edit forms and the payroll
// summary's per-channel breakdown — one place to keep the label wording (and
// the real name behind each of the five shared accounts) in sync.
export const PAYMENT_CHANNEL_OPTIONS: { value: PaymentChannel; label: string }[] = [
  { value: "OWN_ACCOUNT", label: "บัญชีตัวเอง" },
  { value: "CASH", label: "เงินสด" },
  { value: "FLOY", label: "บัญชี Floy (WIN PYE PHYO)" },
  { value: "DAR", label: "บัญชี Dar (SANDAR MYINT)" },
  { value: "WAY", label: "บัญชี WAY (TUN WIN HLAING)" },
  { value: "YU", label: "บัญชี YU (YU YU NWAL)" },
  { value: "NAY", label: "บัญชี NAY (NAY LA)" },
  { value: "CHO", label: "บัญชี Cho (CHO CHO WIN)" },
];

export const PAYMENT_CHANNEL_LABEL: Record<PaymentChannel, string> = Object.fromEntries(
  PAYMENT_CHANNEL_OPTIONS.map((o) => [o.value, o.label])
) as Record<PaymentChannel, string>;

// The real employee behind each shared account — CASH and OWN_ACCOUNT have no
// single holder, so they're absent here on purpose. Used to look up that
// person's own bank details (across BOTH Employee and FactoryEmployee, since
// they may be on either side) for the transfer-summary export, so whoever
// runs the transfer sees the actual account number, not just a channel name.
export const PAYMENT_CHANNEL_ACCOUNT_HOLDER_NAME: Partial<Record<PaymentChannel, string>> = {
  FLOY: "WIN PYE PHYO",
  DAR: "SANDAR MYINT",
  WAY: "TUN WIN HLAING",
  YU: "YU YU NWAL",
  NAY: "NAY LA",
  CHO: "CHO CHO WIN",
};
