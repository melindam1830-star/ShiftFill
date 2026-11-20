export type StaffStatus = 'Off Duty' | 'On Call' | 'On Shift' | 'Unavailable';

export type StaffRole = 'Barista' | 'Shift Lead' | 'Baker' | 'Counter' | 'Prep Cook';

export type BlastMode = 'first-to-claim' | 'ranked-cascade';

export type CalloutStatus = 'open' | 'covered' | 'cancelled';

export type LeaveType = 'paid_pto' | 'paid_sick' | 'unpaid';

export type CalloutLeaveType = 'unplanned' | LeaveType;

export type PtoRequestStatus = 'pending' | 'approved' | 'denied';

export type DispatchStatus =
  | 'queued'
  | 'sent'
  | 'viewed'
  | 'declined'
  | 'claimed'
  | 'closed_filled';

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  phone: string;
  hourlyRate: number;
  weeklyHours: number;
  standbyPriority: 1 | 2 | 3;
  status: StaffStatus;
  reliableFills: number;
  ptoHoursAvailable?: number;
}

export interface PtoRequest {
  id: string;
  staffId: string;
  staffName: string;
  staffRole: StaffRole;
  leaveType: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  hoursRequested: number;
  status: PtoRequestStatus;
  notes: string;
  createdAt: string;
}

export interface CalloutDispatch {
  staffId: string;
  tokenId?: string;
  staffName: string;
  phone: string;
  role: StaffRole;
  hourlyRate: number;
  weeklyHours: number;
  wave: number;
  status: DispatchStatus;
  sentAt: string | null;
  respondedAt: string | null;
  declineReason?: string;
}

export interface ShiftCallout {
  id: string;
  businessName: string;
  roleNeeded: StaffRole;
  calledOutBy: string;
  shiftDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  baseHourlyRate: number;
  bonusPerHour: number;
  bonusFlat: number;
  blastMode: BlastMode;
  currentWave: number;
  status: CalloutStatus;
  leaveType?: CalloutLeaveType;
  createdAt: string;
  coveredAt: string | null;
  coveredByStaffId: string | null;
  coveredByName: string | null;
  notes: string;
  dispatches: CalloutDispatch[];
}

export interface BlastRules {
  businessName: string;
  defaultBlastMode: BlastMode;
  cascadeWaveSize: number;
  cascadeIntervalMinutes: number;
  overtimeThresholdHours: number;
  blockOvertimeStaff: boolean;
  blockPtoStaff?: boolean;
  defaultBonusPerHour: number;
  autoCloseMessage: string;
}
