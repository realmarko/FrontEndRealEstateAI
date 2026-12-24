export const STALE_AFTER_MONTHS = 6;

export interface ComputedDate {
  label: string;
  stale: boolean;
}

// Null for a missing or unreadable date, so the caller shows nothing instead of "Invalid Date".
export function describeComputedDate(iso: string | undefined, now = new Date()): ComputedDate | null {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  const limit = new Date(now);
  limit.setMonth(limit.getMonth() - STALE_AFTER_MONTHS);
  return {
    label: date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }),
    stale: date < limit
  };
}
