import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarOff, Loader2, Wand2, X } from 'lucide-react';
import { CreateCalloutInput } from '../store/useShiftStore';
import {
  BlastMode,
  BlastRules,
  CalloutLeaveType,
  PtoRequest,
  StaffMember,
  StaffRole,
} from '../types/shiftfill';
import { computeShiftDurationHours } from '../utils/formatters';

export interface CalloutPrefill {
  calledOutBy?: string;
  roleNeeded?: StaffRole;
  shiftDate?: string;
  leaveType?: CalloutLeaveType;
  notes?: string;
}

interface ReportCalloutModalProps {
  isOpen: boolean;
  onClose: () => void;
  staff: StaffMember[];
  rules: BlastRules;
  ptoRequests: PtoRequest[];
  prefill?: CalloutPrefill | null;
  onSubmit: (input: CreateCalloutInput) => void;
}

interface StaffRecommendation {
  staffId: string;
  name: string;
  reason: string;
}

const ROLES: StaffRole[] = ['Barista', 'Shift Lead', 'Baker', 'Counter', 'Prep Cook'];

const SAMPLE_CALLOUT_TEXT =
  'Hey boss so sorry, Jordan here — woke up with a migraine and cannot open the espresso bar from 6am to 2pm today.';

function getTodayDateString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function isStaffOnApprovedPto(
  staffId: string,
  shiftDate: string,
  ptoRequests: PtoRequest[]
): boolean {
  if (!shiftDate) return false;
  return ptoRequests.some(
    (p) =>
      p.staffId === staffId &&
      p.status === 'approved' &&
      p.startDate <= shiftDate &&
      shiftDate <= p.endDate
  );
}

