import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FastForward,
  Loader2,
  Search,
  Send,
  Smartphone,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { BlastRules, DispatchStatus, ShiftCallout, StaffMember } from '../types/shiftfill';
import {
  buildAutoCloseSmsText,
  buildClaimUrl,
  buildOutboundSmsText,
  computeShiftDurationHours,
  formatClockTime,
  formatCurrency,
  formatShiftDate,
  formatTimeAgo,
} from '../utils/formatters';
import { MobileClaimView } from './MobileClaimView';

interface CalloutQueueViewProps {
  callouts: ShiftCallout[];
  staff: StaffMember[];
  rules: BlastRules;
  selectedCalloutId: string | null;
  onSelectCallout: (id: string) => void;
  onOpenReportModal: () => void;
  onSeedSample?: () => void;
  onViewed: (calloutId: string, staffId: string) => void;
  onClaim: (calloutId: string, staffId: string) => { success: boolean; claimedBy?: string };
  onDecline: (calloutId: string, staffId: string, reason?: string) => void;
  onAdvanceWave: (calloutId: string) => void;
  onCancelCallout: (calloutId: string) => void;
}

function renderDispatchStatus(status: DispatchStatus, declineReason?: string) {
  switch (status) {
    case 'claimed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Claimed shift</span>
        </span>
      );
    case 'viewed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
          <Eye className="w-3.5 h-3.5 shrink-0" />
          <span>Viewed link</span>
        </span>
      );
    case 'sent':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
          <Send className="w-3.5 h-3.5 shrink-0" />
          <span>SMS sent</span>
        </span>
      );
    case 'declined':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>Passed{declineReason ? ` · ${declineReason}` : ''}</span>
        </span>
      );
    case 'closed_filled':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>Auto-closed (filled)</span>
        </span>
      );
    case 'queued':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Queued for next wave</span>
        </span>
      );
  }
}

