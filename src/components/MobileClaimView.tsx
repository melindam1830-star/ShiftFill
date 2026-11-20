import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, ExternalLink, MapPin, ShieldAlert, XCircle } from 'lucide-react';
import { ShiftCallout, StaffMember } from '../types/shiftfill';
import {
  computeShiftDurationHours,
  formatClockTime,
  formatCurrency,
  formatShiftDate,
} from '../utils/formatters';

interface MobileClaimViewProps {
  callout: ShiftCallout | undefined;
  staffMember: StaffMember | undefined;
  staffId: string;
  isStandalone?: boolean;
  onViewed: (calloutId: string, staffId: string) => void;
  onClaim: (calloutId: string, staffId: string) => { success: boolean; claimedBy?: string };
  onDecline: (calloutId: string, staffId: string, reason?: string) => void;
  onBackToConsole?: () => void;
}

const QUICK_REASONS = ['Out of town', 'Family conflict', 'Already booked', 'Not feeling well'];

export const MobileClaimView: React.FC<MobileClaimViewProps> = ({
  callout,
  staffMember,
  staffId,
  isStandalone = false,
  onViewed,
  onClaim,
  onDecline,
  onBackToConsole,
}) => {
  const [declineOpen, setDeclineOpen] = useState(false);
  const [customReason, setCustomReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (callout && staffId && callout.status === 'open') {
      const dispatch = callout.dispatches.find((d) => d.staffId === staffId);
      if (dispatch && dispatch.status === 'sent') {
        onViewed(callout.id, staffId);
      }
    }
  }, [callout, staffId, onViewed]);

  if (!callout) {
    return (
      <div className="min-h-[420px] flex flex-col items-center justify-center p-6 text-center bg-white rounded-xl border border-slate-200">
        <ShieldAlert className="w-8 h-8 text-slate-400 mb-3" />
        <h2 className="text-lg font-semibold text-slate-900">Shift link expired or not found</h2>
        <p className="text-sm text-slate-500 mt-1 max-w-xs">
          This callout link may have been removed or cleared from local workspace data.
        </p>
        {onBackToConsole && (
          <button
            type="button"
            onClick={onBackToConsole}
            className="mt-5 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Return to Manager Console
          </button>
        )}
      </div>
    );
  }

  const dispatch = callout.dispatches.find((d) => d.staffId === staffId);
  const recipientName = staffMember?.name ?? dispatch?.staffName ?? 'Team Member';
  const durationHours = computeShiftDurationHours(callout.startTime, callout.endTime);
  const effectiveHourly = callout.baseHourlyRate + callout.bonusPerHour;
  const estimatedPay = durationHours * effectiveHourly + callout.bonusFlat;

  const isClaimedByMe =
    callout.status === 'covered' && callout.coveredByStaffId === staffId;
  const isCoveredByOther =
    callout.status === 'covered' && callout.coveredByStaffId !== staffId;
  const isDeclinedByMe = dispatch?.status === 'declined' && callout.status === 'open';

  const handleClaim = () => {
    const res = onClaim(callout.id, staffId);
    if (!res.success && res.claimedBy) {
      setFeedback(`Just missed it — ${res.claimedBy} claimed this shift moments ago.`);
    }
  };

  const handleDeclineSubmit = (reason: string) => {
    onDecline(callout.id, staffId, reason);
    setDeclineOpen(false);
  };

  return (
    <div
      className={
        isStandalone
          ? 'min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 sm:p-6'
          : 'bg-white'
      }
    >
      <div
        className={
          isStandalone
            ? 'w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden'
            : 'w-full bg-white'
        }
      >
        {/* Header band */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">{callout.businessName}</p>
            <h2 className="text-lg font-semibold text-slate-900 truncate">
              Open Shift Request
            </h2>
          </div>
          {isStandalone && onBackToConsole && (
            <button
              type="button"
              onClick={onBackToConsole}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Manager View</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          <div>
            <p className="text-sm text-slate-600">
              Hi <span className="font-semibold text-slate-900">{recipientName.split(' ')[0]}</span>,
              can you cover for {callout.calledOutBy}?
            </p>
          </div>

          {/* Shift summary block */}
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="px-4 py-3 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">Role</span>
              <span className="text-sm font-semibold text-slate-900">{callout.roleNeeded}</span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">When</span>
              <span className="text-sm font-medium text-slate-900 font-mono tabular-nums">
                {formatShiftDate(callout.shiftDate)} · {callout.startTime}–{callout.endTime} ({durationHours}h)
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">Pay & Bonus</span>
              <div className="text-right">
                <span className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                  {formatCurrency(estimatedPay)} est.
                </span>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {formatCurrency(callout.baseHourlyRate)}/hr
                  {callout.bonusPerHour > 0 ? ` + $${callout.bonusPerHour}/hr bonus` : ''}
                  {callout.bonusFlat > 0 ? ` + $${callout.bonusFlat} flat bonus` : ''}
                </p>
              </div>
            </div>
            {callout.notes && (
              <div className="px-4 py-3">
                <span className="text-xs text-slate-500 block mb-1">Manager Note</span>
                <p className="text-sm text-slate-700 leading-relaxed">{callout.notes}</p>
              </div>
            )}
          </div>

          {feedback && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
              {feedback}
            </div>
          )}

          {/* Action / Resolution States */}
          {isClaimedByMe && (
            <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Shift Confirmed — It&apos;s Yours</span>
              </div>
              <p className="text-sm text-emerald-900">
                You are locked in for {formatShiftDate(callout.shiftDate)} ({callout.startTime}–{callout.endTime}).
                Other team members have been notified that this shift is filled.
              </p>
            </div>
          )}

          {isCoveredByOther && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex items-center gap-2 text-slate-800 font-semibold text-sm">
                <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Already Covered</span>
              </div>
              <p className="text-sm text-slate-600">
                {callout.coveredByName} claimed this shift at {formatClockTime(callout.coveredAt)}. No
                action needed—thanks for checking!
              </p>
            </div>
          )}

          {callout.status === 'cancelled' && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex items-center gap-2 text-slate-800 font-semibold text-sm">
                <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Callout Cancelled</span>
              </div>
              <p className="text-sm text-slate-600">
                The manager closed this open shift request.
              </p>
            </div>
          )}

          {callout.status === 'open' && isDeclinedByMe && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-slate-800 font-semibold text-sm">
                <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
                <span>You passed on this shift</span>
              </div>
              <p className="text-xs text-slate-500">
                Recorded reason: {dispatch?.declineReason || 'Unavailable'}. Plans changed and it&apos;s still open?
              </p>
              <button
                type="button"
                onClick={handleClaim}
                className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Actually, I Can Cover It
              </button>
            </div>
          )}

          {callout.status === 'open' && !isDeclinedByMe && (
            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={handleClaim}
                className="w-full min-h-[48px] px-4 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Claim This Shift ({formatCurrency(estimatedPay)} est.)
              </button>

              {!declineOpen ? (
                <button
                  type="button"
                  onClick={() => setDeclineOpen(true)}
                  className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  Can&apos;t Make It
                </button>
              ) : (
                <div className="p-3.5 border border-slate-200 rounded-lg space-y-3 bg-slate-50">
                  <p className="text-xs font-medium text-slate-600">Optional quick reason:</p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => handleDeclineSubmit(reason)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-400 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customReason}
                      onChange={(e) => setCustomReason(e.target.value)}
                      placeholder="Or type a short note..."
                      className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeclineSubmit(customReason || 'Unavailable')}
                      className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0"
                    >
                      Pass
                    </button>
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-500 text-center flex items-center justify-center gap-1.5 pt-1">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>First eligible team member to claim locks the shift immediately.</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
