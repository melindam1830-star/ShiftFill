import { BlastRules, ShiftCallout } from '../types/shiftfill';

export function computeShiftDurationHours(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(sm) || Number.isNaN(eh) || Number.isNaN(em)) {
    return 0;
  }
  let startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  return Math.round(((endMin - startMin) / 60) * 10) / 10;
}

export function formatCurrency(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

export function formatShiftDate(dateStr: string): string {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate()
  ).padStart(2, '0')}`;
  const yest = new Date(today);
  yest.setDate(yest.getDate() - 1);
  const yestStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(
    yest.getDate()
  ).padStart(2, '0')}`;
  const tom = new Date(today);
  tom.setDate(tom.getDate() + 1);
  const tomStr = `${tom.getFullYear()}-${String(tom.getMonth() + 1).padStart(2, '0')}-${String(
    tom.getDate()
  ).padStart(2, '0')}`;

  if (dateStr === todayStr) return 'Today';
  if (dateStr === tomStr) return 'Tomorrow';
  if (dateStr === yestStr) return 'Yesterday';

  const parsed = new Date(`${dateStr}T12:00:00`);
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimeAgo(iso: string | null): string {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffMin = Math.max(0, Math.floor(diffMs / 60_000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatClockTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatMinutesToFill(createdAt: string, coveredAt: string | null): string {
  if (!coveredAt) return '—';
  const diffMin = Math.max(1, Math.round((new Date(coveredAt).getTime() - new Date(createdAt).getTime()) / 60_000));
  if (diffMin < 60) return `${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

export function buildClaimUrl(calloutId: string, staffId: string, tokenId?: string): string {
  if (typeof window === 'undefined') {
    return tokenId ? `?token=${tokenId}` : `?claim=${calloutId}&staff=${staffId}`;
  }
  const url = new URL(window.location.href);
  url.search = tokenId
    ? `?token=${encodeURIComponent(tokenId)}`
    : `?claim=${encodeURIComponent(calloutId)}&staff=${encodeURIComponent(staffId)}`;
  return url.toString();
}

export function buildOutboundSmsText(
  callout: ShiftCallout,
  staffId: string,
  firstName: string,
  tokenId?: string
): string {
  const duration = computeShiftDurationHours(callout.startTime, callout.endTime);
  const dateLabel = formatShiftDate(callout.shiftDate);
  const bonusNote =
    callout.bonusPerHour > 0
      ? ` (+$${callout.bonusPerHour}/hr bonus)`
      : callout.bonusFlat > 0
      ? ` (+$${callout.bonusFlat} bonus)`
      : '';
  const link = buildClaimUrl(callout.id, staffId, tokenId);
  return `Hi ${firstName} — ${callout.businessName} needs a ${callout.roleNeeded} ${dateLabel} ${callout.startTime}–${callout.endTime} (${duration}h)${bonusNote}. Tap to claim or pass: ${link}`;
}

export function buildAutoCloseSmsText(callout: ShiftCallout, rules: BlastRules): string {
  return rules.autoCloseMessage
    .replace('{role}', callout.roleNeeded)
    .replace('{start}', callout.startTime)
    .replace('{end}', callout.endTime)
    .replace('{business}', callout.businessName);
}
