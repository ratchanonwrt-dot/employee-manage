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
