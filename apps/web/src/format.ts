const INT = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

export function fmt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return INT.format(Math.round(value));
}

export function fmt1(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(value);
}

export function pct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function ratio(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Math.abs(value) >= 10 ? value.toFixed(0) : value.toFixed(1);
}

export function date(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });
}

export function month(monthKey: string): string {
  const [year, m] = monthKey.split("-");
  if (!year || !m) return monthKey;
  return new Date(Date.UTC(Number(year), Number(m) - 1, 1)).toLocaleDateString("en", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function shortMonth(monthKey: string): string {
  const [year, m] = monthKey.split("-");
  if (!year || !m) return monthKey;
  return new Date(Date.UTC(Number(year), Number(m) - 1, 1)).toLocaleDateString("en", {
    month: "short",
    timeZone: "UTC",
  });
}

export function year(monthKey: string): string {
  return monthKey.slice(0, 4);
}

export function hour(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const h = Math.floor(value) % 24;
  return `${String(h).padStart(2, "0")}:00`;
}

export function minutes(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (value < 1) return "under a minute";
  if (value < 60) return `${Math.round(value)} min`;
  const hours = value / 60;
  if (hours < 24) return `${hours.toFixed(1)} h`;
  return `${(hours / 24).toFixed(1)} d`;
}

export function bytes(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let n = value;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function weekdayName(index: number | null | undefined): string {
  if (index === null || index === undefined) return "—";
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][index] ?? "—";
}

export function weekdayShort(index: number): string {
  return ["S", "M", "T", "W", "T", "F", "S"][index] ?? "";
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return count === 1 ? one : many;
}

export function compact(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (Math.abs(value) < 1000) return fmt(value);
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function monthYear(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en", { month: "short", year: "numeric" });
}
