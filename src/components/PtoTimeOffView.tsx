import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Download,
  Plus,
  Radio,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { CreatePtoRequestInput } from '../store/useShiftStore';
import {
  LeaveType,
  PtoRequest,
  PtoRequestStatus,
  StaffMember,
} from '../types/shiftfill';
import { formatShiftDate } from '../utils/formatters';

interface PtoTimeOffViewProps {
  staff: StaffMember[];
  ptoRequests: PtoRequest[];
  onCreateRequest: (input: CreatePtoRequestInput) => void;
  onResolveRequest: (requestId: string, decision: 'approved' | 'denied') => void;
  onDeleteRequest: (requestId: string) => void;
  onCoverShiftForPto: (req: PtoRequest) => void;
}

const LEAVE_LABELS: Record<LeaveType, string> = {
  paid_pto: 'Paid PTO',
  paid_sick: 'Paid Sick',
  unpaid: 'Unpaid Leave',
};

function getTodayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export const PtoTimeOffView: React.FC<PtoTimeOffViewProps> = ({
  staff,
  ptoRequests,
  onCreateRequest,
  onResolveRequest,
  onDeleteRequest,
  onCoverShiftForPto,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PtoRequestStatus>('all');
  const [addOpen, setAddOpen] = useState(false);

  const [staffId, setStaffId] = useState<string>(() => staff[0]?.id ?? '');
  const [leaveType, setLeaveType] = useState<LeaveType>('paid_pto');
  const [startDate, setStartDate] = useState<string>(getTodayYmd);
  const [endDate, setEndDate] = useState<string>(getTodayYmd);
  const [hoursRequested, setHoursRequested] = useState<number>(8);
  const [notes, setNotes] = useState<string>('');
  const [autoApprove, setAutoApprove] = useState<boolean>(false);

  const selectedStaffMember = useMemo(
    () => staff.find((s) => s.id === staffId) ?? staff[0],
    [staff, staffId]
  );

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ptoRequests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.staffName.toLowerCase().includes(q) ||
        r.staffRole.toLowerCase().includes(q) ||
        LEAVE_LABELS[r.leaveType].toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });
  }, [ptoRequests, search, statusFilter]);

  const pendingCount = useMemo(
    () => ptoRequests.filter((r) => r.status === 'pending').length,
    [ptoRequests]
  );

  const approvedCount = useMemo(
    () => ptoRequests.filter((r) => r.status === 'approved').length,
    [ptoRequests]
  );

  const totalPaidHoursApproved = useMemo(
    () =>
      ptoRequests
        .filter((r) => r.status === 'approved' && r.leaveType !== 'unpaid')
        .reduce((acc, r) => acc + r.hoursRequested, 0),
    [ptoRequests]
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = selectedStaffMember?.id;
    if (!targetId) return;
    onCreateRequest({
      staffId: targetId,
      leaveType,
      startDate,
      endDate: endDate < startDate ? startDate : endDate,
      hoursRequested,
      notes,
      autoApprove,
    });
    setNotes('');
    setHoursRequested(8);
    setAutoApprove(false);
    setAddOpen(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'Employee',
      'Role',
      'Leave Type',
      'Start Date',
      'End Date',
      'Hours',
      'Status',
      'Notes',
    ];
    const rows = filteredRequests.map((r) => [
      r.staffName,
      r.staffRole,
      LEAVE_LABELS[r.leaveType],
      r.startDate,
      r.endDate,
      String(r.hoursRequested),
      r.status,
      r.notes,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'shiftfill-pto-requests.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const exceedsBalance =
    leaveType !== 'unpaid' &&
    selectedStaffMember &&
    hoursRequested > (selectedStaffMember.ptoHoursAvailable ?? 0);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Pending Requests</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {pendingCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Approved Time Off</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {approvedCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Paid Leave Hours Approved</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {totalPaidHoursApproved}h
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee or note..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | PtoRequestStatus)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="all">All Requests ({ptoRequests.length})</option>
            <option value="pending">Pending ({pendingCount})</option>
            <option value="approved">Approved ({approvedCount})</option>
            <option value="denied">Denied</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRequests.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download CSV</span>
          </button>

          <button
            type="button"
            disabled={staff.length === 0}
            onClick={() => {
              if (!staffId && staff[0]) setStaffId(staff[0].id);
              setAddOpen((prev) => !prev);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {addOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{addOpen ? 'Close Form' : 'Add Time-Off Request'}</span>
          </button>
        </div>
      </div>

      {/* Inline Add PTO Form */}
      {addOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Log Time-Off / PTO Request</h3>
            {selectedStaffMember && (
              <span className="text-xs font-mono tabular-nums text-slate-600">
                Available balance: {selectedStaffMember.ptoHoursAvailable ?? 0}h PTO
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Employee</label>
              <select
                value={selectedStaffMember?.id ?? ''}
                onChange={(e) => setStaffId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {staff.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.ptoHoursAvailable ?? 0}h PTO)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Leave Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="paid_pto">Paid PTO</option>
                <option value="paid_sick">Paid Sick</option>
                <option value="unpaid">Unpaid Leave</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartDate(next);
                  if (endDate < next) setEndDate(next);
                }}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Hours</label>
              <input
                type="number"
                min="1"
                max="240"
                step="0.5"
                value={hoursRequested}
                onChange={(e) => setHoursRequested(Math.max(1, Number(e.target.value) || 1))}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Note (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={300}
                placeholder="e.g., Family travel — needs Saturday opener covered"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex flex-col sm:flex-row lg:justify-end items-start sm:items-center gap-4 pt-2 lg:pt-5">
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={autoApprove}
                  onChange={(e) => setAutoApprove(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                <span>Approve &amp; deduct PTO now</span>
              </label>

              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Save Request
              </button>
            </div>
          </div>

          {exceedsBalance && (
            <p className="text-xs text-amber-700 font-medium">
              Note: {hoursRequested}h exceeds {selectedStaffMember?.name}&apos;s current{' '}
              {selectedStaffMember?.ptoHoursAvailable ?? 0}h PTO balance (balance will clamp at 0h
              if approved).
            </p>
          )}
        </form>
      )}

      {/* Requests Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pl-6 pr-3">Employee</th>
                <th className="py-3 px-3">Leave Type</th>
                <th className="py-3 px-3">Dates</th>
                <th className="py-3 px-3 text-right">Hours</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Notes</th>
                <th className="py-3 pl-3 pr-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No time-off requests match your filter.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => {
                  const singleDay = req.startDate === req.endDate;
                  return (
                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 pl-6 pr-3 whitespace-nowrap">
                        <span className="font-medium text-slate-900">{req.staffName}</span>
                        <span className="text-xs text-slate-500 ml-2">{req.staffRole}</span>
                      </td>
                      <td className="py-3.5 px-3 text-slate-700 whitespace-nowrap">
                        {LEAVE_LABELS[req.leaveType]}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {singleDay
                          ? formatShiftDate(req.startDate)
                          : `${formatShiftDate(req.startDate)} – ${formatShiftDate(req.endDate)}`}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-slate-900 text-right whitespace-nowrap">
                        {req.hoursRequested}h
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {req.status === 'approved' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Approved</span>
                          </span>
                        )}
                        {req.status === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>Pending</span>
                          </span>
                        )}
                        {req.status === 'denied' && (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                            <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Denied</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-500 max-w-xs truncate">
                        {req.notes || '—'}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {req.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onResolveRequest(req.id, 'approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onResolveRequest(req.id, 'denied')}
                                className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                              >
                                Deny
                              </button>
                            </>
                          )}
                          {req.status !== 'denied' && (
                            <button
                              type="button"
                              onClick={() => onCoverShiftForPto(req)}
                              title="Create a shift blast to cover this time off"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                            >
                              <Radio className="w-3.5 h-3.5" />
                              <span>Cover Shift</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteRequest(req.id)}
                            aria-label={`Delete PTO request for ${req.staffName}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
