import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, ExternalLink, MapPin, ShieldAlert, XCircle } from 'lucide-react';
import { doc, onSnapshot, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  computeShiftDurationHours,
  formatCurrency,
  formatShiftDate,
} from '../utils/formatters';

interface CloudClaimLinkDoc {
  ownerUid: string;
  shopId: string;
  calloutId: string;
  staffId: string;
  recipientFirstName: string;
  recipientRole: string;
  weeklyHours: number;
  wave: number;
  businessName: string;
  roleNeeded: string;
  calledOutFirstName: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  baseHourlyRate: number;
  bonusPerHour: number;
  bonusFlat: number;
  notes: string;
  dispatchStatus: 'queued' | 'sent' | 'viewed' | 'declined' | 'claimed' | 'closed_filled';
  declineReason: string;
}

interface CloudShiftBoardDoc {
  status: 'open' | 'covered' | 'cancelled';
  coveredByStaffId: string;
  coveredByFirstName: string;
  coveredAt?: { toDate?: () => Date } | null;
}

interface CloudClaimScreenProps {
  tokenId: string;
  onBackToConsole: () => void;
}

const QUICK_REASONS = ['Out of town', 'Family conflict', 'Already booked', 'Not feeling well'];

export const CloudClaimScreen: React.FC<CloudClaimScreenProps> = ({
  tokenId,
  onBackToConsole,
}) => {
  const [linkDoc, setLinkDoc] = useState<CloudClaimLinkDoc | null>(null);
  const [boardDoc, setBoardDoc] = useState<CloudShiftBoardDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [customReason, setCustomReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const ref = doc(db, 'claimLinks', tokenId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setLinkDoc(snap.data() as CloudClaimLinkDoc);
        } else {
          setLinkDoc(null);
        }
        setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `claimLinks/${tokenId}`);
      }
    );
    return () => unsub();
  }, [tokenId]);

  useEffect(() => {
    if (!linkDoc?.calloutId) return;
    const boardRef = doc(db, 'shiftBoards', linkDoc.calloutId);
    const unsub = onSnapshot(
      boardRef,
      (snap) => {
        if (snap.exists()) {
          setBoardDoc(snap.data() as CloudShiftBoardDoc);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `shiftBoards/${linkDoc.calloutId}`);
      }
    );
    return () => unsub();
  }, [linkDoc?.calloutId]);

  useEffect(() => {
    if (!linkDoc || !boardDoc) return;
    if (boardDoc.status === 'open' && linkDoc.dispatchStatus === 'sent') {
      const ref = doc(db, 'claimLinks', tokenId);
      updateDoc(ref, {
        dispatchStatus: 'viewed',
        respondedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // Ignore if already transitioned concurrently
      });
    }
  }, [linkDoc, boardDoc, tokenId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="h-5 w-40 bg-slate-200 rounded" />
          <div className="h-24 w-full bg-slate-100 rounded-lg" />
          <div className="h-12 w-full bg-slate-200 rounded-lg" />
        </div>
      </div>
    );
  }

  if (!linkDoc) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-lg font-semibold text-slate-900">Shift link expired or not found</h2>
          <p className="text-sm text-slate-500">
            Ask your manager for a fresh link or check if this callout was closed.
          </p>
          <button
            type="button"
            onClick={onBackToConsole}
            className="mt-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
          >
            Go to Manager Console
          </button>
        </div>
      </div>
    );
  }

  const durationHours = computeShiftDurationHours(linkDoc.startTime, linkDoc.endTime);
  const effectiveHourly = linkDoc.baseHourlyRate + linkDoc.bonusPerHour;
  const estimatedPay = durationHours * effectiveHourly + linkDoc.bonusFlat;

  const boardStatus = boardDoc?.status ?? 'open';
  const isClaimedByMe =
    boardStatus === 'covered' && boardDoc?.coveredByStaffId === linkDoc.staffId;
  const isCoveredByOther =
    boardStatus === 'covered' && boardDoc?.coveredByStaffId !== linkDoc.staffId;
  const isDeclinedByMe = linkDoc.dispatchStatus === 'declined' && boardStatus === 'open';

  const handleClaim = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shiftBoards', linkDoc.calloutId), {
        status: 'covered',
        coveredByStaffId: linkDoc.staffId,
        coveredByFirstName: linkDoc.recipientFirstName,
        coveredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'claimLinks', tokenId), {
        dispatchStatus: 'claimed',
        respondedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      // Trigger server-side auto-close SMS if Twilio is configured
      fetch('/api/sms/notify-filled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          calloutId: linkDoc.calloutId,
          claimedByStaffId: linkDoc.staffId,
        }),
      }).catch(() => {});
    } catch {
      setFeedback('Just missed it — another team member claimed this shift moments ago.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecline = async (reason: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await updateDoc(doc(db, 'claimLinks', tokenId), {
        dispatchStatus: 'declined',
        declineReason: reason.slice(0, 140) || 'Unavailable',
        respondedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setDeclineOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `claimLinks/${tokenId}`);
    } finally {
      setSubmitting(false);
    }
  };

  const coveredTimeLabel = boardDoc?.coveredAt?.toDate
    ? boardDoc.coveredAt.toDate().toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">{linkDoc.businessName}</p>
            <h1 className="text-lg font-semibold text-slate-900 truncate">Open Shift Request</h1>
          </div>
          <button
            type="button"
            onClick={onBackToConsole}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span>Manager View</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <p className="text-sm text-slate-600">
            Hi <span className="font-semibold text-slate-900">{linkDoc.recipientFirstName}</span>,
            can you cover for {linkDoc.calledOutFirstName}?
          </p>

          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="px-4 py-3 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">Role</span>
              <span className="text-sm font-semibold text-slate-900">{linkDoc.roleNeeded}</span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">When</span>
              <span className="text-sm font-medium text-slate-900 font-mono tabular-nums">
                {formatShiftDate(linkDoc.shiftDate)} · {linkDoc.startTime}–{linkDoc.endTime} (
                {durationHours}h)
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">Pay & Bonus</span>
              <div className="text-right">
                <span className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                  {formatCurrency(estimatedPay)} est.
                </span>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {formatCurrency(linkDoc.baseHourlyRate)}/hr
                  {linkDoc.bonusPerHour > 0 ? ` + $${linkDoc.bonusPerHour}/hr bonus` : ''}
                  {linkDoc.bonusFlat > 0 ? ` + $${linkDoc.bonusFlat} flat bonus` : ''}
                </p>
              </div>
            </div>
            {linkDoc.notes && (
              <div className="px-4 py-3">
                <span className="text-xs text-slate-500 block mb-1">Manager Note</span>
                <p className="text-sm text-slate-700 leading-relaxed">{linkDoc.notes}</p>
              </div>
            )}
          </div>

          {feedback && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
              {feedback}
            </div>
          )}

          {isClaimedByMe && (
            <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Shift Confirmed — It&apos;s Yours</span>
              </div>
              <p className="text-sm text-emerald-900">
                You are locked in for {formatShiftDate(linkDoc.shiftDate)} ({linkDoc.startTime}–
                {linkDoc.endTime}). Everyone else has been notified that this shift is filled.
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
                {boardDoc?.coveredByFirstName} claimed this shift
                {coveredTimeLabel ? ` at ${coveredTimeLabel}` : ''}. No action needed—thanks for
                checking!
              </p>
            </div>
          )}

          {boardStatus === 'cancelled' && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex items-center gap-2 text-slate-800 font-semibold text-sm">
                <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Callout Cancelled</span>
              </div>
              <p className="text-sm text-slate-600">The manager closed this open shift request.</p>
            </div>
          )}

          {boardStatus === 'open' && isDeclinedByMe && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-slate-800 font-semibold text-sm">
                <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
                <span>You passed on this shift</span>
              </div>
              <p className="text-xs text-slate-500">
                Recorded reason: {linkDoc.declineReason || 'Unavailable'}. Plans changed and
                it&apos;s still open?
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={handleClaim}
                className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                {submitting ? 'Claiming...' : 'Actually, I Can Cover It'}
              </button>
            </div>
          )}

          {boardStatus === 'open' && !isDeclinedByMe && (
            <div className="space-y-3 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={handleClaim}
                className="w-full min-h-[48px] px-4 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                {submitting
                  ? 'Locking Shift...'
                  : `Claim This Shift (${formatCurrency(estimatedPay)} est.)`}
              </button>

              {!declineOpen ? (
                <button
                  type="button"
                  disabled={submitting}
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
                        onClick={() => handleDecline(reason)}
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
                      onClick={() => handleDecline(customReason || 'Unavailable')}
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
