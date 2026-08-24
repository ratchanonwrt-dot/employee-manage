import type { Metadata } from "next";
import CheckInClient from "@/components/CheckInClient";
import { requireCheckInDevice } from "@/lib/checkInDevice";
import { checkInAuthMode } from "@/lib/checkInAuth";

/** The shop-floor check-in screen. Deliberately OUTSIDE the (protected) route
 * group and outside middleware's matcher: nobody at a branch has a UserAccount,
 * and the tablet authenticates as a device (OTP to the shop's phone), not as a
 * person. See src/lib/checkInDevice.ts. */

export const metadata: Metadata = {
  title: "เช็คอินพนักงาน | Lamunn",
};

export const dynamic = "force-dynamic";

export default async function CheckInPage() {
  const device = await requireCheckInDevice();

  return (
    <CheckInClient
      initialBranch={device ? { code: device.branchCode, name: device.branchName } : null}
      initialPending={Boolean(device && !device.approved)}
      authMode={checkInAuthMode()}
    />
  );
}
