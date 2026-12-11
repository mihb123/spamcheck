import { parsePhoneNumberFromString, type PhoneNumber } from "libphonenumber-js";

export type LineType = "mobile" | "fixed" | "service";

export type Phone = {
  e164: string;
  country: string;
  national: string;
  slug: string;
  display: string;
  international: string;
  carrier: string | null;
  lineType: LineType | null;
};

const DEFAULT_COUNTRY = "VN";

const VN_CARRIERS: Record<string, string[]> = {
  Viettel: ["086", "096", "097", "098", "032", "033", "034", "035", "036", "037", "038", "039"],
  MobiFone: ["089", "090", "093", "070", "076", "077", "078", "079"],
  VinaPhone: ["088", "091", "094", "081", "082", "083", "084", "085"],
  Vietnamobile: ["092", "052", "056", "058"],
  Gmobile: ["099", "059"],
  iTel: ["087"],
  Reddi: ["055"],
};

const VN_PREFIX_CARRIER = new Map(
  Object.entries(VN_CARRIERS).flatMap(([name, prefixes]) => prefixes.map((p) => [p, name] as const)),
);

function digits(s: string): string {
  return s.replace(/\D/g, "");
}

export function vnCarrier(national: string): string | null {
  return VN_PREFIX_CARRIER.get(national.slice(0, 3)) ?? null;
}

export function vnLineType(national: string): LineType | null {
  if (/^0[35789]\d{8}$/.test(national)) return "mobile";
  if (/^02\d{8,9}$/.test(national)) return "fixed";
  if (/^1[89]00\d{4,6}$/.test(national)) return "service";
  return null;
}

function fromParsed(p: PhoneNumber): Phone {
  const country = p.country ?? "ZZ";
  const national = digits(p.formatNational());
  const isVN = country === DEFAULT_COUNTRY;
  return {
    e164: p.number,
    country,
    national,
    slug: isVN ? national : p.number,
    display: isVN ? p.formatNational() : p.formatInternational(),
    international: p.formatInternational(),
    carrier: isVN ? vnCarrier(national) : null,
    lineType: isVN ? vnLineType(national) : null,
  };
}

export function parsePhone(input: string): Phone | null {
  const raw = input.trim();
  if (!raw || raw.length > 40 || /[a-z]/i.test(raw)) return null;
  const cleaned = raw.replace(/[^\d+]/g, "");
  if (!/^\+?\d{3,17}$/.test(cleaned)) return null;
  const p = parsePhoneNumberFromString(cleaned, DEFAULT_COUNTRY);
  if (!p || !p.isValid()) return null;
  return fromParsed(p);
}

export function phoneFromSlug(slug: string): Phone | null {
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    return null;
  }
  return parsePhone(decoded);
}

export function phonePath(phone: Pick<Phone, "slug">): string {
  return `/${phone.slug}`;
}

export function phoneFromE164(e164: string): Phone | null {
  const p = parsePhoneNumberFromString(e164);
  return p ? fromParsed(p) : null;
}

function group(s: string, sizes: number[]): string {
  const out: string[] = [];
  let i = 0;
  for (const n of sizes) {
    if (i >= s.length) break;
    out.push(s.slice(i, i + n));
    i += n;
  }
  if (i < s.length) out.push(s.slice(i));
  return out.join(" ");
}

export function phoneVariants(phone: Phone): string[] {
  const set = new Set<string>();
  const n = phone.national;
  set.add(n);
  set.add(phone.display);
  if (phone.country === DEFAULT_COUNTRY && n.startsWith("0")) {
    const alt = n.length === 11 ? group(n, [4, 3, 4]) : group(n, [4, 3, 3]);
    set.add(alt);
    set.add(alt.replaceAll(" ", "."));
  }
  set.add(phone.international);
  set.add(phone.e164);
  set.add(phone.e164.slice(1));
  return [...set];
}

export function isVnPrefix(prefix: string): boolean {
  return /^0\d{2,5}$/.test(prefix);
}
