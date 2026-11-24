import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Menu,
  MessageSquare,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import heroCafeImg from '../assets/images/hero_cafe_shift_1795133121650.jpg';
import bakeryTeamImg from '../assets/images/bakery_morning_team_1795133121590.jpg';
import retailTeamImg from '../assets/images/retail_counter_team_1795133120840.jpg';

const WHOP_CHECKOUT_URL = 'https://whop.com/checkout/plan_uayfFjgaeWKru';
const WHOP_FREE_CHECKOUT_URL = 'https://whop.com/checkout/plan_zO83elLFwY2yF';

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
    gtag?: (...args: unknown[]) => void;
  }
}

function trackLandingEvent(eventName: string, params: Record<string, string> = {}) {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: eventName, ...params });
  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, params);
  }
}

interface LandingPageProps {
  isSignedIn: boolean;
  onLaunchConsole: (openReportModal?: boolean) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  isSignedIn,
  onLaunchConsole,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);
  const [bakeryImgError, setBakeryImgError] = useState(false);
  const [retailImgError, setRetailImgError] = useState(false);

  // Early access / pilot form state
  const [shopName, setShopName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [teamSize, setTeamSize] = useState('5-15 staff');
  const [biggestPain, setBiggestPain] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedShop, setSubmittedShop] = useState<string | null>(null);

  const primaryCtaLabel = isSignedIn ? 'Open Workspace' : 'Open Live Demo';

  const handleEarlyAccessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedShop = shopName.trim();
    const trimmedEmail = ownerEmail.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);

    if (trimmedShop.length < 2) {
      setFormError('Please enter your business or shop name.');
      return;
    }
    if (!emailValid) {
      setFormError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);

      // Lead capture — mirror submission into the leads database (same store as the Early Access page)
      fetch('https://api.getjuno.com/api/v1/db/exposures/AV3LR5MMPUUUimhZn69m33GTROKY7RmHQxtRH2BjfrLhNfa5pY7XfH6yJcjEu6lWBw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedShop,
          shop_name: trimmedShop,
          contact_name: trimmedShop,
          email: trimmedEmail,
          shop_type: 'Cafe',
          staff_count: teamSize,
          pain_point: biggestPain.trim(),
          status_2: 'New',
        }),
      }).catch(() => {});
    try {
      await fetch('/api/early-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName: trimmedShop,
          email: trimmedEmail,
          teamSize,
          biggestPain: biggestPain.trim(),
        }),
      }).catch(() => {});

      try {
        localStorage.setItem(
          'shiftfill_pilot_request',
          JSON.stringify({
            shopName: trimmedShop,
            email: trimmedEmail,
            teamSize,
            submittedAt: new Date().toISOString(),
          })
        );
      } catch {
        // Ignore storage errors
      }

      setSubmittedShop(trimmedShop);
      setShopName('');
      setOwnerEmail('');
      setBiggestPain('');
      trackLandingEvent('generate_lead', { team_size: teamSize });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConsoleLaunch = (placement: string) => {
    trackLandingEvent('open_demo_console', { placement });
    onLaunchConsole(false);
  };

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1200px] mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#5E1420] whitespace-nowrap shrink-0"
          >
            ShiftFill
          </a>

          {/* Zone 2: 4 single-line text nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#how-it-works"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#capabilities"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#pricing"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <a
              href="#early-access"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Early Access
            </a>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleConsoleLaunch('header')}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#7A1F2B] hover:bg-[#5E1420] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {primaryCtaLabel}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="md:hidden p-2 text-slate-700 hover:text-slate-900 rounded-lg"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <nav className="flex flex-col space-y-2 text-sm font-medium text-slate-700">
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-slate-900"
              >
                How It Works
              </a>
              <a
                href="#capabilities"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-slate-900"
              >
                Capabilities
              </a>
              <a
                href="#pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-slate-900"
              >
                Pricing
              </a>
              <a
                href="#early-access"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 hover:text-slate-900"
              >
                Early Access
              </a>
            </nav>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                handleConsoleLaunch('mobile_nav');
              }}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#7A1F2B] hover:bg-[#5E1420] rounded-lg transition-colors"
            >
              {primaryCtaLabel}
            </button>
          </div>
        )}
      </header>

      <main>
        {/* Hero Split */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-12 pb-12 lg:pt-20 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Left Copy */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span>Built for Cafés, Bakeries &amp; Local Shops</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F2D7DC] text-[#5E1420] font-semibold">Founding spots — 20 shops, then standard pricing</span>
                <span aria-hidden="true">·</span>
                <span>Zero Staff App Downloads</span>
              </div>

              <h1
                className="font-display font-bold tracking-tight text-slate-900 leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
              >
                Fill a 6 AM callout in minutes, not 14 phone calls.
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                When someone texts in sick before opening, ShiftFill blasts eligible off-duty
                staff with a 1-tap claim link and automatically texts everyone else the second the
                shift is covered.
              </p>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <button
                  type="button"
                  onClick={() => handleConsoleLaunch('hero')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#7A1F2B] hover:bg-[#5E1420] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{primaryCtaLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                <a
                  href="#how-it-works"
                  className="text-sm font-medium text-slate-700 hover:text-slate-900 underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  See the 3-step workflow
                </a>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span>Free interactive demo</span>
                <span aria-hidden="true">·</span>
                <span>Google sign-in for cloud sync</span>
                <span aria-hidden="true">·</span>
                <span>Works in any phone browser</span>
              </div>
            </div>

            {/* Right Dominant Visual Carrier */}
            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[320px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                {!heroImgError ? (
                  <img
                    src={heroCafeImg}
                    alt="Barista preparing morning espresso behind an oak coffee shop counter"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-900 flex flex-col items-center justify-center p-8 text-center text-slate-200">
                    <Clock className="w-10 h-10 text-[#D98A94] mb-3" />
                    <p className="font-display text-lg font-semibold">Morning Opening Coverage</p>
                    <p className="text-sm text-slate-400 mt-1">
                      06:00–14:00 Barista shift filled before first espresso pour
                    </p>
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-white">
                    <div>
                      <p className="text-xs text-slate-300 font-mono tabular-nums">
                        06:00–14:00 Barista Opening
                      </p>
                      <p className="text-sm font-semibold mt-0.5">
                        Claimed in 4 min via 1-tap SMS link · Remaining 3 staff auto-notified
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-column metric strip below hero split */}
          <div className="mt-10 bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">1-Tap</p>
              <p className="text-xs text-slate-600 mt-1">
                Staff claim directly from SMS—no app install or password reset
              </p>
            </div>
            <div className="p-5">
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">Auto-Close</p>
              <p className="text-xs text-slate-600 mt-1">
                First tap locks the shift and stops awkward reply-all group texts
              </p>
            </div>
            <div className="p-5">
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">OT Guard</p>
              <p className="text-xs text-slate-600 mt-1">
                Flags staff near your weekly overtime cap before sending a blast
              </p>
            </div>
            <div className="p-5">
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">30 sec</p>
              <p className="text-xs text-slate-600 mt-1">
                Paste an employee&apos;s sick text and launch a ranked standby blast
              </p>
            </div>
          </div>
        </section>

        {/* Mechanism / How It Works */}
        <section id="how-it-works" className="border-t border-slate-200 bg-white py-16 lg:py-24">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-12">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold text-[#7A1F2B]">How It Works</p>
              <h2
                className="font-display font-bold tracking-tight text-slate-900"
                style={{ fontSize: 'clamp(1.6rem, 2.8vw, 2.25rem)', textWrap: 'balance' }}
              >
                Built for the chaotic 5:30 AM text, not corporate HR spreadsheets.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Replace group-chat silence and frantic phone trees with one predictable loop that
                takes less than half a minute to fire off.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="border border-slate-200 rounded-xl p-6 bg-slate-50/60 space-y-3">
                <p className="text-sm font-mono font-semibold text-[#7A1F2B] tabular-nums">01.</p>
                <h3 className="text-lg font-semibold text-slate-900">
                  Paste the callout or pick the slot
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Paste your barista or cook&apos;s sick text straight into the callout box. ShiftFill
                  fills in the role, shift window, and a recommended short-notice bonus if needed.
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl p-6 bg-slate-50/60 space-y-3">
                <p className="text-sm font-mono font-semibold text-[#7A1F2B] tabular-nums">02.</p>
                <h3 className="text-lg font-semibold text-slate-900">
                  Blast all or cascade in waves
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Send to every eligible off-duty employee at once, or cascade in ranked waves so
                  your most reliable lower-hour standby staff get first crack without overtime.
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl p-6 bg-slate-50/60 space-y-3">
                <p className="text-sm font-mono font-semibold text-[#7A1F2B] tabular-nums">03.</p>
                <h3 className="text-lg font-semibold text-slate-900">
                  First tap locks the shift
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  An employee taps Claim on their phone browser. Everyone else&apos;s link flips to
                  &ldquo;Already Covered&rdquo; and receives an automatic closing text—no double-booking.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Asymmetric Bento Grid */}
        <section id="capabilities" className="border-t border-slate-200 bg-slate-50 py-16 lg:py-24">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-semibold text-[#7A1F2B]">Capabilities</p>
                <h2
                  className="font-display font-bold tracking-tight text-slate-900"
                  style={{ fontSize: 'clamp(1.6rem, 2.8vw, 2.25rem)', textWrap: 'balance' }}
                >
                  Everything a shift manager needs when one person calls out.
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onLaunchConsole(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <span>Try Callout Form Live</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Row 1 Left: 7 cols */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-2">
                <div className="p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-2.5">
                    <Smartphone className="w-5 h-5 text-[#7A1F2B]" />
                    <h3 className="text-lg font-semibold text-slate-900">
                      Zero-login mobile claim links
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Hourly staff ignore apps that force passwords. Each SMS carries a personal
                      magic link showing role, exact shift pay, bonus, and a single Claim button.
                    </p>
                  </div>
                  <p className="text-xs font-mono text-slate-500">
                    Atomic lock prevents two workers from claiming the same slot
                  </p>
                </div>
                <div className="min-h-[240px] bg-slate-100">
                  {!bakeryImgError ? (
                    <img
                      src={bakeryTeamImg}
                      alt="Artisan bakery manager checking shift coverage on a mobile phone behind the pastry counter"
                      referrerPolicy="no-referrer"
                      onError={() => setBakeryImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-slate-500 text-xs">
                      Morning bakery coverage
                    </div>
                  )}
                </div>
              </div>

              {/* Row 1 Right: 5 cols */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-2.5">
                  <ShieldCheck className="w-5 h-5 text-[#7A1F2B]" />
                  <h3 className="text-lg font-semibold text-slate-900">
                    Overtime &amp; PTO guardrails built in
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Track staff PTO balances, approve time-off requests, and launch shift coverage
                    blasts in one click. Staff nearing overtime or on approved PTO are automatically
                    excluded before texts go out.
                  </p>
                </div>

                <div className="border-t border-slate-200 pt-4 space-y-2 text-xs font-mono tabular-nums">
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Lucas Chen · Barista</span>
                    <span>16h + 8h = 24h (OK)</span>
                  </div>
                  <div className="flex items-center justify-between text-amber-700 font-medium">
                    <span>Devon Brooks · Barista</span>
                    <span>36h + 8h = 44h (OT Risk)</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Samira Haddad · Prep Cook</span>
                    <span>On Approved PTO (Skipped)</span>
                  </div>
                </div>
              </div>

              {/* Row 2 Left: 5 cols */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-2.5">
                  <MessageSquare className="w-5 h-5 text-[#7A1F2B]" />
                  <h3 className="text-lg font-semibold text-slate-900">
                    Paste sick texts &amp; tone-tune SMS
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Convert frantic early-morning texts into clean callout cards, get top-3 standby
                    picks with zero-overtime reasoning, and switch SMS tone between friendly,
                    urgent, or bonus-highlighted.
                  </p>
                </div>
                <p className="text-xs font-mono text-slate-500">
                  Strip private medical reasons automatically from staff notes
                </p>
              </div>

              {/* Row 2 Right: 7 cols */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-2">
                <div className="p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-2.5">
                    <CheckCircle2 className="w-5 h-5 text-[#7A1F2B]" />
                    <h3 className="text-lg font-semibold text-slate-900">
                      Simple standby roster, not bloated payroll
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Keep using whatever schedule or POS you already run. ShiftFill lives strictly
                      for urgent callouts—with standby priority tiers, reliability fill counts, and
                      full coverage history.
                    </p>
                  </div>
                  <p className="text-xs text-slate-500">
                    Cafés · Bakeries · Counter Service · Boutiques · Franchises
                  </p>
                </div>
                <div className="min-h-[240px] bg-slate-100">
                  {!retailImgError ? (
                    <img
                      src={retailTeamImg}
                      alt="Two local cafe staff members serving a customer across a warm timber checkout counter"
                      referrerPolicy="no-referrer"
                      onError={() => setRetailImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-slate-500 text-xs">
                      Fully staffed shop counter
                    </div>
                  )}
                </div>
              </div>

        {/* Phone SMS mockup — from Early Access page */}
        <section className="bg-slate-50 py-14 lg:py-20">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
            <div className="space-y-4">
              <p className="text-xs font-semibold text-[#7A1F2B] uppercase tracking-wider font-mono">Live SMS thread</p>
              <h2 className="font-display font-bold tracking-tight text-slate-900" style={{ fontSize: 'clamp(1.6rem, 2.8vw, 2.25rem)', textWrap: 'balance' }}>
                The whole callout, handled in one thread.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed max-w-md">
                No group chat chaos, no reply-all confusion. Staff get a clean text with one button. The moment someone claims, everyone else is told 'all set' — automatically.
              </p>
            </div>
            <div className="mx-auto w-full max-w-[340px] rounded-[2.5rem] border-[10px] border-slate-900 bg-white shadow-xl overflow-hidden">
              <div className="bg-slate-900 text-white text-xs font-semibold px-5 py-3 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> ShiftFill — Coverage live
              </div>
              <div className="p-5 space-y-3 text-sm">
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-slate-100 px-4 py-2.5 text-slate-800">
                  ☕ Bakehouse: Barista shift today 6:30a–2:30p is open. Tap to claim:
                </div>
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-slate-100 px-4 py-2.5 text-slate-500">
                  ⏳ Sent to 6 eligible staff. Overtime &amp; PTO skipped automatically.
                </div>
                <div className="max-w-[85%] ml-auto rounded-2xl rounded-br-sm bg-[#7A1F2B] text-white px-4 py-2.5">
                  Accepted — see you at 6:30!
                </div>
                <div className="rounded-xl bg-[#F2D7DC] text-[#5E1420] px-4 py-3 font-semibold text-center">
                  ✅ Shift covered — 4 min 12 sec
                  <span className="block text-xs font-normal mt-0.5">Everyone else got an auto "all set" text</span>
                </div>
              </div>
            </div>
          </div>
        </section>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-t border-slate-200 bg-white py-16 lg:py-24">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-12">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-[#7A1F2B]">Simple Shop Pricing</p>
              <h2
                className="font-display font-bold tracking-tight text-slate-900"
                style={{ fontSize: 'clamp(1.6rem, 2.8vw, 2.25rem)', textWrap: 'balance' }}
              >
                Try the full console free. Pay flat per location only when you run live SMS.
              </h2>
              <p className="text-base text-slate-600">
                No per-seat tax on part-time teenagers or weekend baristas.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl">
              {/* Plan 1 */}
              <div className="border border-slate-200 rounded-xl p-7 bg-slate-50/50 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900">Starter Sandbox</h3>
                    <p className="text-sm text-slate-600 mt-1">
                      Test the exact manager workflow and phone claim links right in your browser.
                    </p>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                      $0
                    </span>
                    <span className="text-sm text-slate-500">forever</span>
                  </div>
                  <ul className="space-y-2.5 text-sm text-slate-700 pt-2">
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#7A1F2B] shrink-0 mt-0.5" />
                      <span>Full callout console &amp; simulated phone preview</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#7A1F2B] shrink-0 mt-0.5" />
                      <span>Copy-paste SMS links to send from your own phone</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#7A1F2B] shrink-0 mt-0.5" />
                      <span>Google sign-in for cloud roster &amp; real-time sync</span>
                    </li>
                  </ul>
                </div>

                <a
                  href={WHOP_FREE_CHECKOUT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackLandingEvent('begin_checkout', { placement: 'pricing_free' })}
                  className="w-full inline-flex items-center justify-center py-2.5 px-4 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Launch Free Console
                </a>
              </div>

              {/* Plan 2 */}
              <div className="border border-[#7A1F2B] rounded-xl p-7 bg-white flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900">
                      Shop Cloud + Auto-SMS
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">
                      Automated outbound SMS blasts and instant auto-close texts for one storefront.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                        $49
                      </span>
                      <span className="text-sm text-slate-500">/ location / month</span>
                    </div>
                    <p className="text-xs font-medium text-[#7A1F2B]">
                      Founding Shop Offer · $29/mo locked in for the first 10 shops
                    </p>
                  </div>
                  <ul className="space-y-2.5 text-sm text-slate-700 pt-2">
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#7A1F2B] shrink-0 mt-0.5" />
                      <span>Unlimited standby staff &amp; callouts for one store</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#7A1F2B] shrink-0 mt-0.5" />
                      <span>Automated Twilio SMS blasts &amp; auto-close notifications</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#7A1F2B] shrink-0 mt-0.5" />
                      <span>15-minute founder setup call with your real team roster</span>
                    </li>
                  </ul>
                </div>

                <div className="space-y-2.5">
                  <a
                    href={WHOP_CHECKOUT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackLandingEvent('begin_checkout', { placement: 'pricing_card' })}
                    className="w-full inline-flex items-center justify-center py-2.5 px-4 text-sm font-semibold text-white bg-[#7A1F2B] hover:bg-[#5E1420] rounded-lg transition-colors whitespace-nowrap"
                  >
                    Claim Founding Spot ($29/mo)
                  </a>
                  <a
                    href="#early-access"
                    className="block text-center text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4"
                  >
                    Or request a free setup call first
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Early Access / Lead Capture */}
        <section id="early-access" className="border-t border-slate-200 bg-slate-50 py-16 lg:py-24">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-semibold text-[#7A1F2B]">Early Access Pilot</p>
              <h2
                className="font-display font-bold tracking-tight text-slate-900"
                style={{ fontSize: 'clamp(1.6rem, 2.8vw, 2.25rem)', textWrap: 'balance' }}
              >
                Want your roster set up for free this week?
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Drop your shop details below. We&apos;ll help import your standby staff list and
                wire up automated SMS texting so your next early-morning callout takes one tap.
              </p>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
              {submittedShop ? (
                <div className="space-y-4 py-4">
                  <div className="flex items-center gap-2.5 text-emerald-800 font-semibold">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>Request saved for {submittedShop}</span>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    You don&apos;t have to wait—you can open the live ShiftFill workspace right now,
                    load a sample shop or add your own team, and test 1-tap claim links immediately.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <a
                      href={WHOP_CHECKOUT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        trackLandingEvent('begin_checkout', { placement: 'lead_confirmation' })
                      }
                      className="px-4 py-2.5 text-sm font-semibold text-white bg-[#7A1F2B] hover:bg-[#5E1420] rounded-lg transition-colors whitespace-nowrap"
                    >
                      Claim $29/mo Founding Plan
                    </a>
                    <button
                      type="button"
                      onClick={() => handleConsoleLaunch('lead_confirmation')}
                      className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Open Live Console Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmittedShop(null)}
                      className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Submit Another Shop
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleEarlyAccessSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="lead-shop"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Shop or Business Name
                      </label>
                      <input
                        id="lead-shop"
                        type="text"
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        placeholder="e.g., Alder Street Coffee"
                        required
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#7A1F2B]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="lead-email"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Owner or Manager Email
                      </label>
                      <input
                        id="lead-email"
                        type="email"
                        value={ownerEmail}
                        onChange={(e) => setOwnerEmail(e.target.value)}
                        placeholder="you@yourshop.com"
                        required
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#7A1F2B]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="lead-size"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Hourly Team Size
                      </label>
                      <select
                        id="lead-size"
                        value={teamSize}
                        onChange={(e) => setTeamSize(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#7A1F2B]"
                      >
                        <option value="Under 5 staff">Under 5 staff</option>
                        <option value="5-15 staff">5–15 staff</option>
                        <option value="16-35 staff">16–35 staff</option>
                        <option value="Multi-location (35+)">Multi-location (35+)</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="lead-pain"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Biggest Callout Headache (optional)
                      </label>
                      <input
                        id="lead-pain"
                        type="text"
                        value={biggestPain}
                        onChange={(e) => setBiggestPain(e.target.value)}
                        placeholder="e.g., 6 AM openers calling out"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#7A1F2B]"
                      />
                    </div>
                  </div>

                  {formError && <p className="text-xs font-medium text-red-700">{formError}</p>}

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-4">
                    <p className="text-xs text-slate-500">
                      Zero spam. Or test the live sandbox without signing up.
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-[#7A1F2B] hover:bg-[#5E1420] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {submitting ? 'Saving...' : 'Request Pilot Setup'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-bold text-slate-900">ShiftFill</span>
            <span aria-hidden="true">·</span>
            <span>Instant callout coverage for independent teams</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#how-it-works" className="hover:text-slate-900">
              How It Works
            </a>
            <a href="#capabilities" className="hover:text-slate-900">
              Capabilities
            </a>
            <a href="#pricing" className="hover:text-slate-900">
              Pricing
            </a>
            <button
              type="button"
              onClick={() => onLaunchConsole(false)}
              className="font-medium text-[#7A1F2B] hover:hover:text-[#5E1420]"
            >
              {primaryCtaLabel}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
