import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_RULES,
  INITIAL_CALLOUTS,
  INITIAL_PTO_REQUESTS,
  INITIAL_STAFF,
} from '../data/seedData';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  BlastMode,
  BlastRules,
  CalloutDispatch,
  CalloutLeaveType,
  DispatchStatus,
  LeaveType,
  PtoRequest,
  PtoRequestStatus,
  ShiftCallout,
  StaffMember,
  StaffRole,
  StaffStatus,
} from '../types/shiftfill';
import {
  buildAutoCloseSmsText,
  buildClaimUrl,
  computeShiftDurationHours,
  formatShiftDate,
} from '../utils/formatters';

const STORAGE_KEY = 'shiftfill_state_v1';
const CHANNEL_NAME = 'shiftfill_sync_channel';

interface ShiftFillState {
  staff: StaffMember[];
  callouts: ShiftCallout[];
  rules: BlastRules;
  ptoRequests: PtoRequest[];
}

export interface CreateCalloutInput {
  roleNeeded: StaffRole;
  calledOutBy: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  baseHourlyRate: number;
  bonusPerHour: number;
  bonusFlat: number;
  blastMode: BlastMode;
  leaveType?: CalloutLeaveType;
  notes: string;
  selectedStaffIds: string[];
}

export interface CreatePtoRequestInput {
  staffId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  hoursRequested: number;
  notes: string;
  autoApprove?: boolean;
}

export interface SmsDeliveryBanner {
  text: string;
  tone: 'info' | 'success' | 'warning';
}

interface CloudCalloutDoc {
  ownerUid: string;
  businessName: string;
  roleNeeded: StaffRole;
  calledOutBy: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  baseHourlyRate: number;
  bonusPerHour: number;
  bonusFlat: number;
  blastMode: BlastMode;
  currentWave: number;
  status: 'open' | 'covered' | 'cancelled';
  leaveType?: CalloutLeaveType;
  coveredAt?: Timestamp;
  coveredByStaffId?: string;
  coveredByName?: string;
  notes: string;
  createdAt?: Timestamp;
}

interface CloudPtoRequestDoc {
  ownerUid: string;
  staffId: string;
  staffName: string;
  staffRole: StaffRole;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  hoursRequested: number;
  status: PtoRequestStatus;
  notes: string;
  createdAt?: Timestamp;
}

interface CloudClaimLinkDoc {
  ownerUid: string;
  shopId: string;
  calloutId: string;
  staffId: string;
  recipientFirstName: string;
  recipientRole: StaffRole;
  weeklyHours: number;
  wave: number;
  dispatchStatus: DispatchStatus;
  declineReason: string;
  sentAt?: Timestamp;
  respondedAt?: Timestamp;
}

interface CloudShiftBoardDoc {
  ownerUid: string;
  shopId: string;
  status: 'open' | 'covered' | 'cancelled';
  coveredByStaffId: string;
  coveredByFirstName: string;
  coveredAt?: Timestamp;
}

function tsToIso(ts?: Timestamp | null): string | null {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') return ts.toDate().toISOString();
  return null;
}

