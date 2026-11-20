import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { ShiftCallout } from '../types/shiftfill';
import {
  computeShiftDurationHours,
  formatCurrency,
  formatMinutesToFill,
  formatShiftDate,
} from '../utils/formatters';

interface CoverageLogViewProps {
  callouts: ShiftCallout[];
}

export const CoverageLogView: React.FC<CoverageLogViewProps> = ({ callouts }) => {
  const [search, setSearch] = useState('');

  const resolved = useMemo(() => {
    const q = search.trim().toLowerCase();
    return callouts
      .filter((c) => c.status !== 'open')
      .filter((c) => {
        if (!q) return true;
        return (
          c.roleNeeded.toLowerCase().includes(q) ||
          c.calledOutBy.toLowerCase().includes(q) ||
          (c.coveredByName?.toLowerCase().includes(q) ?? false)
        );
      });
  }, [callouts, search]);

  const leaveLabel = (lt?: ShiftCallout['leaveType']) => {
    switch (lt) {
      case 'paid_pto':
        return 'Paid PTO';
      case 'paid_sick':
        return 'Paid Sick';
      case 'unpaid':
        return 'Unpaid';
      default:
        return 'Unplanned';
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Shift',
      'Hours',
      'Role',
      'Called Out By',
      'Leave Type',
      'Status',
      'Covered By',
      'Time To Fill',
      'Bonus Cost ($)',
    ];
    const rows = resolved.map((c) => {
      const hrs = computeShiftDurationHours(c.startTime, c.endTime);
      const bonusCost = c.status === 'covered' ? hrs * c.bonusPerHour + c.bonusFlat : 0;
      return [
        c.shiftDate,
        `${c.startTime}-${c.endTime}`,
        String(hrs),
        c.roleNeeded,
        c.calledOutBy,
        leaveLabel(c.leaveType),
        c.status,
        c.coveredByName || '',
        formatMinutesToFill(c.createdAt, c.coveredAt),
        bonusCost.toFixed(2),
      ];
    });

    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'shiftfill-coverage-log.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="relative flex-1 max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by role or staff..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
          />
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={resolved.length === 0}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Download CSV</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pl-6 pr-3">Shift Date</th>
                <th className="py-3 px-3">Window</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Called Out</th>
                <th className="py-3 px-3">Covered By</th>
                <th className="py-3 px-3 text-right">Time to Fill</th>
                <th className="py-3 pl-3 pr-6 text-right">Bonus Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {resolved.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No resolved callouts recorded yet.
                  </td>
                </tr>
              ) : (
                resolved.map((c) => {
                  const hrs = computeShiftDurationHours(c.startTime, c.endTime);
                  const bonusTotal =
                    c.status === 'covered' ? hrs * c.bonusPerHour + c.bonusFlat : 0;

                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pl-6 pr-3 text-slate-900 font-medium whitespace-nowrap">
                        {formatShiftDate(c.shiftDate)}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {c.startTime}–{c.endTime} ({hrs}h)
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">{c.roleNeeded}</td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        <span>{c.calledOutBy}</span>
                        {c.leaveType && c.leaveType !== 'unplanned' && (
                          <span className="text-xs text-slate-400 ml-1.5">
                            · {leaveLabel(c.leaveType)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {c.status === 'covered' ? (
                          <span className="font-medium text-emerald-700">{c.coveredByName}</span>
                        ) : (
                          <span className="text-slate-500">Cancelled</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-700 text-right whitespace-nowrap">
                        {formatMinutesToFill(c.createdAt, c.coveredAt)}
                      </td>
                      <td className="py-3 pl-3 pr-6 text-xs font-mono tabular-nums text-slate-700 text-right whitespace-nowrap">
                        {formatCurrency(bonusTotal)}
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
