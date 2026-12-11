export type ClientInfo = {
  footprint: string;
  ip: string;
  userAgent: string;
  browser: string | null;
  browserVersion: string | null;
  os: string | null;
  deviceId: string | null;
  country: string | null;
};

const BROWSERS: [string, RegExp][] = [
  ["Edge", /Edg(?:e|A|iOS)?\/([\d.]+)/],
  ["Opera", /(?:OPR|Opera)\/([\d.]+)/],
  ["Samsung Internet", /SamsungBrowser\/([\d.]+)/],
  ["Coc Coc", /coc_coc_browser\/([\d.]+)/],
  ["Zalo", /Zalo(?:App)?\/([\d.]+)/i],
  ["Facebook", /FBAV\/([\d.]+)/],
  ["Firefox", /(?:Firefox|FxiOS)\/([\d.]+)/],
  ["Chrome", /(?:Chrome|CriOS)\/([\d.]+)/],
  ["Safari", /Version\/([\d.]+).*Safari/],
];

const SYSTEMS: [string, RegExp][] = [
  ["iOS", /(?:iPhone|iPad|iPod).*?OS ([\d_]+)/],
  ["Android", /Android ([\d.]+)/],
  ["Windows", /Windows NT ([\d.]+)/],
  ["macOS", /Mac OS X ([\d_.]+)/],
  ["ChromeOS", /CrOS/],
  ["Linux", /Linux/],
];

export function parseUserAgent(ua: string): { browser: string | null; browserVersion: string | null; os: string | null } {
  let browser: string | null = null;
  let browserVersion: string | null = null;
  for (const [name, re] of BROWSERS) {
    const m = ua.match(re);
    if (m) {
      browser = name;
      browserVersion = m[1] ?? null;
      break;
    }
  }
  let os: string | null = null;
  for (const [name, re] of SYSTEMS) {
    const m = ua.match(re);
    if (m) {
      os = m[1] ? `${name} ${m[1].replaceAll("_", ".")}` : name;
      break;
    }
  }
  return { browser, browserVersion, os };
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function normalizeDeviceId(v: unknown): string | null {
  return typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v.toLowerCase() : null;
}

export function clientIp(headers: Headers): string {
  return headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
}

export async function clientInfo(headers: Headers, deviceIdInput: unknown): Promise<ClientInfo> {
  const ip = clientIp(headers);
  const userAgent = (headers.get("user-agent") ?? "").slice(0, 512);
  const deviceId = normalizeDeviceId(deviceIdInput);
  const country = headers.get("cf-ipcountry")?.slice(0, 2).toUpperCase() || null;
  const footprint = (await sha256Hex(`${deviceId ?? ""}|${ip}|${userAgent}`)).slice(0, 32);
  return { footprint, ip, userAgent, deviceId, country, ...parseUserAgent(userAgent) };
}
