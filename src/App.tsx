import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  ClipboardList,
  History,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Radio,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { BlastRulesView } from './components/BlastRulesView';
import { CalloutQueueView } from './components/CalloutQueueView';
import { CloudClaimScreen } from './components/CloudClaimScreen';
import { CoverageLogView } from './components/CoverageLogView';
import { LandingPage } from './components/LandingPage';
import { MobileClaimView } from './components/MobileClaimView';
import { PtoTimeOffView } from './components/PtoTimeOffView';
import { CalloutPrefill, ReportCalloutModal } from './components/ReportCalloutModal';
import { StaffRosterView } from './components/StaffRosterView';
import { CreateCalloutInput, useShiftStore } from './store/useShiftStore';
import { PtoRequest } from './types/shiftfill';

type NavTab = 'queue' | 'roster' | 'pto' | 'rules' | 'log';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof Radio }[] = [
  { id: 'queue', label: 'Callout Queue', icon: Radio },
  { id: 'roster', label: 'Staff Roster', icon: Users },
  { id: 'pto', label: 'PTO & Time Off', icon: CalendarClock },
  { id: 'rules', label: 'Blast Rules', icon: SlidersHorizontal },
  { id: 'log', label: 'Coverage Log', icon: History },
];

export default function App() {
  const {
    user,
    authLoading,
    isCloudMode,
    twilioConfigured,
    twilioSenderPreview,
    smsBanner,
    dismissSmsBanner,
    signInWithGoogle,
    signOutUser,
    seedSampleShopData,
    staff,
    callouts,
    rules,
    ptoRequests,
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
  } = useShiftStore();

  const [activeTab, setActiveTab] = useState<NavTab>('queue');
  const [selectedCalloutId, setSelectedCalloutId] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [calloutPrefill, setCalloutPrefill] = useState<CalloutPrefill | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const initialRoute = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (token) return { kind: 'token' as const, token };
    const claimId = params.get('claim');
    const staffId = params.get('staff');
    if (claimId && staffId) return { kind: 'local' as const, claimId, staffId };
    return null;
  }, []);

  const [standaloneRoute, setStandaloneRoute] = useState(initialRoute);
  const [showLanding, setShowLanding] = useState(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    return !params.has('app') && !params.has('console');
  });

  const handleLaunchConsole = (openReportModal = false) => {
    setShowLanding(false);
    setActiveTab('queue');
    if (openReportModal) {
      setReportModalOpen(true);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0 });
    }
  };

  const handleReturnToLanding = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('app');
      url.searchParams.delete('console');
      window.history.replaceState({}, '', url.toString());
      window.scrollTo({ top: 0 });
    }
    setShowLanding(true);
  };

  const handleReturnToConsole = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.search = '';
      window.history.replaceState({}, '', url.toString());
    }
    setStandaloneRoute(null);
  };

  if (standaloneRoute?.kind === 'token') {
    return (
      <CloudClaimScreen
        tokenId={standaloneRoute.token}
        onBackToConsole={handleReturnToConsole}
      />
    );
  }

  if (standaloneRoute?.kind === 'local') {
    const targetCallout = callouts.find((c) => c.id === standaloneRoute.claimId);
    const targetStaff = staff.find((s) => s.id === standaloneRoute.staffId);
    return (
      <MobileClaimView
        callout={targetCallout}
        staffMember={targetStaff}
        staffId={standaloneRoute.staffId}
        isStandalone
        onViewed={markDispatchViewed}
        onClaim={claimShift}
        onDecline={declineDispatch}
        onBackToConsole={handleReturnToConsole}
      />
    );
  }

  if (showLanding) {
    return (
      <LandingPage
        isSignedIn={Boolean(user && user.emailVerified)}
        onLaunchConsole={handleLaunchConsole}
      />
    );
  }

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled.');
    }
  };

  const handleCreateCallout = async (input: CreateCalloutInput) => {
    const created = await createCallout(input);
    if (created?.id) {
      setSelectedCalloutId(created.id);
    }
    setActiveTab('queue');
  };

  const handleCoverShiftForPto = (req: PtoRequest) => {
    setCalloutPrefill({
      calledOutBy: req.staffName,
      roleNeeded: req.staffRole,
      shiftDate: req.startDate,
      leaveType: req.status === 'approved' ? 'unplanned' : req.leaveType,
      notes: req.notes ? `Covering scheduled time off: ${req.notes}` : 'Covering scheduled time off.',
    });
    setReportModalOpen(true);
  };

  const openCalloutsCount = callouts.filter((c) => c.status === 'open').length;
  const pendingPtoCount = ptoRequests.filter((r) => r.status === 'pending').length;
  const activeNavLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Callout Queue';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5">
          <ClipboardList className="w-5 h-5 text-blue-700 shrink-0" />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ShiftFill
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'queue' && openCalloutsCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-amber-700 font-semibold">
                    {openCalloutsCount}
                  </span>
                )}
                {item.id === 'pto' && pendingPtoCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-blue-700 font-semibold">
                    {pendingPtoCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3 text-xs">
          <div>
            <p className="font-medium text-slate-800 truncate">{rules.businessName}</p>
            <p className="text-slate-500 mt-0.5 truncate">
              {staff.length} staff · {isCloudMode ? 'Cloud Sync' : 'Local Demo'}
            </p>
          </div>

          {!authLoading &&
            (isCloudMode && user ? (
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                <span className="text-slate-600 truncate" title={user.email ?? ''}>
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md shrink-0"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            ))}
          <button
            type="button"
            onClick={handleReturnToLanding}
            className="w-full inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900 pt-1 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Product Overview</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                ShiftFill
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                      isActive
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'queue' && openCalloutsCount > 0 && (
                      <span className="text-xs font-mono tabular-nums text-amber-700 font-semibold">
                        {openCalloutsCount}
                      </span>
                    )}
                    {item.id === 'pto' && pendingPtoCount > 0 && (
                      <span className="text-xs font-mono tabular-nums text-blue-700 font-semibold">
                        {pendingPtoCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              {isCloudMode && user ? (
                <button
                  type="button"
                  onClick={signOutUser}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out ({user.email})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in with Google</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  handleReturnToLanding();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Product Overview</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 md:pl-60 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 Primary CTA on right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 truncate hidden sm:inline">{rules.businessName}</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Report Callout</span>
          </button>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto space-y-5">
          {!authLoading && !isCloudMode && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-xs sm:text-sm text-slate-600">
                <span className="font-semibold text-slate-900">Local Demo Mode:</span> Sign in with
                Google to save your shop in the cloud and generate cross-phone SMS claim links.
              </p>
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}

          {authError && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-red-800">
              <span>{authError}</span>
              <button type="button" onClick={() => setAuthError(null)} className="text-red-700">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {smsBanner && (
            <div
              className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-3 text-xs sm:text-sm ${
                smsBanner.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : smsBanner.tone === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <span>{smsBanner.text}</span>
              <button
                type="button"
                onClick={dismissSmsBanner}
                aria-label="Dismiss notification"
                className="p-1 opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeTab === 'queue' && (
            <CalloutQueueView
              callouts={callouts}
              staff={staff}
              rules={rules}
              selectedCalloutId={selectedCalloutId}
              onSelectCallout={setSelectedCalloutId}
              onOpenReportModal={() => setReportModalOpen(true)}
              onSeedSample={isCloudMode ? seedSampleShopData : undefined}
              onViewed={markDispatchViewed}
              onClaim={claimShift}
              onDecline={declineDispatch}
              onAdvanceWave={advanceCascadeWave}
              onCancelCallout={cancelCallout}
            />
          )}

          {activeTab === 'roster' && (
            <StaffRosterView
              staff={staff}
              onAddStaff={addStaffMember}
              onUpdateStatus={updateStaffStatus}
              onUpdatePriority={(staffId, priority) =>
                updateStaffMember(staffId, { standbyPriority: priority })
              }
              onUpdatePtoHours={(staffId, ptoHoursAvailable) =>
                updateStaffMember(staffId, { ptoHoursAvailable })
              }
              onRemoveStaff={removeStaffMember}
            />
          )}

          {activeTab === 'pto' && (
            <PtoTimeOffView
              staff={staff}
              ptoRequests={ptoRequests}
              onCreateRequest={createPtoRequest}
              onResolveRequest={resolvePtoRequest}
              onDeleteRequest={deletePtoRequest}
              onCoverShiftForPto={handleCoverShiftForPto}
            />
          )}

          {activeTab === 'rules' && (
            <BlastRulesView
              rules={rules}
              twilioConfigured={twilioConfigured}
              twilioSenderPreview={twilioSenderPreview}
              isCloudMode={isCloudMode}
              onUpdateRules={updateRules}
              onResetDemo={resetDemoData}
            />
          )}

          {activeTab === 'log' && <CoverageLogView callouts={callouts} />}
        </main>
      </div>

      {/* Report Callout Modal */}
      <ReportCalloutModal
        isOpen={reportModalOpen}
        onClose={() => {
          setReportModalOpen(false);
          setCalloutPrefill(null);
        }}
        staff={staff}
        rules={rules}
        ptoRequests={ptoRequests}
        prefill={calloutPrefill}
        onSubmit={handleCreateCallout}
      />
    </div>
  );
}
