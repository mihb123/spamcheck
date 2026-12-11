import { PHONE_STATUSES, setPhoneStatus } from "@/lib/admin";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, ok, readBody, route, str } from "@/lib/http";
import { phoneFromSlug } from "@/lib/phone";

export const dynamic = "force-dynamic";

export const PATCH = route<{ params: Promise<{ phone: string }> }>(async (req, { params }) => {
  await authenticateAdmin(req);
  const phone = phoneFromSlug((await params).phone);
  if (!phone) throw invalid("phone", "Invalid phone number");
  const value = str(await readBody(req), "status");
  const status = PHONE_STATUSES.find((s) => s === value);
  if (!status) throw invalid("status", "status must be active, locked or takedown");
  await setPhoneStatus(phone.e164, status);
  return ok({ e164: phone.e164, status });
});
