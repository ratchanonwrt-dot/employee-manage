import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManagePaymentAgents, loadPaymentAgents } from "@/lib/paymentAgents";
import PaymentAgentsClient, { type HolderCandidate } from "@/components/PaymentAgentsClient";

export default async function PaymentAgentsPage() {
  const session = await getServerSession(authOptions);
  if (!(await canManagePaymentAgents(session!.user.role!))) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <p className="text-lg font-bold text-gray-400">ไม่มีสิทธิ์เข้าถึงหน้านี้</p>
      </div>
    );
  }

  const agents = await loadPaymentAgents();
  // Anyone current with an account number can become an agent, except people
  // who already are one (one agent per account holder).
  const taken = new Set(agents.map((a) => a.holderId));
  const select = { id: true, name: true, bankName: true } as const;
  const where = { isActive: true, bankAccountNumber: { not: null }, NOT: { bankAccountNumber: "" } };
  const [branch, factory] = await Promise.all([
    prisma.employee.findMany({ where, select, orderBy: { name: "asc" } }),
    prisma.factoryEmployee.findMany({ where, select, orderBy: { name: "asc" } }),
  ]);
  const candidates: HolderCandidate[] = [
    ...branch.filter((e) => !taken.has(e.id)).map((e) => ({ id: e.id, name: e.name.trim(), bankName: e.bankName ?? "", type: "branch" as const })),
    ...factory.filter((e) => !taken.has(e.id)).map((e) => ({ id: e.id, name: e.name.trim(), bankName: e.bankName ?? "", type: "factory" as const })),
  ];

  return <PaymentAgentsClient agents={agents} candidates={candidates} />;
}
