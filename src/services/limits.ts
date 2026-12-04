import { getPlatform } from '../platform';

/** Bytes downloaded per day (local date), last 30 days, for the optional daily limit. */

const KEY = 'pfd.limits.daily';
let days: Record<string, number> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function loadLimits(): Promise<void> {
  if (days) return;
  const stored = await getPlatform().storage.get<Record<string, number>>(KEY);
  days = stored && typeof stored === 'object' ? stored : {};
}

/** Bytes per day, newest first (up to 30 days). */
export async function dailyHistory(): Promise<Array<{ date: string; bytes: number }>> {
  await loadLimits();
  return Object.entries(days!)
    .map(([date, bytes]) => ({ date, bytes }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function bytesToday(): number {
  return days?.[today()] ?? 0;
}

export function addBytes(bytes: number): void {
  if (!days || !(bytes > 0)) return;
  const key = today();
  days[key] = (days[key] ?? 0) + bytes;
  if (!timer) {
    timer = setTimeout(() => {
      timer = null;
      const keep = Object.keys(days!).sort().slice(-30);
      days = Object.fromEntries(keep.map((k) => [k, days![k]!]));
      void getPlatform().storage.set(KEY, days);
    }, 2000);
  }
}
