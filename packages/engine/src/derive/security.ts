import { monthOf, share, type DeriveContext } from "./shared.ts";

export interface SecuritySummary {
  logins: number;
  distinctIps: number;
  distinctDevices: number;
  distinctLocations: number;
  oddHourShare: number | null;
  monthlyLogins: Array<{ month: string; count: number }>;
  privacyChanges: number;
  contacts: number;
  firstLogin: string | null;
  lastLogin: string | null;
  topLocations: Array<{ location: string; count: number }>;
  topDevices: Array<{ device: string; count: number }>;
  passwordOrEmailChanges: number;
}

export function deriveSecurity(ctx: DeriveContext, meanHour: number | null): SecuritySummary {
  const ips = new Set<string>();
  const devices = new Set<string>();
  const locations = new Set<string>();
  const locationCounts = new Map<string, number>();
  const deviceCounts = new Map<string, number>();
  const monthly = new Map<string, number>();
  const loginTimes: string[] = [];
  let odd = 0;
  let logins = 0;
  let privacyChanges = 0;
  let contacts = 0;
  let passwordOrEmailChanges = 0;

  for (const event of ctx.events) {
    if (event.kind === "login") {
      logins += 1;
      if (event.ts_utc) {
        loginTimes.push(event.ts_utc);
        monthly.set(monthOf(event.ts_utc), (monthly.get(monthOf(event.ts_utc)) ?? 0) + 1);
        const hour = new Date(new Date(event.ts_utc).getTime() + ctx.offsetMinutes * 60_000).getUTCHours();
        const distance = meanHour === null ? (hour < 6 ? 0 : 99) : circularDistance(hour, meanHour);
        if (distance > 5) odd += 1;
      }
      const payload = event.payload ?? {};
      if (typeof payload["ip"] === "string") ips.add(payload["ip"]);
      if (typeof payload["device"] === "string") devices.add(payload["device"]);
      if (typeof payload["location"] === "string") locations.add(payload["location"]);
      if (typeof payload["ip"] === "string") bump(deviceCounts, String(payload["device"] ?? "Unknown device"));
      if (typeof payload["location"] === "string") bump(locationCounts, payload["location"]);
    }

    if (event.kind === "profile_change") {
      privacyChanges += 1;
      const text = (event.text ?? "").toLowerCase();
      if (/password|email|two.factor|2fa|phone/.test(text)) passwordOrEmailChanges += 1;
    }

    if (event.kind === "contact") contacts += 1;
  }

  const sortedTimes = loginTimes.sort();

  return {
    logins,
    distinctIps: ips.size,
    distinctDevices: devices.size,
    distinctLocations: locations.size,
    oddHourShare: share(odd, logins),
    monthlyLogins: [...monthly.entries()]
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    privacyChanges,
    contacts,
    firstLogin: sortedTimes[0] ?? null,
    lastLogin: sortedTimes[sortedTimes.length - 1] ?? null,
    topLocations: [...locationCounts.entries()]
      .map(([location, count]) => ({ location, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    topDevices: [...deviceCounts.entries()]
      .map(([device, count]) => ({ device, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    passwordOrEmailChanges,
  };
}

function bump(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function circularDistance(a: number, b: number): number {
  let diff = Math.abs(a - b);
  if (diff > 12) diff = 24 - diff;
  return diff;
}