function randomId(prefix: string): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${Date.now().toString(36)}-${hex}`;
}

function getTodayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function clampPtoHours(value: number): number {
  return Math.min(500, Math.max(0, Number(Number(value || 0).toFixed(1))));
}

function loadLocalState(): ShiftFillState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ShiftFillState>;
      if (Array.isArray(parsed.staff) && Array.isArray(parsed.callouts) && parsed.rules) {
        return {
          staff: parsed.staff.map((m) => ({
            ...m,
            ptoHoursAvailable:
              typeof m.ptoHoursAvailable === 'number' ? m.ptoHoursAvailable : 24,
          })),
          callouts: parsed.callouts,
          rules: {
            ...DEFAULT_RULES,
            ...parsed.rules,
            blockPtoStaff: parsed.rules.blockPtoStaff ?? true,
          },
          ptoRequests: Array.isArray(parsed.ptoRequests)
            ? parsed.ptoRequests
            : INITIAL_PTO_REQUESTS,
        };
      }
    }
  } catch {
    // Fallback to seed state
  }
  return {
    staff: INITIAL_STAFF,
    callouts: INITIAL_CALLOUTS,
    rules: DEFAULT_RULES,
    ptoRequests: INITIAL_PTO_REQUESTS,
  };
}

export function useShiftStore() {
  const [localState, setLocalState] = useState<ShiftFillState>(loadLocalState);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [twilioConfigured, setTwilioConfigured] = useState(false);
  const [twilioSenderPreview, setTwilioSenderPreview] = useState<string | null>(null);
  const [smsBanner, setSmsBanner] = useState<SmsDeliveryBanner | null>(null);

  // Cloud state slices
  const [cloudRules, setCloudRules] = useState<BlastRules | null>(null);
  const [cloudStaff, setCloudStaff] = useState<StaffMember[]>([]);
  const [cloudCallouts, setCloudCallouts] = useState<{ id: string; data: CloudCalloutDoc }[]>([]);
  const [cloudPtoRequests, setCloudPtoRequests] = useState<
    { id: string; data: CloudPtoRequestDoc }[]
  >([]);
  const [cloudClaimLinks, setCloudClaimLinks] = useState<
    { id: string; data: CloudClaimLinkDoc }[]
  >([]);
  const [cloudShiftBoards, setCloudShiftBoards] = useState<
    { id: string; data: CloudShiftBoardDoc }[]
  >([]);
  const [cloudReady, setCloudReady] = useState(false);

  const isCloudMode = Boolean(user && user.emailVerified);

  // Check server Twilio configuration status once
  useEffect(() => {
    fetch('/api/sms/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setTwilioConfigured(Boolean(data.configured));
          setTwilioSenderPreview(data.senderPreview ?? null);
        }
      })
      .catch(() => {});
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) {
        setCloudRules(null);
        setCloudStaff([]);
        setCloudCallouts([]);
        setCloudPtoRequests([]);
        setCloudClaimLinks([]);
        setCloudShiftBoards([]);
        setCloudReady(false);
      }
    });
    return () => unsub();
  }, []);

  // Bootstrap and subscribe to Cloud Firestore when authenticated
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const uid = user.uid;
    let cancelled = false;
    const unsubs: (() => void)[] = [];

    const ensureShopDocAndSubscribe = async () => {
      const shopRef = doc(db, 'shops', uid);
      let exists = false;
      try {
        const snap = await getDoc(shopRef);
        exists = snap.exists();
      } catch (err) {
        if (!cancelled) {
          handleFirestoreError(err, OperationType.GET, `shops/${uid}`);
        }
        return;
      }

      if (!exists && !cancelled) {
        try {
          await setDoc(shopRef, {
            ownerUid: uid,
            businessName: DEFAULT_RULES.businessName,
            defaultBlastMode: DEFAULT_RULES.defaultBlastMode,
            cascadeWaveSize: DEFAULT_RULES.cascadeWaveSize,
            cascadeIntervalMinutes: DEFAULT_RULES.cascadeIntervalMinutes,
            overtimeThresholdHours: DEFAULT_RULES.overtimeThresholdHours,
            blockOvertimeStaff: DEFAULT_RULES.blockOvertimeStaff,
            blockPtoStaff: DEFAULT_RULES.blockPtoStaff ?? true,
            defaultBonusPerHour: DEFAULT_RULES.defaultBonusPerHour,
            autoCloseMessage: DEFAULT_RULES.autoCloseMessage,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          if (!cancelled) {
            handleFirestoreError(err, OperationType.CREATE, `shops/${uid}`);
          }
          return;
        }
      }

      if (cancelled) return;

      unsubs.push(
        onSnapshot(
          shopRef,
          (snap) => {
            if (snap.exists()) {
              const d = snap.data();
              setCloudRules({
                businessName: d.businessName,
                defaultBlastMode: d.defaultBlastMode,
                cascadeWaveSize: d.cascadeWaveSize,
                cascadeIntervalMinutes: d.cascadeIntervalMinutes,
                overtimeThresholdHours: d.overtimeThresholdHours,
                blockOvertimeStaff: d.blockOvertimeStaff,
                blockPtoStaff: d.blockPtoStaff ?? true,
                defaultBonusPerHour: d.defaultBonusPerHour,
                autoCloseMessage: d.autoCloseMessage,
              });
              setCloudReady(true);
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `shops/${uid}`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'shops', uid, 'staff'), where('ownerUid', '==', uid)),
          (snap) => {
            const items: StaffMember[] = snap.docs.map((d) => {
              const v = d.data();
              return {
                id: d.id,
                name: v.name,
                role: v.role,
                phone: v.phone,
                hourlyRate: v.hourlyRate,
                weeklyHours: v.weeklyHours,
                standbyPriority: v.standbyPriority,
                status: v.status,
                reliableFills: v.reliableFills,
                ptoHoursAvailable:
                  typeof v.ptoHoursAvailable === 'number' ? v.ptoHoursAvailable : 24,
              };
            });
            setCloudStaff(items);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `shops/${uid}/staff`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'shops', uid, 'callouts'), where('ownerUid', '==', uid)),
          (snap) => {
            const items = snap.docs.map((d) => ({
              id: d.id,
              data: d.data() as CloudCalloutDoc,
            }));
            setCloudCallouts(items);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `shops/${uid}/callouts`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'shops', uid, 'ptoRequests'), where('ownerUid', '==', uid)),
          (snap) => {
            const items = snap.docs.map((d) => ({
              id: d.id,
              data: d.data() as CloudPtoRequestDoc,
            }));
            setCloudPtoRequests(items);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `shops/${uid}/ptoRequests`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'claimLinks'), where('ownerUid', '==', uid)),
          (snap) => {
            setCloudClaimLinks(
              snap.docs.map((d) => ({
                id: d.id,
                data: d.data() as CloudClaimLinkDoc,
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'claimLinks')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'shiftBoards'), where('ownerUid', '==', uid)),
          (snap) => {
            setCloudShiftBoards(
              snap.docs.map((d) => ({
                id: d.id,
                data: d.data() as CloudShiftBoardDoc,
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'shiftBoards')
        )
      );
    };

    void ensureShopDocAndSubscribe();

    return () => {
      cancelled = true;
      unsubs.forEach((unsub) => unsub());
    };
  }, [user]);

  // Auto-reconcile remote phone claims (shiftBoards -> callouts + sibling claimLinks)
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const uid = user.uid;

    for (const board of cloudShiftBoards) {
      if (board.data.status !== 'covered') continue;
      const callout = cloudCallouts.find((c) => c.id === board.id);
      if (!callout || callout.data.status !== 'open') continue;

      const staffMember = cloudStaff.find((s) => s.id === board.data.coveredByStaffId);
      const fullName = staffMember?.name ?? board.data.coveredByFirstName ?? 'Team Member';

      const batch = writeBatch(db);
      batch.update(doc(db, 'shops', uid, 'callouts', board.id), {
        status: 'covered',
        coveredAt: board.data.coveredAt ?? serverTimestamp(),
        coveredByStaffId: board.data.coveredByStaffId,
        coveredByName: fullName,
        updatedAt: serverTimestamp(),
      });

      const siblings = cloudClaimLinks.filter(
        (l) =>
          l.data.calloutId === board.id &&
          l.data.staffId !== board.data.coveredByStaffId &&
          (l.data.dispatchStatus === 'sent' || l.data.dispatchStatus === 'viewed')
      );
      for (const link of siblings) {
        batch.update(doc(db, 'claimLinks', link.id), {
          dispatchStatus: 'closed_filled',
          respondedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (staffMember) {
        batch.update(doc(db, 'shops', uid, 'staff', staffMember.id), {
          reliableFills: staffMember.reliableFills + 1,
          status: 'On Shift',
          updatedAt: serverTimestamp(),
        });
      }

      batch.commit().catch(() => {});
    }
  }, [user, cloudShiftBoards, cloudCallouts, cloudClaimLinks, cloudStaff]);

  // LocalStorage + BroadcastChannel sync for signed-out sandbox mode
  const persistLocal = useCallback((next: ShiftFillState) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(CHANNEL_NAME);
        ch.postMessage({ type: 'SYNC', payload: next });
        ch.close();
      }
    } catch {
      // ignore
    }
  }, []);

  const updateLocalState = useCallback(
    (updater: (prev: ShiftFillState) => ShiftFillState) => {
      setLocalState((prev) => {
        const next = updater(prev);
        persistLocal(next);
        return next;
      });
    },
    [persistLocal]
  );

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setLocalState(JSON.parse(e.newValue) as ShiftFillState);
        } catch {
          // ignore
        }
      }
    };
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data?.type === 'SYNC' && event.data.payload) {
          setLocalState(event.data.payload);
        }
      };
    }
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
    };
  }, []);

  // Build unified ShiftCallout[] view model from Cloud docs
  const mergedCloudCallouts = useMemo<ShiftCallout[]>(() => {
    return cloudCallouts
      .map((c) => {
        const board = cloudShiftBoards.find((b) => b.id === c.id)?.data;
        const links = cloudClaimLinks
          .filter((l) => l.data.calloutId === c.id)
          .sort((a, b) => a.data.wave - b.data.wave);

        const effectiveStatus =
          board?.status === 'covered' ? 'covered' : c.data.status;

        const coveredName =
          board?.status === 'covered'
            ? cloudStaff.find((s) => s.id === board.coveredByStaffId)?.name ??
              board.coveredByFirstName
            : c.data.coveredByName ?? null;

        const dispatches: CalloutDispatch[] = links.map((l) => {
          const staffMatch = cloudStaff.find((s) => s.id === l.data.staffId);
          return {
            staffId: l.data.staffId,
            tokenId: l.id,
            staffName: staffMatch?.name ?? l.data.recipientFirstName,
            phone: staffMatch?.phone ?? 'Private',
            role: l.data.recipientRole,
            hourlyRate: staffMatch?.hourlyRate ?? c.data.baseHourlyRate,
            weeklyHours: l.data.weeklyHours,
            wave: l.data.wave,
            status: l.data.dispatchStatus,
            sentAt: tsToIso(l.data.sentAt),
            respondedAt: tsToIso(l.data.respondedAt),
            declineReason: l.data.declineReason || undefined,
          };
        });

        return {
          id: c.id,
          businessName: c.data.businessName,
          roleNeeded: c.data.roleNeeded,
          calledOutBy: c.data.calledOutBy,
          shiftDate: c.data.shiftDate,
          startTime: c.data.startTime,
          endTime: c.data.endTime,
          baseHourlyRate: c.data.baseHourlyRate,
          bonusPerHour: c.data.bonusPerHour,
          bonusFlat: c.data.bonusFlat,
          blastMode: c.data.blastMode,
          currentWave: c.data.currentWave,
          status: effectiveStatus,
          leaveType: c.data.leaveType,
          createdAt: tsToIso(c.data.createdAt) ?? new Date().toISOString(),
          coveredAt: tsToIso(board?.coveredAt ?? c.data.coveredAt),
          coveredByStaffId: board?.coveredByStaffId || c.data.coveredByStaffId || null,
          coveredByName: coveredName,
          notes: c.data.notes,
          dispatches,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [cloudCallouts, cloudShiftBoards, cloudClaimLinks, cloudStaff]);

  const mergedCloudPtoRequests = useMemo<PtoRequest[]>(() => {
    return cloudPtoRequests
      .map((r) => ({
        id: r.id,
        staffId: r.data.staffId,
        staffName: r.data.staffName,
        staffRole: r.data.staffRole,
        leaveType: r.data.leaveType,
        startDate: r.data.startDate,
        endDate: r.data.endDate,
        hoursRequested: r.data.hoursRequested,
        status: r.data.status,
        notes: r.data.notes,
        createdAt: tsToIso(r.data.createdAt) ?? new Date().toISOString(),
      }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [cloudPtoRequests]);

  const activeStaff = isCloudMode ? cloudStaff : localState.staff;
  const activeCallouts = isCloudMode ? mergedCloudCallouts : localState.callouts;
  const activeRules = isCloudMode ? cloudRules ?? DEFAULT_RULES : localState.rules;
  const activePtoRequests = isCloudMode ? mergedCloudPtoRequests : localState.ptoRequests;

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setSmsBanner(null);
  }, []);

  const triggerSmsBlast = useCallback(
    async (
      calloutId: string,
      calloutMeta: {
        businessName: string;
        roleNeeded: StaffRole;
        shiftDate: string;
        startTime: string;
        endTime: string;
        bonusPerHour: number;
        bonusFlat: number;
      },
      recipients: { staffId: string; firstName: string; phone: string; tokenId?: string }[],
      rulesSnapshot: BlastRules
    ) => {
      if (recipients.length === 0) return;
      const durationHours = computeShiftDurationHours(
        calloutMeta.startTime,
        calloutMeta.endTime
      );
      const dateLabel = formatShiftDate(calloutMeta.shiftDate);
      const bonusText =
        calloutMeta.bonusPerHour > 0
          ? `(+$${calloutMeta.bonusPerHour}/hr bonus)`
          : calloutMeta.bonusFlat > 0
          ? `(+$${calloutMeta.bonusFlat} bonus)`
          : '';

      const autoCloseMessage = buildAutoCloseSmsText(
        {
          id: calloutId,
          ...calloutMeta,
          calledOutBy: '',
          baseHourlyRate: 0,
          blastMode: 'first-to-claim',
          currentWave: 1,
          status: 'open',
          createdAt: '',
          coveredAt: null,
          coveredByStaffId: null,
          coveredByName: null,
          notes: '',
          dispatches: [],
        },
        rulesSnapshot
      );

      try {
        const res = await fetch('/api/sms/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            calloutId,
            businessName: calloutMeta.businessName,
            roleNeeded: calloutMeta.roleNeeded,
            dateLabel,
            startTime: calloutMeta.startTime,
            endTime: calloutMeta.endTime,
            durationHours,
            bonusText,
            autoCloseMessage,
            recipients: recipients.map((r) => ({
              staffId: r.staffId,
              firstName: r.firstName,
              phone: r.phone,
              claimUrl: buildClaimUrl(calloutId, r.staffId, r.tokenId),
            })),
          }),
        });
        const data = await res.json();
        if (data.configured) {
          setSmsBanner({
            tone: data.failedCount > 0 ? 'warning' : 'success',
            text:
              data.failedCount > 0
                ? `Sent ${data.sentCount} SMS via Twilio (${data.failedCount} failed — check phone numbers).`
                : `Sent ${data.sentCount} real SMS claim links via Twilio.`,
          });
        } else {
          setSmsBanner({
            tone: 'info',
            text: 'Claim links created. Add Twilio keys in Secrets to auto-text phones, or copy/open links below.',
          });
        }
      } catch {
        // Ignore network errors silently during local testing
      }
    },
    []
  );

  const createCallout = useCallback(
    async (input: CreateCalloutInput): Promise<ShiftCallout | null> => {
      if (isCloudMode && user) {
        const uid = user.uid;
        const calloutId = randomId('co');
        const rulesSnap = cloudRules ?? DEFAULT_RULES;
        const selectedMembers = cloudStaff
          .filter((m) => input.selectedStaffIds.includes(m.id))
          .sort((a, b) => a.standbyPriority - b.standbyPriority || a.weeklyHours - b.weeklyHours);

        const waveSize = Math.max(1, rulesSnap.cascadeWaveSize);
        const batch = writeBatch(db);

        batch.set(doc(db, 'shiftBoards', calloutId), {
          ownerUid: uid,
          shopId: uid,
          status: 'open',
          coveredByStaffId: '',
          coveredByFirstName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const safeBusinessName = (rulesSnap.businessName.trim() || DEFAULT_RULES.businessName).slice(0, 100);
        const safeCalledOutBy = (input.calledOutBy.trim() || 'Open Slot').slice(0, 80);
        const safeCalledOutFirst = (safeCalledOutBy.split(' ')[0] || safeCalledOutBy).slice(0, 60);
        const safeNotes = input.notes.trim().slice(0, 400);
        const safeBaseRate = Math.min(500, Math.max(0, Number(input.baseHourlyRate) || 0));
        const safeBonusHour = Math.min(200, Math.max(0, Number(input.bonusPerHour) || 0));
        const safeBonusFlat = Math.min(1000, Math.max(0, Number(input.bonusFlat) || 0));
        const safeLeaveType: CalloutLeaveType = input.leaveType ?? 'unplanned';
        const shiftHours = computeShiftDurationHours(input.startTime, input.endTime);

        batch.set(doc(db, 'shops', uid, 'callouts', calloutId), {
          ownerUid: uid,
          businessName: safeBusinessName,
          roleNeeded: input.roleNeeded,
          calledOutBy: safeCalledOutBy,
          shiftDate: input.shiftDate,
          startTime: input.startTime,
          endTime: input.endTime,
          baseHourlyRate: safeBaseRate,
          bonusPerHour: safeBonusHour,
          bonusFlat: safeBonusFlat,
          blastMode: input.blastMode,
          currentWave: 1,
          status: 'open',
          leaveType: safeLeaveType,
          notes: safeNotes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (safeLeaveType === 'paid_pto' || safeLeaveType === 'paid_sick') {
          const caller = cloudStaff.find(
            (s) => s.name.toLowerCase() === safeCalledOutBy.toLowerCase()
          );
          if (caller) {
            const currentPto = caller.ptoHoursAvailable ?? 0;
            const nextPto = clampPtoHours(currentPto - shiftHours);
            batch.update(doc(db, 'shops', uid, 'staff', caller.id), {
              ptoHoursAvailable: nextPto,
              updatedAt: serverTimestamp(),
            });
          }
        }

        const immediateSmsTargets: {
          staffId: string;
          firstName: string;
          phone: string;
          tokenId: string;
        }[] = [];

        selectedMembers.forEach((member, index) => {
          const wave = Math.min(
            20,
            input.blastMode === 'ranked-cascade' ? Math.floor(index / waveSize) + 1 : 1
          );
          const isImmediate = wave === 1;
          const tokenId = randomId('tk');
          const firstName = (member.name.split(' ')[0] || member.name || 'Team').slice(0, 60);

          const payload: Record<string, unknown> = {
            ownerUid: uid,
            shopId: uid,
            calloutId,
            staffId: member.id,
            recipientFirstName: firstName,
            recipientRole: member.role,
            weeklyHours: Math.min(120, Math.max(0, Number(member.weeklyHours) || 0)),
            wave,
            businessName: safeBusinessName,
            roleNeeded: input.roleNeeded,
            calledOutFirstName: safeCalledOutFirst,
            shiftDate: input.shiftDate,
            startTime: input.startTime,
            endTime: input.endTime,
            baseHourlyRate: safeBaseRate,
            bonusPerHour: safeBonusHour,
            bonusFlat: safeBonusFlat,
            notes: safeNotes,
            dispatchStatus: isImmediate ? 'sent' : 'queued',
            declineReason: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (isImmediate) {
            payload.sentAt = serverTimestamp();
            immediateSmsTargets.push({
              staffId: member.id,
              firstName,
              phone: member.phone,
              tokenId,
            });
          }

          batch.set(doc(db, 'claimLinks', tokenId), payload);
        });

        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `shops/${uid}/callouts/${calloutId}`);
        }

        await triggerSmsBlast(
          calloutId,
          {
            businessName: rulesSnap.businessName,
            roleNeeded: input.roleNeeded,
            shiftDate: input.shiftDate,
            startTime: input.startTime,
            endTime: input.endTime,
            bonusPerHour: input.bonusPerHour,
            bonusFlat: input.bonusFlat,
          },
          immediateSmsTargets,
          rulesSnap
        );

        return {
          id: calloutId,
          businessName: rulesSnap.businessName,
          roleNeeded: input.roleNeeded,
          calledOutBy: input.calledOutBy,
          shiftDate: input.shiftDate,
          startTime: input.startTime,
          endTime: input.endTime,
          baseHourlyRate: input.baseHourlyRate,
          bonusPerHour: input.bonusPerHour,
          bonusFlat: input.bonusFlat,
          blastMode: input.blastMode,
          currentWave: 1,
          status: 'open',
          leaveType: safeLeaveType,
          createdAt: new Date().toISOString(),
          coveredAt: null,
          coveredByStaffId: null,
          coveredByName: null,
          notes: input.notes.trim(),
          dispatches: [],
        };
      }

      // Local Sandbox Mode
      const nowIso = new Date().toISOString();
      const id = `co-${Date.now().toString(36)}`;
      let createdRef: ShiftCallout | null = null;
      const immediateRecipients: { staffId: string; firstName: string; phone: string }[] = [];
      const safeLeaveType: CalloutLeaveType = input.leaveType ?? 'unplanned';
      const shiftHours = computeShiftDurationHours(input.startTime, input.endTime);

      updateLocalState((prev) => {
        const selectedMembers = prev.staff
          .filter((m) => input.selectedStaffIds.includes(m.id))
          .sort((a, b) => a.standbyPriority - b.standbyPriority || a.weeklyHours - b.weeklyHours);
        const waveSize = Math.max(1, prev.rules.cascadeWaveSize);

        const dispatches: CalloutDispatch[] = selectedMembers.map((member, index) => {
          const wave = input.blastMode === 'ranked-cascade' ? Math.floor(index / waveSize) + 1 : 1;
          const isImmediate = wave === 1;
          if (isImmediate) {
            immediateRecipients.push({
              staffId: member.id,
              firstName: member.name.split(' ')[0] || member.name,
              phone: member.phone,
            });
          }
          return {
            staffId: member.id,
            staffName: member.name,
            phone: member.phone,
            role: member.role,
            hourlyRate: member.hourlyRate,
            weeklyHours: member.weeklyHours,
            wave,
            status: isImmediate ? 'sent' : 'queued',
            sentAt: isImmediate ? nowIso : null,
            respondedAt: null,
          };
        });

        const created: ShiftCallout = {
          id,
          businessName: prev.rules.businessName,
          roleNeeded: input.roleNeeded,
          calledOutBy: input.calledOutBy,
          shiftDate: input.shiftDate,
          startTime: input.startTime,
          endTime: input.endTime,
          baseHourlyRate: input.baseHourlyRate,
          bonusPerHour: input.bonusPerHour,
          bonusFlat: input.bonusFlat,
          blastMode: input.blastMode,
          currentWave: 1,
          status: 'open',
          leaveType: safeLeaveType,
          createdAt: nowIso,
          coveredAt: null,
          coveredByStaffId: null,
          coveredByName: null,
          notes: input.notes.trim(),
          dispatches,
        };
        createdRef = created;

        const nextStaff =
          safeLeaveType === 'paid_pto' || safeLeaveType === 'paid_sick'
            ? prev.staff.map((m) =>
                m.name.toLowerCase() === input.calledOutBy.trim().toLowerCase()
                  ? {
                      ...m,
                      ptoHoursAvailable: clampPtoHours((m.ptoHoursAvailable ?? 0) - shiftHours),
                    }
                  : m
              )
            : prev.staff;

        return { ...prev, staff: nextStaff, callouts: [created, ...prev.callouts] };
      });

      void triggerSmsBlast(
        id,
        {
          businessName: localState.rules.businessName,
          roleNeeded: input.roleNeeded,
          shiftDate: input.shiftDate,
          startTime: input.startTime,
          endTime: input.endTime,
          bonusPerHour: input.bonusPerHour,
          bonusFlat: input.bonusFlat,
        },
        immediateRecipients,
        localState.rules
      );

      return createdRef;
    },
    [isCloudMode, user, cloudRules, cloudStaff, triggerSmsBlast, updateLocalState, localState.rules]
  );

  const markDispatchViewed = useCallback(
    (calloutId: string, staffId: string) => {
      if (isCloudMode) {
        const link = cloudClaimLinks.find(
          (l) => l.data.calloutId === calloutId && l.data.staffId === staffId
        );
        if (link && link.data.dispatchStatus === 'sent') {
          updateDoc(doc(db, 'claimLinks', link.id), {
            dispatchStatus: 'viewed',
            respondedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return;
      }

      const nowIso = new Date().toISOString();
      updateLocalState((prev) => ({
        ...prev,
        callouts: prev.callouts.map((c) =>
          c.id === calloutId && c.status === 'open'
            ? {
                ...c,
                dispatches: c.dispatches.map((d) =>
                  d.staffId === staffId && d.status === 'sent'
                    ? { ...d, status: 'viewed', respondedAt: nowIso }
                    : d
                ),
              }
            : c
        ),
      }));
    },
    [isCloudMode, cloudClaimLinks, updateLocalState]
  );

  const declineDispatch = useCallback(
    (calloutId: string, staffId: string, reason?: string) => {
      if (isCloudMode) {
        const link = cloudClaimLinks.find(
          (l) => l.data.calloutId === calloutId && l.data.staffId === staffId
        );
        if (link && (link.data.dispatchStatus === 'sent' || link.data.dispatchStatus === 'viewed')) {
          updateDoc(doc(db, 'claimLinks', link.id), {
            dispatchStatus: 'declined',
            declineReason: (reason?.trim() || 'Unavailable').slice(0, 140),
            respondedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `claimLinks/${link.id}`));
        }
        return;
      }

      const nowIso = new Date().toISOString();
      updateLocalState((prev) => ({
        ...prev,
        callouts: prev.callouts.map((c) =>
          c.id === calloutId && c.status === 'open'
            ? {
                ...c,
                dispatches: c.dispatches.map((d) =>
                  d.staffId === staffId && d.status !== 'claimed' && d.status !== 'closed_filled'
                    ? {
                        ...d,
                        status: 'declined',
                        respondedAt: nowIso,
                        declineReason: reason?.trim() || 'Unavailable',
                      }
                    : d
                ),
              }
            : c
        ),
      }));
    },
    [isCloudMode, cloudClaimLinks, updateLocalState]
  );

  const claimShift = useCallback(
    (calloutId: string, staffId: string): { success: boolean; claimedBy?: string } => {
      if (isCloudMode && user) {
        const uid = user.uid;
        const callout = mergedCloudCallouts.find((c) => c.id === calloutId);
        if (!callout) return { success: false };
        if (callout.status === 'covered') {
          return { success: false, claimedBy: callout.coveredByName ?? 'another team member' };
        }
        const member = cloudStaff.find((s) => s.id === staffId);
        const claimerName = member?.name ?? 'Team Member';
        const firstName = claimerName.split(' ')[0] || claimerName;

        const batch = writeBatch(db);
        batch.update(doc(db, 'shiftBoards', calloutId), {
          status: 'covered',
          coveredByStaffId: staffId,
          coveredByFirstName: firstName,
          coveredAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'shops', uid, 'callouts', calloutId), {
          status: 'covered',
          coveredAt: serverTimestamp(),
          coveredByStaffId: staffId,
          coveredByName: claimerName,
          updatedAt: serverTimestamp(),
        });

        const matchingLinks = cloudClaimLinks.filter((l) => l.data.calloutId === calloutId);
        for (const link of matchingLinks) {
          if (link.data.staffId === staffId) {
            batch.update(doc(db, 'claimLinks', link.id), {
              dispatchStatus: 'claimed',
              respondedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (link.data.dispatchStatus === 'sent' || link.data.dispatchStatus === 'viewed') {
            batch.update(doc(db, 'claimLinks', link.id), {
              dispatchStatus: 'closed_filled',
              respondedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (member) {
          batch.update(doc(db, 'shops', uid, 'staff', member.id), {
            reliableFills: member.reliableFills + 1,
            status: 'On Shift',
            updatedAt: serverTimestamp(),
          });
        }

        batch.commit().catch((err) =>
          handleFirestoreError(err, OperationType.WRITE, `shiftBoards/${calloutId}`)
        );

        fetch('/api/sms/notify-filled', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ calloutId, claimedByStaffId: staffId }),
        }).catch(() => {});

        return { success: true, claimedBy: claimerName };
      }

      // Local Sandbox Mode
      let result: { success: boolean; claimedBy?: string } = { success: false };
      const nowIso = new Date().toISOString();

      updateLocalState((prev) => {
        const target = prev.callouts.find((c) => c.id === calloutId);
        if (!target) return prev;
        if (target.status === 'covered') {
          result = { success: false, claimedBy: target.coveredByName ?? 'another team member' };
          return prev;
        }
        if (target.status === 'cancelled') return prev;

        const staffMember = prev.staff.find((s) => s.id === staffId);
        const dispatchMatch = target.dispatches.find((d) => d.staffId === staffId);
        const claimerName = staffMember?.name ?? dispatchMatch?.staffName ?? 'Staff Member';
        result = { success: true, claimedBy: claimerName };

        const updatedDispatches: CalloutDispatch[] = target.dispatches.map((d) => {
          if (d.staffId === staffId) {
            return { ...d, status: 'claimed', sentAt: d.sentAt ?? nowIso, respondedAt: nowIso };
          }
          if (d.status === 'sent' || d.status === 'viewed') {
            return { ...d, status: 'closed_filled', respondedAt: nowIso };
          }
          return d;
        });

        if (!dispatchMatch && staffMember) {
          updatedDispatches.unshift({
            staffId: staffMember.id,
            staffName: staffMember.name,
            phone: staffMember.phone,
            role: staffMember.role,
            hourlyRate: staffMember.hourlyRate,
            weeklyHours: staffMember.weeklyHours,
            wave: target.currentWave,
            status: 'claimed',
            sentAt: nowIso,
            respondedAt: nowIso,
          });
        }

        return {
          ...prev,
          staff: prev.staff.map((m) =>
            m.id === staffId ? { ...m, reliableFills: m.reliableFills + 1, status: 'On Shift' } : m
          ),
          callouts: prev.callouts.map((c) =>
            c.id === calloutId
              ? {
                  ...c,
                  status: 'covered',
                  coveredAt: nowIso,
                  coveredByStaffId: staffId,
                  coveredByName: claimerName,
                  dispatches: updatedDispatches,
                }
              : c
          ),
        };
      });

      fetch('/api/sms/notify-filled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ calloutId, claimedByStaffId: staffId }),
      }).catch(() => {});

      return result;
    },
    [isCloudMode, user, mergedCloudCallouts, cloudStaff, cloudClaimLinks, updateLocalState]
  );

  const advanceCascadeWave = useCallback(
    (calloutId: string) => {
      if (isCloudMode && user) {
        const uid = user.uid;
        const callout = mergedCloudCallouts.find((c) => c.id === calloutId);
        if (!callout || callout.status !== 'open') return;
        const nextWave = callout.currentWave + 1;
        const queuedLinks = cloudClaimLinks.filter(
          (l) =>
            l.data.calloutId === calloutId &&
            l.data.wave === nextWave &&
            l.data.dispatchStatus === 'queued'
        );
        if (queuedLinks.length === 0) return;

        const batch = writeBatch(db);
        batch.update(doc(db, 'shops', uid, 'callouts', calloutId), {
          currentWave: nextWave,
          updatedAt: serverTimestamp(),
        });

        const smsTargets: { staffId: string; firstName: string; phone: string; tokenId: string }[] =
          [];
        for (const link of queuedLinks) {
          batch.update(doc(db, 'claimLinks', link.id), {
            dispatchStatus: 'sent',
            sentAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          const staffMatch = cloudStaff.find((s) => s.id === link.data.staffId);
          if (staffMatch) {
            smsTargets.push({
              staffId: staffMatch.id,
              firstName: link.data.recipientFirstName,
              phone: staffMatch.phone,
              tokenId: link.id,
            });
          }
        }

        batch
          .commit()
          .then(() => {
            void triggerSmsBlast(
              calloutId,
              {
                businessName: callout.businessName,
                roleNeeded: callout.roleNeeded,
                shiftDate: callout.shiftDate,
                startTime: callout.startTime,
                endTime: callout.endTime,
                bonusPerHour: callout.bonusPerHour,
                bonusFlat: callout.bonusFlat,
              },
              smsTargets,
              cloudRules ?? DEFAULT_RULES
            );
          })
          .catch((err) =>
            handleFirestoreError(err, OperationType.WRITE, `shops/${uid}/callouts/${calloutId}`)
          );
        return;
      }

      const nowIso = new Date().toISOString();
      updateLocalState((prev) => ({
        ...prev,
        callouts: prev.callouts.map((c) => {
          if (c.id !== calloutId || c.status !== 'open') return c;
          const nextWave = c.currentWave + 1;
          if (!c.dispatches.some((d) => d.wave === nextWave && d.status === 'queued')) return c;
          return {
            ...c,
            currentWave: nextWave,
            dispatches: c.dispatches.map((d) =>
              d.wave === nextWave && d.status === 'queued'
                ? { ...d, status: 'sent', sentAt: nowIso }
                : d
            ),
          };
        }),
      }));
    },
    [
      isCloudMode,
      user,
      mergedCloudCallouts,
      cloudClaimLinks,
      cloudStaff,
      cloudRules,
      triggerSmsBlast,
      updateLocalState,
    ]
  );

  const cancelCallout = useCallback(
    (calloutId: string) => {
      if (isCloudMode && user) {
        const uid = user.uid;
        const batch = writeBatch(db);
        batch.update(doc(db, 'shiftBoards', calloutId), {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'shops', uid, 'callouts', calloutId), {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
        const links = cloudClaimLinks.filter(
          (l) =>
            l.data.calloutId === calloutId &&
            (l.data.dispatchStatus === 'sent' || l.data.dispatchStatus === 'viewed')
        );
        for (const link of links) {
          batch.update(doc(db, 'claimLinks', link.id), {
            dispatchStatus: 'closed_filled',
            respondedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.commit().catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `shops/${uid}/callouts/${calloutId}`)
        );
        return;
      }

      const nowIso = new Date().toISOString();
      updateLocalState((prev) => ({
        ...prev,
        callouts: prev.callouts.map((c) =>
          c.id === calloutId && c.status === 'open'
            ? {
                ...c,
                status: 'cancelled',
                dispatches: c.dispatches.map((d) =>
                  d.status === 'sent' || d.status === 'viewed'
                    ? { ...d, status: 'closed_filled', respondedAt: nowIso }
                    : d
                ),
              }
            : c
        ),
      }));
    },
    [isCloudMode, user, cloudClaimLinks, updateLocalState]
  );

  const addStaffMember = useCallback(
    (member: Omit<StaffMember, 'id' | 'reliableFills'>) => {
      const safeName = member.name.trim().slice(0, 80);
      const safePhone = member.phone.trim().slice(0, 32);
      if (!safeName || safePhone.length < 4) return;

      const safePto = clampPtoHours(
        typeof member.ptoHoursAvailable === 'number' ? member.ptoHoursAvailable : 24
      );
      const safeMember = {
        ...member,
        name: safeName,
        phone: safePhone,
        hourlyRate: Math.min(500, Math.max(0, Number(member.hourlyRate) || 0)),
        weeklyHours: Math.min(120, Math.max(0, Number(member.weeklyHours) || 0)),
        ptoHoursAvailable: safePto,
      };

      if (isCloudMode && user) {
        const uid = user.uid;
        const staffId = randomId('st');
        setDoc(doc(db, 'shops', uid, 'staff', staffId), {
          ownerUid: uid,
          name: safeMember.name,
          role: safeMember.role,
          phone: safeMember.phone,
          hourlyRate: safeMember.hourlyRate,
          weeklyHours: safeMember.weeklyHours,
          standbyPriority: safeMember.standbyPriority,
          status: safeMember.status,
          reliableFills: 0,
          ptoHoursAvailable: safeMember.ptoHoursAvailable,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.CREATE, `shops/${uid}/staff/${staffId}`)
        );
        return;
      }

      updateLocalState((prev) => ({
        ...prev,
        staff: [
          ...prev.staff,
          { ...safeMember, id: `st-${Date.now().toString(36)}`, reliableFills: 0 },
        ],
      }));
    },
    [isCloudMode, user, updateLocalState]
  );

  const updateStaffStatus = useCallback(
    (staffId: string, status: StaffStatus) => {
      if (isCloudMode && user) {
        updateDoc(doc(db, 'shops', user.uid, 'staff', staffId), {
          status,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `shops/${user.uid}/staff/${staffId}`)
        );
        return;
      }
      updateLocalState((prev) => ({
        ...prev,
        staff: prev.staff.map((m) => (m.id === staffId ? { ...m, status } : m)),
      }));
    },
    [isCloudMode, user, updateLocalState]
  );

  const updateStaffMember = useCallback(
    (staffId: string, patch: Partial<Omit<StaffMember, 'id'>>) => {
      const sanitizedPatch: Partial<Omit<StaffMember, 'id'>> = { ...patch };
      if (typeof sanitizedPatch.name === 'string') {
        const trimmed = sanitizedPatch.name.trim().slice(0, 80);
        if (!trimmed) return;
        sanitizedPatch.name = trimmed;
      }
      if (typeof sanitizedPatch.phone === 'string') {
        const trimmed = sanitizedPatch.phone.trim().slice(0, 32);
        if (trimmed.length < 4) return;
        sanitizedPatch.phone = trimmed;
      }
      if (typeof sanitizedPatch.hourlyRate === 'number') {
        sanitizedPatch.hourlyRate = Math.min(500, Math.max(0, sanitizedPatch.hourlyRate));
      }
      if (typeof sanitizedPatch.weeklyHours === 'number') {
        sanitizedPatch.weeklyHours = Math.min(120, Math.max(0, sanitizedPatch.weeklyHours));
      }
      if (typeof sanitizedPatch.ptoHoursAvailable === 'number') {
        sanitizedPatch.ptoHoursAvailable = clampPtoHours(sanitizedPatch.ptoHoursAvailable);
      }

      if (isCloudMode && user) {
        updateDoc(doc(db, 'shops', user.uid, 'staff', staffId), {
          ...sanitizedPatch,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `shops/${user.uid}/staff/${staffId}`)
        );
        return;
      }
      updateLocalState((prev) => ({
        ...prev,
        staff: prev.staff.map((m) => (m.id === staffId ? { ...m, ...sanitizedPatch } : m)),
      }));
    },
    [isCloudMode, user, updateLocalState]
  );

  const removeStaffMember = useCallback(
    (staffId: string) => {
      if (isCloudMode && user) {
        deleteDoc(doc(db, 'shops', user.uid, 'staff', staffId)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `shops/${user.uid}/staff/${staffId}`)
        );
        return;
      }
      updateLocalState((prev) => ({
        ...prev,
        staff: prev.staff.filter((m) => m.id !== staffId),
      }));
    },
    [isCloudMode, user, updateLocalState]
  );

  const createPtoRequest = useCallback(
    (input: CreatePtoRequestInput) => {
      const targetList = isCloudMode ? cloudStaff : localState.staff;
      const member = targetList.find((s) => s.id === input.staffId);
      if (!member) return;

      const safeStart = input.startDate;
      const safeEnd = input.endDate < input.startDate ? input.startDate : input.endDate;
      const safeHours = Math.min(240, Math.max(1, Number(Number(input.hoursRequested || 8).toFixed(1))));
      const safeNotes = input.notes.trim().slice(0, 300);
      const initialStatus: PtoRequestStatus = input.autoApprove ? 'approved' : 'pending';
      const todayYmd = getTodayYmd();
      const coversToday = safeStart <= todayYmd && todayYmd <= safeEnd;

      if (isCloudMode && user) {
        const uid = user.uid;
        const reqId = randomId('pto');
        const batch = writeBatch(db);
        batch.set(doc(db, 'shops', uid, 'ptoRequests', reqId), {
          ownerUid: uid,
          staffId: member.id,
          staffName: member.name.slice(0, 80),
          staffRole: member.role,
          leaveType: input.leaveType,
          startDate: safeStart,
          endDate: safeEnd,
          hoursRequested: safeHours,
          status: initialStatus,
          notes: safeNotes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (initialStatus === 'approved') {
          const staffPatch: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          if (input.leaveType !== 'unpaid') {
            staffPatch.ptoHoursAvailable = clampPtoHours(
              (member.ptoHoursAvailable ?? 0) - safeHours
            );
          }
          if (coversToday) {
            staffPatch.status = 'Unavailable';
          }
          if (Object.keys(staffPatch).length > 1) {
            batch.update(doc(db, 'shops', uid, 'staff', member.id), staffPatch);
          }
        }

        batch
          .commit()
          .catch((err) =>
            handleFirestoreError(err, OperationType.WRITE, `shops/${uid}/ptoRequests/${reqId}`)
          );
        return;
      }

      const nowIso = new Date().toISOString();
      const newReq: PtoRequest = {
        id: `pto-${Date.now().toString(36)}`,
        staffId: member.id,
        staffName: member.name,
        staffRole: member.role,
        leaveType: input.leaveType,
        startDate: safeStart,
        endDate: safeEnd,
        hoursRequested: safeHours,
        status: initialStatus,
        notes: safeNotes,
        createdAt: nowIso,
      };

      updateLocalState((prev) => ({
        ...prev,
        ptoRequests: [newReq, ...prev.ptoRequests],
        staff:
          initialStatus === 'approved'
            ? prev.staff.map((m) =>
                m.id === member.id
                  ? {
                      ...m,
                      ptoHoursAvailable:
                        input.leaveType !== 'unpaid'
                          ? clampPtoHours((m.ptoHoursAvailable ?? 0) - safeHours)
                          : m.ptoHoursAvailable,
                      status: coversToday ? 'Unavailable' : m.status,
                    }
                  : m
              )
            : prev.staff,
      }));
    },
    [isCloudMode, user, cloudStaff, localState.staff, updateLocalState]
  );

  const resolvePtoRequest = useCallback(
    (requestId: string, decision: 'approved' | 'denied') => {
      const todayYmd = getTodayYmd();

      if (isCloudMode && user) {
        const uid = user.uid;
        const reqItem = mergedCloudPtoRequests.find((r) => r.id === requestId);
        if (!reqItem || reqItem.status !== 'pending') return;

        const batch = writeBatch(db);
        batch.update(doc(db, 'shops', uid, 'ptoRequests', requestId), {
          status: decision,
          updatedAt: serverTimestamp(),
        });

        if (decision === 'approved') {
          const member = cloudStaff.find((s) => s.id === reqItem.staffId);
          if (member) {
            const staffPatch: Record<string, unknown> = {
              updatedAt: serverTimestamp(),
            };
            if (reqItem.leaveType !== 'unpaid') {
              staffPatch.ptoHoursAvailable = clampPtoHours(
                (member.ptoHoursAvailable ?? 0) - reqItem.hoursRequested
              );
            }
            if (reqItem.startDate <= todayYmd && todayYmd <= reqItem.endDate) {
              staffPatch.status = 'Unavailable';
            }
            if (Object.keys(staffPatch).length > 1) {
              batch.update(doc(db, 'shops', uid, 'staff', member.id), staffPatch);
            }
          }
        }

        batch
          .commit()
          .catch((err) =>
            handleFirestoreError(err, OperationType.UPDATE, `shops/${uid}/ptoRequests/${requestId}`)
          );
        return;
      }

      updateLocalState((prev) => {
        const reqItem = prev.ptoRequests.find((r) => r.id === requestId);
        if (!reqItem || reqItem.status !== 'pending') return prev;
        const coversToday = reqItem.startDate <= todayYmd && todayYmd <= reqItem.endDate;

        return {
          ...prev,
          ptoRequests: prev.ptoRequests.map((r) =>
            r.id === requestId ? { ...r, status: decision } : r
          ),
          staff:
            decision === 'approved'
              ? prev.staff.map((m) =>
                  m.id === reqItem.staffId
                    ? {
                        ...m,
                        ptoHoursAvailable:
                          reqItem.leaveType !== 'unpaid'
                            ? clampPtoHours((m.ptoHoursAvailable ?? 0) - reqItem.hoursRequested)
                            : m.ptoHoursAvailable,
                        status: coversToday ? 'Unavailable' : m.status,
                      }
                    : m
                )
              : prev.staff,
        };
      });
    },
    [isCloudMode, user, mergedCloudPtoRequests, cloudStaff, updateLocalState]
  );

  const deletePtoRequest = useCallback(
    (requestId: string) => {
      if (isCloudMode && user) {
        deleteDoc(doc(db, 'shops', user.uid, 'ptoRequests', requestId)).catch((err) =>
          handleFirestoreError(
            err,
            OperationType.DELETE,
            `shops/${user.uid}/ptoRequests/${requestId}`
          )
        );
        return;
      }
      updateLocalState((prev) => ({
        ...prev,
        ptoRequests: prev.ptoRequests.filter((r) => r.id !== requestId),
      }));
    },
    [isCloudMode, user, updateLocalState]
  );

  const updateRules = useCallback(
    (patch: Partial<BlastRules>) => {
      const sanitized: Partial<BlastRules> = { ...patch };
      if (typeof sanitized.businessName === 'string') {
        const trimmed = sanitized.businessName.trim().slice(0, 100);
        if (!trimmed) delete sanitized.businessName;
        else sanitized.businessName = trimmed;
      }
      if (typeof sanitized.autoCloseMessage === 'string') {
        const trimmed = sanitized.autoCloseMessage.trim().slice(0, 320);
        if (!trimmed) delete sanitized.autoCloseMessage;
        else sanitized.autoCloseMessage = trimmed;
      }
      if (typeof sanitized.cascadeWaveSize === 'number') {
        sanitized.cascadeWaveSize = Math.min(20, Math.max(1, Math.round(sanitized.cascadeWaveSize)));
      }
      if (typeof sanitized.cascadeIntervalMinutes === 'number') {
        sanitized.cascadeIntervalMinutes = Math.min(
          120,
          Math.max(1, Math.round(sanitized.cascadeIntervalMinutes))
        );
      }
      if (typeof sanitized.overtimeThresholdHours === 'number') {
        sanitized.overtimeThresholdHours = Math.min(
          80,
          Math.max(10, Math.round(sanitized.overtimeThresholdHours))
        );
      }
      if (typeof sanitized.defaultBonusPerHour === 'number') {
        sanitized.defaultBonusPerHour = Math.min(100, Math.max(0, sanitized.defaultBonusPerHour));
      }

      if (Object.keys(sanitized).length === 0) return;

      if (isCloudMode && user) {
        updateDoc(doc(db, 'shops', user.uid), {
          ...sanitized,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `shops/${user.uid}`)
        );
        return;
      }
      updateLocalState((prev) => ({
        ...prev,
        rules: { ...prev.rules, ...sanitized },
      }));
    },
    [isCloudMode, user, updateLocalState]
  );

  const seedSampleShopData = useCallback(async () => {
    if (!isCloudMode || !user) return;
    const uid = user.uid;
    const batch = writeBatch(db);

    for (const member of INITIAL_STAFF) {
      batch.set(doc(db, 'shops', uid, 'staff', member.id), {
        ownerUid: uid,
        name: member.name,
        role: member.role,
        phone: member.phone,
        hourlyRate: member.hourlyRate,
        weeklyHours: member.weeklyHours,
        standbyPriority: member.standbyPriority,
        status: member.status,
        reliableFills: member.reliableFills,
        ptoHoursAvailable: member.ptoHoursAvailable ?? 24,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const pto of INITIAL_PTO_REQUESTS) {
      batch.set(doc(db, 'shops', uid, 'ptoRequests', pto.id), {
        ownerUid: uid,
        staffId: pto.staffId,
        staffName: pto.staffName,
        staffRole: pto.staffRole,
        leaveType: pto.leaveType,
        startDate: pto.startDate,
        endDate: pto.endDate,
        hoursRequested: pto.hoursRequested,
        status: pto.status,
        notes: pto.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const firstSample = INITIAL_CALLOUTS[0];
    const calloutId = randomId('co');
    batch.set(doc(db, 'shiftBoards', calloutId), {
      ownerUid: uid,
      shopId: uid,
      status: 'open',
      coveredByStaffId: '',
      coveredByFirstName: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'shops', uid, 'callouts', calloutId), {
      ownerUid: uid,
      businessName: cloudRules?.businessName ?? DEFAULT_RULES.businessName,
      roleNeeded: firstSample.roleNeeded,
      calledOutBy: firstSample.calledOutBy,
      shiftDate: firstSample.shiftDate,
      startTime: firstSample.startTime,
      endTime: firstSample.endTime,
      baseHourlyRate: firstSample.baseHourlyRate,
      bonusPerHour: firstSample.bonusPerHour,
      bonusFlat: firstSample.bonusFlat,
      blastMode: 'first-to-claim',
      currentWave: 1,
      status: 'open',
      leaveType: 'paid_sick',
      notes: firstSample.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const d of firstSample.dispatches) {
      const tokenId = randomId('tk');
      batch.set(doc(db, 'claimLinks', tokenId), {
        ownerUid: uid,
        shopId: uid,
        calloutId,
        staffId: d.staffId,
        recipientFirstName: d.staffName.split(' ')[0] || d.staffName,
        recipientRole: d.role,
        weeklyHours: d.weeklyHours,
        wave: 1,
        businessName: cloudRules?.businessName ?? DEFAULT_RULES.businessName,
        roleNeeded: firstSample.roleNeeded,
        calledOutFirstName: firstSample.calledOutBy.split(' ')[0] || firstSample.calledOutBy,
        shiftDate: firstSample.shiftDate,
        startTime: firstSample.startTime,
        endTime: firstSample.endTime,
        baseHourlyRate: firstSample.baseHourlyRate,
        bonusPerHour: firstSample.bonusPerHour,
        bonusFlat: firstSample.bonusFlat,
        notes: firstSample.notes,
        dispatchStatus: 'sent',
        declineReason: '',
        sentAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${uid}/seed`);
    }
  }, [isCloudMode, user, cloudRules]);

  const resetDemoData = useCallback(() => {
    if (isCloudMode) {
      void seedSampleShopData();
      return;
    }
    const fresh: ShiftFillState = {
      staff: INITIAL_STAFF,
      callouts: INITIAL_CALLOUTS,
      rules: DEFAULT_RULES,
      ptoRequests: INITIAL_PTO_REQUESTS,
    };
    setLocalState(fresh);
    persistLocal(fresh);
  }, [isCloudMode, seedSampleShopData, persistLocal]);

  return {
    user,
    authLoading,
    isCloudMode,
    cloudReady,
    twilioConfigured,
    twilioSenderPreview,
    smsBanner,
    dismissSmsBanner: () => setSmsBanner(null),
    signInWithGoogle,
    signOutUser,
    seedSampleShopData,
    staff: activeStaff,
    callouts: activeCallouts,
    rules: activeRules,
    ptoRequests: activePtoRequests,
    createCallout,
    markDispatchViewed,
    declineDispatch,
    claimShift,
    advanceCascadeWave,
    cancelCallout,
    addStaffMember,
    updateStaffStatus,
    updateStaffMember,
    removeStaffMember,
    createPtoRequest,
    resolvePtoRequest,
    deletePtoRequest,
    updateRules,
    resetDemoData,
  };
}
