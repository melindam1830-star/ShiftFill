import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { StaffMember, StaffRole, StaffStatus } from '../types/shiftfill';
import { formatCurrency } from '../utils/formatters';

interface StaffRosterViewProps {
  staff: StaffMember[];
  onAddStaff: (member: Omit<StaffMember, 'id' | 'reliableFills'>) => void;
  onUpdateStatus: (staffId: string, status: StaffStatus) => void;
  onUpdatePriority: (staffId: string, priority: 1 | 2 | 3) => void;
  onUpdatePtoHours: (staffId: string, ptoHoursAvailable: number) => void;
  onRemoveStaff: (staffId: string) => void;
}

const ROLES: StaffRole[] = ['Barista', 'Shift Lead', 'Baker', 'Counter', 'Prep Cook'];
const STATUSES: StaffStatus[] = ['On Call', 'Off Duty', 'On Shift', 'Unavailable'];

export const StaffRosterView: React.FC<StaffRosterViewProps> = ({
  staff,
  onAddStaff,
  onUpdateStatus,
  onUpdatePriority,
  onUpdatePtoHours,
  onRemoveStaff,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');
  const [addOpen, setAddOpen] = useState(false);

  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('Barista');
  const [phone, setPhone] = useState('');
  const [hourlyRate, setHourlyRate] = useState(18.5);
  const [weeklyHours, setWeeklyHours] = useState(20);
  const [ptoHours, setPtoHours] = useState(24);
  const [priority, setPriority] = useState<1 | 2 | 3>(1);
  const [status, setStatus] = useState<StaffStatus>('Off Duty');

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q) ||
        m.phone.includes(q)
      );
    });
  }, [staff, search, roleFilter]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || phone.trim().length < 4) return;
    onAddStaff({
      name: name.trim(),
      role,
      phone: phone.trim(),
      hourlyRate,
      weeklyHours,
      ptoHoursAvailable: ptoHours,
      standbyPriority: priority,
      status,
    });
    setName('');
    setPhone('');
    setPtoHours(24);
    setAddOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff or phone..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | StaffRole)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="all">All Roles ({staff.length})</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setAddOpen((prev) => !prev)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {addOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{addOpen ? 'Close Form' : 'Add Staff Member'}</span>
        </button>
      </div>

      {/* Inline Add Form */}
      {addOpen && (
        <form
          onSubmit={handleAddSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">New Staff Member</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Carlos Rivera"
                maxLength={80}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mobile Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(503) 555-0190"
                minLength={4}
                maxLength={32}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Rate ($/hr)</label>
              <input
                type="number"
                step="0.5"
                min="10"
                value={hourlyRate}
                onChange={(e) => setHourlyRate(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Hrs This Wk</label>
              <input
                type="number"
                min="0"
                max="60"
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">PTO Bal (hrs)</label>
              <input
                type="number"
                min="0"
                max="500"
                step="0.5"
                value={ptoHours}
                onChange={(e) => setPtoHours(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-600">Standby Priority:</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                >
                  <option value={1}>Priority 1 (Call first)</option>
                  <option value={2}>Priority 2</option>
                  <option value={3}>Priority 3</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-600">Initial Status:</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as StaffStatus)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Save to Roster
            </button>
          </div>
        </form>
      )}

      {/* Roster Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pl-6 pr-3">Employee</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Phone</th>
                <th className="py-3 px-3 text-right">Rate</th>
                <th className="py-3 px-3 text-right">Hrs/Wk</th>
                <th className="py-3 px-3 text-right">PTO Bal</th>
                <th className="py-3 px-3 text-right">Past Fills</th>
                <th className="py-3 px-3">Cascade Rank</th>
                <th className="py-3 px-3">Availability</th>
                <th className="py-3 pl-3 pr-6 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-sm text-slate-500">
                    No staff members match your search.
                  </td>
                </tr>
              ) : (
                filteredStaff.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pl-6 pr-3 font-medium text-slate-900 whitespace-nowrap">
                      {member.name}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{member.role}</td>
                    <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {member.phone}
                    </td>
                    <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-700 text-right whitespace-nowrap">
                      {formatCurrency(member.hourlyRate)}/hr
                    </td>
                    <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-700 text-right whitespace-nowrap">
                      {member.weeklyHours}h
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <input
                        type="number"
                        min="0"
                        max="500"
                        step="0.5"
                        value={member.ptoHoursAvailable ?? 0}
                        onChange={(e) =>
                          onUpdatePtoHours(member.id, Math.max(0, Number(e.target.value) || 0))
                        }
                        aria-label={`PTO hours available for ${member.name}`}
                        className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                      />
                    </td>
                    <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-700 text-right whitespace-nowrap">
                      {member.reliableFills}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <select
                        value={member.standbyPriority}
                        onChange={(e) =>
                          onUpdatePriority(member.id, Number(e.target.value) as 1 | 2 | 3)
                        }
                        aria-label={`Standby priority for ${member.name}`}
                        className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                      >
                        <option value={1}>Tier 1</option>
                        <option value={2}>Tier 2</option>
                        <option value={3}>Tier 3</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <select
                        value={member.status}
                        onChange={(e) => onUpdateStatus(member.id, e.target.value as StaffStatus)}
                        aria-label={`Availability status for ${member.name}`}
                        className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right">
                      <button
                        type="button"
                        onClick={() => onRemoveStaff(member.id)}
                        aria-label={`Remove ${member.name}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
