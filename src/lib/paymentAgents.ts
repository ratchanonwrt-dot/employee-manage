import type { PaymentChannel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getPermissionMap, hasPermission } from "@/lib/rolePermissions";
import { agentLabel, type PaymentAgentOption } from "@/lib/paymentChannel";

/** One ตัวแทนรับเงินโอน with the holder's bank details read live from their
 * own employee record — the account number exists in exactly one place. */
export interface PaymentAgentInfo extends PaymentAgentOption {
  nickname: string;
  holderName: string;
  holderCategory: "สาขา" | "โรงงาน";
  holderId: string;
  holderActive: boolean;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  memberCount: number; // active staff currently paid through this agent
}

const holderSelect = { id: true, name: true, isActive: true, bankName: true, bankAccountNumber: true, bankAccountName: true } as const;

export async function loadPaymentAgents(): Promise<PaymentAgentInfo[]> {
  const agents = await prisma.paymentAgent.findMany({
    include: {
      holderEmployee: { select: holderSelect },
      holderFactoryEmployee: { select: holderSelect },
      _count: { select: { members: { where: { isActive: true } }, factoryMembers: { where: { isActive: true } } } },
    },
    orderBy: { nickname: "asc" },
  });
  // Members still stored under an old enum value (not re-saved since agents
  // moved to this table) count toward the agent that replaced it.
  const legacyCounts = new Map<string, number>();
  const legacyChannels = agents.map((a) => a.legacyChannel).filter((c): c is PaymentChannel => c != null);
  if (legacyChannels.length) {
    const where = { isActive: true, paymentAgentId: null, paymentChannel: { in: legacyChannels } };
    for (const g of [
      ...(await prisma.employee.groupBy({ by: ["paymentChannel"], where, _count: { _all: true } })),
      ...(await prisma.factoryEmployee.groupBy({ by: ["paymentChannel"], where, _count: { _all: true } })),
    ]) legacyCounts.set(g.paymentChannel, (legacyCounts.get(g.paymentChannel) ?? 0) + g._count._all);
  }

  return agents.map((a) => {
    const holder = a.holderEmployee ?? a.holderFactoryEmployee;
    const holderName = holder?.name.trim() ?? "(ไม่พบผู้ถือบัญชี)";
    return {
      id: a.id,
      nickname: a.nickname,
      label: agentLabel(a.nickname, holderName),
      legacyChannel: a.legacyChannel,
      isActive: a.isActive,
      holderName,
      holderCategory: a.holderEmployee ? "สาขา" : "โรงงาน",
      holderId: holder?.id ?? "",
      holderActive: holder?.isActive ?? false,
      bankName: holder?.bankName?.trim() ?? "",
      bankAccountNumber: holder?.bankAccountNumber?.trim() ?? "",
      bankAccountName: holder?.bankAccountName?.trim() || (holder ? holderName : ""),
      memberCount: a._count.members + a._count.factoryMembers + (a.legacyChannel ? (legacyCounts.get(a.legacyChannel) ?? 0) : 0),
    };
  });
}

/** Which agent (if any) an employee is paid through: their paymentAgentId,
 * else the agent that replaced their old enum channel. */
export function resolveAgentId(
  e: { paymentChannel: PaymentChannel; paymentAgentId: string | null },
  agentIdByLegacy: Map<PaymentChannel, string>
): string | null {
  return e.paymentAgentId ?? agentIdByLegacy.get(e.paymentChannel) ?? null;
}

export function agentIdByLegacyChannel(agents: { id: string; legacyChannel: PaymentChannel | null }[]): Map<PaymentChannel, string> {
  return new Map(agents.filter((a) => a.legacyChannel).map((a) => [a.legacyChannel as PaymentChannel, a.id]));
}

/** What the employee forms need: every active agent, plus an inactive one the
 * form's own employees still point at (so a saved value never goes blank). */
export function agentOptions(agents: PaymentAgentInfo[]): PaymentAgentOption[] {
  return agents.map(({ id, label, legacyChannel, isActive }) => ({ id, label, legacyChannel, isActive }));
}

/** Whoever may change someone's ช่องทางรับเงิน may also manage the agents behind it. */
export async function canManagePaymentAgents(role: string): Promise<boolean> {
  const map = await getPermissionMap(role as Parameters<typeof getPermissionMap>[0]);
  return hasPermission(map, "employee.edit.paymentChannel") || hasPermission(map, "factory.employee.edit.paymentChannel");
}