export const CalloutQueueView: React.FC<CalloutQueueViewProps> = ({
  callouts,
  staff,
  rules,
  selectedCalloutId,
  onSelectCallout,
  onOpenReportModal,
  onSeedSample,
  onViewed,
  onClaim,
  onDecline,
  onAdvanceWave,
  onCancelCallout,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'covered'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{ calloutId: string; staffId: string } | null>(
    null
  );
  const [smsTone, setSmsTone] = useState<'friendly' | 'urgent' | 'bonus'>('friendly');
  const [rewritingSms, setRewritingSms] = useState(false);
  const [customSmsMap, setCustomSmsMap] = useState<Record<string, string>>({});
  const [smsRewriteError, setSmsRewriteError] = useState<string | null>(null);

  const filteredCallouts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return callouts.filter((c) => {
      if (statusFilter === 'open' && c.status !== 'open') return false;
      if (statusFilter === 'covered' && c.status !== 'covered') return false;
      if (!q) return true;
      return (
        c.roleNeeded.toLowerCase().includes(q) ||
        c.calledOutBy.toLowerCase().includes(q) ||
        (c.coveredByName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [callouts, statusFilter, searchQuery]);

  const activeCallout = useMemo(() => {
    return (
      callouts.find((c) => c.id === selectedCalloutId) ||
      filteredCallouts[0] ||
      callouts[0] ||
      null
    );
  }, [callouts, filteredCallouts, selectedCalloutId]);

  const firstSentDispatch = activeCallout?.dispatches.find(
    (d) => d.status !== 'queued'
  ) || activeCallout?.dispatches[0];

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(key);
    setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 1800);
  };

  const handleRewriteSms = async () => {
    if (!activeCallout || !firstSentDispatch || rewritingSms) return;
    setRewritingSms(true);
    setSmsRewriteError(null);

    const claimUrl = buildClaimUrl(
      activeCallout.id,
      firstSentDispatch.staffId,
      firstSentDispatch.tokenId
    );
    const bonusText =
      activeCallout.bonusPerHour > 0
        ? `+$${activeCallout.bonusPerHour}/hr bonus`
        : activeCallout.bonusFlat > 0
        ? `+$${activeCallout.bonusFlat} flat bonus`
        : '';

    try {
      const res = await fetch('/api/ai/draft-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tone: smsTone,
          businessName: activeCallout.businessName,
          roleNeeded: activeCallout.roleNeeded,
          dateLabel: formatShiftDate(activeCallout.shiftDate),
          startTime: activeCallout.startTime,
          endTime: activeCallout.endTime,
          durationHours: computeShiftDurationHours(activeCallout.startTime, activeCallout.endTime),
          bonusText,
          firstName: firstSentDispatch.staffName.split(' ')[0],
          claimUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not rewrite SMS.');
      }
      if (typeof data.message === 'string' && data.message.trim()) {
        setCustomSmsMap((prev) => ({
          ...prev,
          [activeCallout.id]: data.message.trim(),
        }));
      }
    } catch (err) {
      setSmsRewriteError(err instanceof Error ? err.message : 'Failed to rewrite SMS.');
    } finally {
      setRewritingSms(false);
    }
  };

  const previewCallout = previewTarget
    ? callouts.find((c) => c.id === previewTarget.calloutId)
    : undefined;
  const previewStaff = previewTarget
    ? staff.find((s) => s.id === previewTarget.staffId)
    : undefined;

  if (callouts.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <h2 className="text-lg font-semibold text-slate-900">No shift callouts yet</h2>
        <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
          When someone texts in sick, report the open shift to send instant 1-tap claim links to
          eligible off-duty staff.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenReportModal}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Report First Callout
          </button>
          {onSeedSample && (
            <button
              type="button"
              onClick={onSeedSample}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Load Sample Team &amp; Callout
            </button>
          )}
        </div>
      </div>
    );
  }

  const openCount = callouts.filter((c) => c.status === 'open').length;
  const coveredCount = callouts.filter((c) => c.status === 'covered').length;

  const hasQueuedWave =
    activeCallout?.status === 'open' &&
    activeCallout.dispatches.some((d) => d.status === 'queued');

  const durationHours = activeCallout
    ? computeShiftDurationHours(activeCallout.startTime, activeCallout.endTime)
    : 0;

  return (
    <div className="space-y-6">
      {/* Compact KPI summary bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Open Callouts</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {openCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Covered Shifts</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {coveredCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Standby / Off-Duty Staff</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {staff.filter((s) => s.status === 'On Call' || s.status === 'Off Duty').length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Default Dispatch Mode</p>
          <p className="text-sm font-semibold text-slate-900 mt-2 truncate">
            {rules.defaultBlastMode === 'first-to-claim' ? 'First-to-Claim Blast' : 'Ranked Cascade'}
          </p>
        </div>
      </div>

      {/* Main Two-Column Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { id: 'all', label: `All (${callouts.length})` },
                { id: 'open', label: `Open (${openCount})` },
                { id: 'covered', label: `Covered (${coveredCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search role or name..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
            {filteredCallouts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No callouts match your filter.
              </div>
            ) : (
              filteredCallouts.map((c) => {
                const isSelected = activeCallout?.id === c.id;
                const notifiedCount = c.dispatches.filter((d) => d.status !== 'queued').length;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCallout(c.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {c.roleNeeded}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                        {formatTimeAgo(c.createdAt)}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 font-mono tabular-nums mt-1">
                      {formatShiftDate(c.shiftDate)} · {c.startTime}–{c.endTime}
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-2 text-xs">
                      <span className="text-slate-500 truncate">Out: {c.calledOutBy}</span>
                      {c.status === 'open' && (
                        <span className="font-medium text-amber-700 shrink-0">
                          Open · {notifiedCount} notified
                        </span>
                      )}
                      {c.status === 'covered' && (
                        <span className="font-medium text-emerald-700 shrink-0 truncate max-w-[140px]">
                          Covered · {c.coveredByName}
                        </span>
                      )}
                      {c.status === 'cancelled' && (
                        <span className="font-medium text-slate-500 shrink-0">Cancelled</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail Panel */}
        {activeCallout && (
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{formatShiftDate(activeCallout.shiftDate)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {activeCallout.startTime}–{activeCallout.endTime} ({durationHours}h)
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeCallout.blastMode === 'first-to-claim'
                      ? 'First-to-Claim'
                      : `Ranked Cascade (Wave ${activeCallout.currentWave})`}
                  </span>
                </div>
                <h2 className="text-xl font-semibold text-slate-900">
                  {activeCallout.roleNeeded} coverage for {activeCallout.calledOutBy}
                </h2>
                <p className="text-sm text-slate-600 font-mono tabular-nums">
                  {formatCurrency(activeCallout.baseHourlyRate)}/hr
                  {activeCallout.bonusPerHour > 0
                    ? ` + $${activeCallout.bonusPerHour}/hr short-notice bonus`
                    : ''}
                  {activeCallout.bonusFlat > 0
                    ? ` + $${activeCallout.bonusFlat} flat bonus`
                    : ''}
                </p>
                {activeCallout.notes && (
                  <p className="text-sm text-slate-600 pt-1">{activeCallout.notes}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {hasQueuedWave && (
                  <button
                    type="button"
                    onClick={() => onAdvanceWave(activeCallout.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    <span>Send Next Wave</span>
                  </button>
                )}
                {activeCallout.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => onCancelCallout(activeCallout.id)}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Close Request
                  </button>
                )}
              </div>
            </div>

            {/* Resolution Banner or Outbound SMS Preview */}
            {activeCallout.status === 'covered' ? (
              <div className="px-6 py-4 bg-emerald-50/70 border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      Covered by {activeCallout.coveredByName} at{' '}
                      {formatClockTime(activeCallout.coveredAt)}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-800">
                    Auto-close text sent to remaining staff: &ldquo;
                    {buildAutoCloseSmsText(activeCallout, rules)}&rdquo;
                  </p>
                </div>
              </div>
            ) : (
              firstSentDispatch && (
                <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-500">
                      Sample Outbound SMS (1-tap claim link included)
                    </p>
                    <div className="flex items-center gap-2">
                      <select
                        value={smsTone}
                        onChange={(e) => setSmsTone(e.target.value as typeof smsTone)}
                        aria-label="SMS tone"
                        className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                      >
                        <option value="friendly">Friendly tone</option>
                        <option value="urgent">Urgent rush</option>
                        <option value="bonus">Highlight bonus</option>
                      </select>
                      <button
                        type="button"
                        disabled={rewritingSms}
                        onClick={handleRewriteSms}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        {rewritingSms ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5" />
                        )}
                        <span>{rewritingSms ? 'Drafting...' : 'Rewrite SMS'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            `sms-${activeCallout.id}`,
                            customSmsMap[activeCallout.id] ||
                              buildOutboundSmsText(
                                activeCallout,
                                firstSentDispatch.staffId,
                                firstSentDispatch.staffName.split(' ')[0],
                                firstSentDispatch.tokenId
                              )
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedId === `sms-${activeCallout.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Copied SMS</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy SMS</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-800 font-mono leading-relaxed break-all">
                    {customSmsMap[activeCallout.id] ||
                      buildOutboundSmsText(
                        activeCallout,
                        firstSentDispatch.staffId,
                        firstSentDispatch.staffName.split(' ')[0],
                        firstSentDispatch.tokenId
                      )}
                  </p>
                  {smsRewriteError && (
                    <p className="text-xs text-red-700 font-medium">{smsRewriteError}</p>
                  )}
                </div>
              )
            )}

            {/* Recipient Dispatch Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-6 pr-3">Staff Member</th>
                    <th className="py-3 px-3">Wave</th>
                    <th className="py-3 px-3 text-right">Hrs/Wk</th>
                    <th className="py-3 px-3">Response State</th>
                    <th className="py-3 pl-3 pr-6 text-right">Staff Link & Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {activeCallout.dispatches.map((d) => {
                    const claimUrl = buildClaimUrl(activeCallout.id, d.staffId, d.tokenId);
                    const smsText = buildOutboundSmsText(
                      activeCallout,
                      d.staffId,
                      d.staffName.split(' ')[0],
                      d.tokenId
                    );
                    const copyKey = `${activeCallout.id}-${d.staffId}`;

                    return (
                      <tr key={d.staffId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 pl-6 pr-3">
                          <div className="font-medium text-slate-900">{d.staffName}</div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {d.role} · {d.phone}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600">
                          Wave {d.wave}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600 text-right">
                          {d.weeklyHours}h
                        </td>
                        <td className="py-3 px-3">
                          <div>{renderDispatchStatus(d.status, d.declineReason)}</div>
                          <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                            {d.respondedAt
                              ? formatTimeAgo(d.respondedAt)
                              : d.sentAt
                              ? `Sent ${formatTimeAgo(d.sentAt)}`
                              : 'Waiting'}
                          </div>
                        </td>
                        <td className="py-3 pl-3 pr-6">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewTarget({ calloutId: activeCallout.id, staffId: d.staffId })
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                              title="Simulate what this employee sees on their phone"
                            >
                              <Smartphone className="w-3.5 h-3.5" />
                              <span>Simulate Phone</span>
                            </button>

                            <a
                              href={claimUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-md transition-colors"
                              title="Open staff claim link in a new browser tab"
                              aria-label={`Open claim link for ${d.staffName} in new tab`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>

                            <button
                              type="button"
                              onClick={() => handleCopy(copyKey, smsText)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-md transition-colors"
                              title="Copy SMS text + personal link"
                              aria-label={`Copy SMS text for ${d.staffName}`}
                            >
                              {copiedId === copyKey ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>

                            {activeCallout.status === 'open' && d.status !== 'declined' && (
                              <button
                                type="button"
                                onClick={() => onClaim(activeCallout.id, d.staffId)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:text-white hover:bg-blue-700 border border-blue-200 hover:border-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                              >
                                Assign
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Phone Preview Slide-Over Drawer */}
      {previewTarget && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
          role="dialog"
          aria-modal="true"
          aria-label="Employee Phone Link Preview"
        >
          <div className="w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  Employee Phone Preview
                </p>
                <p className="text-xs text-slate-500 truncate">
                  Viewing as {previewStaff?.name ?? 'Team Member'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                aria-label="Close preview"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <MobileClaimView
                callout={previewCallout}
                staffMember={previewStaff}
                staffId={previewTarget.staffId}
                onViewed={onViewed}
                onClaim={onClaim}
                onDecline={onDecline}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
