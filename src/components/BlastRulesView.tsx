import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { BlastMode, BlastRules } from '../types/shiftfill';

interface BlastRulesViewProps {
  rules: BlastRules;
  twilioConfigured: boolean;
  twilioSenderPreview: string | null;
  isCloudMode: boolean;
  onUpdateRules: (patch: Partial<BlastRules>) => void;
  onResetDemo: () => void;
}

export const BlastRulesView: React.FC<BlastRulesViewProps> = ({
  rules,
  twilioConfigured,
  twilioSenderPreview,
  isCloudMode,
  onUpdateRules,
  onResetDemo,
}) => {
  const [savedNotice, setSavedNotice] = useState(false);
  const [businessNameDraft, setBusinessNameDraft] = useState(rules.businessName);
  const [autoCloseDraft, setAutoCloseDraft] = useState(rules.autoCloseMessage);

  useEffect(() => {
    setBusinessNameDraft(rules.businessName);
  }, [rules.businessName]);

  useEffect(() => {
    setAutoCloseDraft(rules.autoCloseMessage);
  }, [rules.autoCloseMessage]);

  const handlePatch = (patch: Partial<BlastRules>) => {
    onUpdateRules(patch);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {/* Header */}
        <div className="px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Dispatch & Guardrail Rules</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Changes save automatically and apply to new shift callouts.
            </p>
          </div>
          {savedNotice && (
            <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
              Saved
            </span>
          )}
        </div>

        {/* Store Name */}
        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
          <div>
            <label htmlFor="business-name" className="text-sm font-medium text-slate-900 block">
              Business Name
            </label>
            <p className="text-xs text-slate-500 mt-0.5">Shown at the top of staff SMS links.</p>
          </div>
          <div className="sm:col-span-2">
            <input
              id="business-name"
              type="text"
              maxLength={100}
              value={businessNameDraft}
              onChange={(e) => {
                const next = e.target.value;
                setBusinessNameDraft(next);
                if (next.trim().length >= 1) {
                  handlePatch({ businessName: next });
                }
              }}
              onBlur={() => {
                if (!businessNameDraft.trim()) {
                  setBusinessNameDraft(rules.businessName);
                }
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {/* Default Blast Mode */}
        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
          <div>
            <span className="text-sm font-medium text-slate-900 block">Default Blast Mode</span>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose whether to text everyone at once or go tier-by-tier.
            </p>
          </div>
          <div className="sm:col-span-2 space-y-3">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { id: 'first-to-claim', label: 'First-to-Claim Blast' },
                { id: 'ranked-cascade', label: 'Ranked Cascade' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePatch({ defaultBlastMode: opt.id as BlastMode })}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    rules.defaultBlastMode === opt.id
                      ? 'bg-white text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {rules.defaultBlastMode === 'ranked-cascade' && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    People per wave
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={rules.cascadeWaveSize}
                    onChange={(e) =>
                      handlePatch({ cascadeWaveSize: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Wave wait (minutes)
                  </label>
                  <input
                    type="number"
                    min="2"
                    max="60"
                    value={rules.cascadeIntervalMinutes}
                    onChange={(e) =>
                      handlePatch({
                        cascadeIntervalMinutes: Math.max(2, Number(e.target.value) || 5),
                      })
                    }
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Overtime & PTO Guardrails */}
        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
          <div>
            <span className="text-sm font-medium text-slate-900 block">
              Overtime &amp; PTO Guardrails
            </span>
            <p className="text-xs text-slate-500 mt-0.5">
              Prevent surprise overtime or texting employees on approved time off.
            </p>
          </div>
          <div className="sm:col-span-2 space-y-3">
            <div className="flex items-center gap-3">
              <label className="text-xs text-slate-600">Weekly overtime threshold (hours):</label>
              <input
                type="number"
                min="20"
                max="60"
                value={rules.overtimeThresholdHours}
                onChange={(e) =>
                  handlePatch({ overtimeThresholdHours: Number(e.target.value) || 40 })
                }
                className="w-24 px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
              />
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.blockOvertimeStaff}
                onChange={(e) => handlePatch({ blockOvertimeStaff: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-700"
              />
              <span className="text-sm text-slate-700">
                Uncheck staff who would exceed overtime threshold by default
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.blockPtoStaff ?? true}
                onChange={(e) => handlePatch({ blockPtoStaff: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-700"
              />
              <span className="text-sm text-slate-700">
                Skip staff on approved PTO when auto-selecting recipients
              </span>
            </label>
          </div>
        </div>

        {/* Default Incentive */}
        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
          <div>
            <label htmlFor="default-bonus" className="text-sm font-medium text-slate-900 block">
              Default Short-Notice Bonus
            </label>
            <p className="text-xs text-slate-500 mt-0.5">
              Optional extra $/hr pre-selected for morning callouts.
            </p>
          </div>
          <div className="sm:col-span-2">
            <select
              id="default-bonus"
              value={rules.defaultBonusPerHour}
              onChange={(e) => handlePatch({ defaultBonusPerHour: Number(e.target.value) })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value={0}>No default bonus</option>
              <option value={2}>+$2.00 / hr</option>
              <option value={3}>+$3.00 / hr</option>
            </select>
          </div>
        </div>

        {/* Auto-Close Message */}
        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
          <div>
            <label htmlFor="auto-close-msg" className="text-sm font-medium text-slate-900 block">
              Auto-Close Text
            </label>
            <p className="text-xs text-slate-500 mt-0.5">
              Sent to remaining staff the instant someone claims the shift.
            </p>
          </div>
          <div className="sm:col-span-2">
            <textarea
              id="auto-close-msg"
              rows={2}
              maxLength={320}
              value={autoCloseDraft}
              onChange={(e) => {
                const next = e.target.value;
                setAutoCloseDraft(next);
                if (next.trim().length >= 1) {
                  handlePatch({ autoCloseMessage: next });
                }
              }}
              onBlur={() => {
                if (!autoCloseDraft.trim()) {
                  setAutoCloseDraft(rules.autoCloseMessage);
                }
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <p className="text-xs text-slate-400 mt-1 font-mono">
              Variables: {'{role}'}, {'{start}'}, {'{end}'}, {'{business}'}
            </p>
          </div>
        </div>

        {/* SMS Transport Info */}
        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
          <div>
            <span className="text-sm font-medium text-slate-900 block">SMS Delivery</span>
            <p className="text-xs text-slate-500 mt-0.5">
              Configured server-side via environment variables.
            </p>
          </div>
          <div className="sm:col-span-2 text-sm">
            {twilioConfigured ? (
              <div className="space-y-1">
                <p className="font-medium text-emerald-700">
                  Twilio Active ({twilioSenderPreview})
                </p>
                <p className="text-xs text-slate-500">
                  Outbound callout blasts and auto-close texts send automatically to staff phones.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="font-medium text-slate-800">Copy-Paste &amp; Preview Mode</p>
                <p className="text-xs text-slate-500">
                  Manual copy-paste SMS links work free right now. Ready for automatic texting &amp;
                  auto-close messages to staff phones?
                </p>
                <div>
                  <a
                    href="https://buy.stripe.com/4gM9AUfzy6gVcl99Jncwg01"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Activate Auto-SMS ($29/mo Founding Plan)
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Demo Data Reset */}
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-900">
            {isCloudMode ? 'Load Sample Roster & Callout' : 'Reset Sample Workspace'}
          </p>
          <p className="text-xs text-slate-500">
            {isCloudMode
              ? 'Populate your cloud workspace with Alder Street Coffee sample staff and an open callout.'
              : "Restore Alder Street Coffee's initial roster, open 6 AM callout, and logs."}
          </p>
        </div>
        <button
          type="button"
          onClick={onResetDemo}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{isCloudMode ? 'Load Sample Data' : 'Reset Demo Data'}</span>
        </button>
      </div>
    </div>
  );
};