export const ReportCalloutModal: React.FC<ReportCalloutModalProps> = ({
  isOpen,
  onClose,
  staff,
  rules,
  ptoRequests,
  prefill,
  onSubmit,
}) => {
  const [rawCalloutText, setRawCalloutText] = useState('');
  const [parsingText, setParsingText] = useState(false);
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);

  const [calledOutBy, setCalledOutBy] = useState<string>('');
  const [roleNeeded, setRoleNeeded] = useState<StaffRole>('Barista');
  const [leaveType, setLeaveType] = useState<CalloutLeaveType>('unplanned');
  const [shiftDate, setShiftDate] = useState<string>(getTodayDateString);
  const [startTime, setStartTime] = useState<string>('06:00');
  const [endTime, setEndTime] = useState<string>('14:00');
  const [baseHourlyRate, setBaseHourlyRate] = useState<number>(18.5);
  const [bonusType, setBonusType] = useState<'none' | 'hourly2' | 'hourly3' | 'flat20'>('hourly2');
  const [blastMode, setBlastMode] = useState<BlastMode>(rules.defaultBlastMode);
  const [notes, setNotes] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [recommending, setRecommending] = useState(false);
  const [recommendationSummary, setRecommendationSummary] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<StaffRecommendation[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);

  const shiftHours = useMemo(
    () => computeShiftDurationHours(startTime, endTime),
    [startTime, endTime]
  );

  const callerMember = useMemo(
    () => staff.find((s) => s.name === calledOutBy) ?? null,
    [staff, calledOutBy]
  );

  const approvedPtoStaffIds = useMemo(() => {
    const set = new Set<string>();
    for (const m of staff) {
      if (isStaffOnApprovedPto(m.id, shiftDate, ptoRequests)) {
        set.add(m.id);
      }
    }
    return set;
  }, [staff, shiftDate, ptoRequests]);

  // Compute eligible staff sorted cleanly
  const sortedCandidates = useMemo(() => {
    return staff
      .filter((m) => m.name !== calledOutBy)
      .sort((a, b) => {
        const aPto = approvedPtoStaffIds.has(a.id) ? 1 : 0;
        const bPto = approvedPtoStaffIds.has(b.id) ? 1 : 0;
        if (aPto !== bPto) return aPto - bPto;
        const aAvailable = a.status === 'On Call' || a.status === 'Off Duty' ? 0 : 1;
        const bAvailable = b.status === 'On Call' || b.status === 'Off Duty' ? 0 : 1;
        if (aAvailable !== bAvailable) return aAvailable - bAvailable;
        const aRoleMatch = a.role === roleNeeded || a.role === 'Shift Lead' ? 0 : 1;
        const bRoleMatch = b.role === roleNeeded || b.role === 'Shift Lead' ? 0 : 1;
        if (aRoleMatch !== bRoleMatch) return aRoleMatch - bRoleMatch;
        return a.standbyPriority - b.standbyPriority || a.weeklyHours - b.weeklyHours;
      });
  }, [staff, calledOutBy, roleNeeded, approvedPtoStaffIds]);

  // Reset defaults whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    const defaultCaller =
      prefill?.calledOutBy ||
      staff.find((s) => s.status === 'On Shift')?.name ||
      staff[0]?.name ||
      '';
    const matchedCaller = staff.find((s) => s.name === defaultCaller);
    setRawCalloutText('');
    setParseFeedback(null);
    setAiError(null);
    setRecommendations([]);
    setRecommendationSummary(null);
    setCalledOutBy(defaultCaller);
    setRoleNeeded(prefill?.roleNeeded ?? matchedCaller?.role ?? 'Barista');
    setLeaveType(prefill?.leaveType ?? 'unplanned');
    setShiftDate(prefill?.shiftDate ?? getTodayDateString());
    setStartTime('06:00');
    setEndTime('14:00');
    setBaseHourlyRate(matchedCaller?.hourlyRate ?? 18.5);
    setBonusType(
      rules.defaultBonusPerHour >= 3
        ? 'hourly3'
        : rules.defaultBonusPerHour > 0
        ? 'hourly2'
        : 'none'
    );
    setBlastMode(rules.defaultBlastMode);
    setNotes(prefill?.notes ?? '');
  }, [isOpen, staff, rules, prefill]);

  // Auto-select eligible candidates when role/caller/date changes
  useEffect(() => {
    if (!isOpen) return;
    const blockPto = rules.blockPtoStaff ?? true;
    const autoPicked = sortedCandidates
      .filter((m) => {
        if (m.status === 'Unavailable' || m.status === 'On Shift') return false;
        if (blockPto && approvedPtoStaffIds.has(m.id)) return false;
        const roleCompatible = m.role === roleNeeded || m.role === 'Shift Lead';
        if (!roleCompatible) return false;
        if (rules.blockOvertimeStaff && m.weeklyHours + shiftHours > rules.overtimeThresholdHours) {
          return false;
        }
        return true;
      })
      .map((m) => m.id);
    setSelectedIds(autoPicked);
  }, [
    isOpen,
    roleNeeded,
    calledOutBy,
    sortedCandidates,
    approvedPtoStaffIds,
    rules.blockOvertimeStaff,
    rules.blockPtoStaff,
    rules.overtimeThresholdHours,
    shiftHours,
  ]);

  if (!isOpen) return null;

  const toggleStaff = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAutoFillFromText = async () => {
    if (!rawCalloutText.trim() || parsingText) return;
    setParsingText(true);
    setAiError(null);
    setParseFeedback(null);

    try {
      const res = await fetch('/api/ai/parse-callout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawMessage: rawCalloutText,
          todayDate: getTodayDateString(),
          staffRoster: staff.map((s) => ({ name: s.name, role: s.role })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not extract shift details.');
      }

      if (data.calledOutBy) {
        const matchedStaff = staff.find(
          (s) => s.name.toLowerCase() === String(data.calledOutBy).toLowerCase()
        );
        if (matchedStaff) {
          setCalledOutBy(matchedStaff.name);
          setBaseHourlyRate(matchedStaff.hourlyRate);
        } else {
          setCalledOutBy('Open Unassigned Shift');
        }
      }
      if (ROLES.includes(data.roleNeeded)) {
        setRoleNeeded(data.roleNeeded);
      }
      if (typeof data.shiftDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.shiftDate)) {
        setShiftDate(data.shiftDate);
      }
      if (typeof data.startTime === 'string' && /^\d{2}:\d{2}$/.test(data.startTime)) {
        setStartTime(data.startTime);
      }
      if (typeof data.endTime === 'string' && /^\d{2}:\d{2}$/.test(data.endTime)) {
        setEndTime(data.endTime);
      }
      if (typeof data.notes === 'string') {
        setNotes(data.notes);
      }
      if (['none', 'hourly2', 'hourly3', 'flat20'].includes(data.recommendedBonusType)) {
        setBonusType(data.recommendedBonusType);
      }
      setParseFeedback(
        data.bonusReason
          ? `Shift filled from text. ${data.bonusReason}`
          : 'Shift fields filled from text.'
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to parse message.');
    } finally {
      setParsingText(false);
    }
  };

  const handleRecommendStaff = async () => {
    if (sortedCandidates.length === 0 || recommending) return;
    setRecommending(true);
    setAiError(null);

    try {
      const res = await fetch('/api/ai/recommend-staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roleNeeded,
          shiftDate,
          startTime,
          endTime,
          shiftHours,
          overtimeThresholdHours: rules.overtimeThresholdHours,
          candidates: sortedCandidates.map((m) => ({
            id: m.id,
            name: m.name,
            role: m.role,
            status: m.status,
            weeklyHours: m.weeklyHours,
            standbyPriority: m.standbyPriority,
            reliableFills: m.reliableFills,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate staff recommendations.');
      }

      const validPicks: StaffRecommendation[] = Array.isArray(data.picks)
        ? data.picks.filter((p: StaffRecommendation) =>
            sortedCandidates.some((c) => c.id === p.staffId)
          )
        : [];
      setRecommendations(validPicks);
      setRecommendationSummary(data.summary || null);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to suggest picks.');
    } finally {
      setRecommending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;

    const bonusPerHour = bonusType === 'hourly2' ? 2 : bonusType === 'hourly3' ? 3 : 0;
    const bonusFlat = bonusType === 'flat20' ? 20 : 0;

    onSubmit({
      roleNeeded,
      calledOutBy: calledOutBy || 'Open Slot',
      shiftDate,
      startTime,
      endTime,
      baseHourlyRate,
      bonusPerHour,
      bonusFlat,
      blastMode,
      leaveType,
      notes,
      selectedStaffIds: selectedIds,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-callout-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="report-callout-title" className="text-lg font-semibold text-slate-900">
              Report Shift Callout
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Paste a sick text to auto-fill, or enter shift details and dispatch 1-tap claim links.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Smart Callout Text Parser */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="raw-callout-input"
                className="text-xs font-semibold text-slate-800"
              >
                Paste employee&apos;s callout text (optional)
              </label>
              <button
                type="button"
                onClick={() => setRawCalloutText(SAMPLE_CALLOUT_TEXT)}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                Try sample text
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="raw-callout-input"
                type="text"
                value={rawCalloutText}
                onChange={(e) => setRawCalloutText(e.target.value)}
                placeholder="e.g., Hey sorry, Jordan here — can't make 6am-2pm barista today..."
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                disabled={!rawCalloutText.trim() || parsingText}
                onClick={handleAutoFillFromText}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {parsingText ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                <span>{parsingText ? 'Reading...' : 'Auto-Fill Shift'}</span>
              </button>
            </div>
            {parseFeedback && (
              <p className="text-xs text-emerald-700 font-medium">{parseFeedback}</p>
            )}
            {aiError && <p className="text-xs text-red-700 font-medium">{aiError}</p>}
          </div>

          {/* Row 1: Who + Role + Leave Type */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Who Called Out / Off
              </label>
              <select
                value={calledOutBy}
                onChange={(e) => setCalledOutBy(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {staff.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name} ({m.role})
                  </option>
                ))}
                <option value="Open Unassigned Shift">Open Unassigned Shift</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Role Needed
              </label>
              <select
                value={roleNeeded}
                onChange={(e) => setRoleNeeded(e.target.value as StaffRole)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Leave / PTO Tag
              </label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as CalloutLeaveType)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="unplanned">Unplanned Callout</option>
                <option value="paid_pto">Paid PTO (deducts hrs)</option>
                <option value="paid_sick">Paid Sick (deducts hrs)</option>
                <option value="unpaid">Unpaid Time Off</option>
              </select>
              {callerMember && (leaveType === 'paid_pto' || leaveType === 'paid_sick') && (
                <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                  Balance: {callerMember.ptoHoursAvailable ?? 0}h (-{shiftHours}h on blast)
                </p>
              )}
            </div>
          </div>

          {/* Row 2: Date + Time + Base Rate */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Date</label>
              <input
                type="date"
                value={shiftDate}
                onChange={(e) => setShiftDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Start</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                End ({shiftHours}h)
              </label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Base Rate ($/hr)
              </label>
              <input
                type="number"
                step="0.5"
                min="10"
                value={baseHourlyRate}
                onChange={(e) => setBaseHourlyRate(Number(e.target.value) || 0)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Row 3: Incentive + Blast Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Short-Notice Incentive
              </label>
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                {[
                  { id: 'none', label: 'None' },
                  { id: 'hourly2', label: '+$2/hr' },
                  { id: 'hourly3', label: '+$3/hr' },
                  { id: 'flat20', label: '+$20' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBonusType(opt.id as typeof bonusType)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      bonusType === opt.id
                        ? 'bg-white text-slate-900'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Dispatch Mode
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setBlastMode('first-to-claim')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    blastMode === 'first-to-claim'
                      ? 'bg-white text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  First-to-Claim Blast
                </button>
                <button
                  type="button"
                  onClick={() => setBlastMode('ranked-cascade')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    blastMode === 'ranked-cascade'
                      ? 'bg-white text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ranked Cascade
                </button>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Shift Note (shown on staff claim page)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Opening espresso bar. Spare keys in lockbox #2."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          {/* Staff Selector + AI Recommendations */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-slate-900">
                  Recipients ({selectedIds.length} selected)
                </span>
                <span className="text-xs text-slate-500 ml-2">
                  {blastMode === 'ranked-cascade'
                    ? `Wave 1 sends to top ${rules.cascadeWaveSize}`
                    : 'Texted simultaneously'}
                </span>
              </div>

              <button
                type="button"
                disabled={recommending || sortedCandidates.length === 0}
                onClick={handleRecommendStaff}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {recommending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                <span>{recommending ? 'Checking roster...' : 'Suggest Best Picks'}</span>
              </button>
            </div>

            {recommendations.length > 0 && (
              <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Suggested Top Standby Picks
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(recommendations.map((r) => r.staffId))}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                  >
                    Select Only These {recommendations.length}
                  </button>
                </div>
                {recommendationSummary && (
                  <p className="text-xs text-slate-600">{recommendationSummary}</p>
                )}
                <div className="divide-y divide-blue-200/70">
                  {recommendations.map((pick, idx) => (
                    <div
                      key={pick.staffId}
                      className="py-1.5 flex items-baseline justify-between gap-3 text-xs"
                    >
                      <span className="font-semibold text-slate-900 shrink-0">
                        {idx + 1}. {pick.name}
                      </span>
                      <span className="text-slate-600 text-right">{pick.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 max-h-48 overflow-y-auto">
              {sortedCandidates.map((member) => {
                const isSelected = selectedIds.includes(member.id);
                const projectedHours = member.weeklyHours + shiftHours;
                const overtimeRisk = projectedHours > rules.overtimeThresholdHours;
                const onApprovedPto = approvedPtoStaffIds.has(member.id);
                const busy =
                  member.status === 'On Shift' ||
                  member.status === 'Unavailable' ||
                  onApprovedPto;

                return (
                  <label
                    key={member.id}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 transition-colors ${
                      busy ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleStaff(member.id)}
                        className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{member.name}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {member.role} · {member.status} · Priority {member.standbyPriority}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 text-right">
                      {onApprovedPto && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <CalendarOff className="w-3.5 h-3.5" />
                          <span>On Approved PTO</span>
                        </span>
                      )}
                      {overtimeRisk && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>OT ({projectedHours}h)</span>
                        </span>
                      )}
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {member.weeklyHours}h/wk
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={selectedIds.length === 0}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Send Callout Blast ({selectedIds.length})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
