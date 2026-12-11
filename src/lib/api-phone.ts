import { ApiError } from "@/lib/api-route";
import { phoneFromSlug, type Phone } from "@/lib/phone";

export function phoneParam(raw: string): Phone {
  const phone = phoneFromSlug(raw);
  if (!phone) throw new ApiError(400, "invalid_phone", "Invalid phone number");
  return phone;
}
