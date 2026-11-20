import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return 'AI model is temporarily busy. Please try again in a few seconds.';
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return 'AI rate limit reached. Please wait a moment and try again.';
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('403') || raw.includes('GEMINI_API_KEY')) {
    return 'Check GEMINI_API_KEY in Settings > Secrets.';
  }
  return raw.length > 160 ? `${raw.slice(0, 160)}...` : raw;
}

async function generateWithRetry(
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const ai = getGeminiClient();
  const delays = [600, 1200];
  let lastError: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!isTransient || attempt === delays.length) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
  throw lastError;
}

interface BlastRecipient {
  staffId: string;
  firstName: string;
  phone: string;
  claimUrl: string;
}

interface ActiveBlastRecord {
  calloutId: string;
  autoCloseMessage: string;
  recipients: BlastRecipient[];
}

const activeBlasts = new Map<string, ActiveBlastRecord>();

// ─── Aircall SMS engine (replaces Twilio) ─────────────────────────────
// Requires three env vars:
//   AIRCALL_API_ID / AIRCALL_API_TOKEN  — API credentials (Basic auth)
//   AIRCALL_NUMBER_ID                   — numeric ID of the Aircall number
//                                         configured for High Volume SMS
// See: https://developers.aircall.io/api-references#high-volume-messages
function isSmsConfigured(): boolean {
  const apiId = process.env.AIRCALL_API_ID?.trim() ?? '';
  const apiToken = process.env.AIRCALL_API_TOKEN?.trim() ?? '';
  const numberId = process.env.AIRCALL_NUMBER_ID?.trim() ?? '';
  return (
    apiId.length > 0 &&
    apiToken.length > 0 &&
    numberId.length > 0 &&
    !apiId.startsWith('MY_') &&
    !apiToken.startsWith('MY_') &&
    numberId !== '0'
  );
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (raw.trim().startsWith('+')) return raw.trim();
  return `+${digits}`;
}

async function sendAircallSms(to: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const apiId = process.env.AIRCALL_API_ID!.trim();
  const apiToken = process.env.AIRCALL_API_TOKEN!.trim();
  const numberId = process.env.AIRCALL_NUMBER_ID!.trim();

  const endpoint = `https://api.aircall.io/v1/numbers/${encodeURIComponent(numberId)}/messages/send`;
  const authHeader = Buffer.from(`${apiId}:${apiToken}`).toString('base64');

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: normalizePhone(to),
        body: body.slice(0, 1600), // Aircall max message length
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, error: `Aircall HTTP ${res.status}: ${errText.slice(0, 180)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/sms/status', (_req, res) => {
    res.json({
      configured: isSmsConfigured(),
      senderPreview: isSmsConfigured()
        ? `Aircall number •••${process.env.AIRCALL_NUMBER_ID?.slice(-3)}`
        : null,
    });
  });

  app.post('/api/sms/blast', async (req, res) => {
    const {
      calloutId,
      businessName,
      roleNeeded,
      dateLabel,
      startTime,
      endTime,
      durationHours,
      bonusText,
      autoCloseMessage,
      recipients,
    } = req.body as {
      calloutId?: string;
      businessName?: string;
      roleNeeded?: string;
      dateLabel?: string;
      startTime?: string;
      endTime?: string;
      durationHours?: number;
      bonusText?: string;
      autoCloseMessage?: string;
      recipients?: BlastRecipient[];
    };

    if (!calloutId || !Array.isArray(recipients) || recipients.length === 0) {
      res.status(400).json({ error: 'calloutId and recipients are required.' });
      return;
    }

    const existing = activeBlasts.get(calloutId);
    const mergedRecipients = existing
      ? [
          ...existing.recipients,
          ...recipients.filter((r) => !existing.recipients.some((e) => e.staffId === r.staffId)),
        ]
      : recipients;

    activeBlasts.set(calloutId, {
      calloutId,
      autoCloseMessage:
        autoCloseMessage ||
        `Covered! ${businessName ?? 'Our'} ${roleNeeded ?? ''} shift (${startTime ?? ''}–${endTime ?? ''}) has been filled. Thanks for checking.`,
      recipients: mergedRecipients,
    });

    if (!isSmsConfigured()) {
      res.json({
        configured: false,
        sentCount: 0,
        failedCount: 0,
        message: 'Aircall keys not configured yet; magic links saved for copy-paste or preview.',
      });
      return;
    }

    const results = await Promise.all(
      recipients.map(async (recipient) => {
        const body = `Hi ${recipient.firstName} — ${businessName} needs a ${roleNeeded} ${dateLabel} ${startTime}–${endTime} (${durationHours}h)${bonusText ? ` ${bonusText}` : ''}. Tap to claim or pass: ${recipient.claimUrl}`;
        const outcome = await sendAircallSms(recipient.phone, body);
        return { staffId: recipient.staffId, ...outcome };
      })
    );

    const sentCount = results.filter((r) => r.ok).length;
    const failedCount = results.length - sentCount;

    res.json({
      configured: true,
      sentCount,
      failedCount,
      results,
    });
  });

  app.post('/api/sms/notify-filled', async (req, res) => {
    const { calloutId, claimedByStaffId } = req.body as {
      calloutId?: string;
      claimedByStaffId?: string;
    };

    if (!calloutId) {
      res.status(400).json({ error: 'calloutId is required.' });
      return;
    }

    const record = activeBlasts.get(calloutId);
    if (!record) {
      res.json({ configured: isSmsConfigured(), closedCount: 0 });
      return;
    }

    activeBlasts.delete(calloutId);

    if (!isSmsConfigured()) {
      res.json({ configured: false, closedCount: 0 });
      return;
    }

    const remaining = record.recipients.filter((r) => r.staffId !== claimedByStaffId);
    const results = await Promise.all(
      remaining.map((r) => sendAircallSms(r.phone, record.autoCloseMessage))
    );

    res.json({
      configured: true,
      closedCount: results.filter((r) => r.ok).length,
    });
  });
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ error: 'Backup zip not found.' });
      return;
    }
    res.download(zipPath, 'shiftfill-backup.zip');
  });

  app.get('/api/static-site.zip', (_req, res) => {
    const zipPath = path.resolve(__dirname, 'shiftfill-static-site.zip');
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ error: 'Static site zip not built yet.' });
      return;
    }
    res.download(zipPath, 'shiftfill-static-site.zip');
  });

  app.post('/api/early-access', (req, res) => {
    const { shopName, email, teamSize, biggestPain } = req.body as {
      shopName?: string;
      email?: string;
      teamSize?: string;
      biggestPain?: string;
    };

    if (!shopName?.trim() || !email?.trim()) {
      res.status(400).json({ error: 'shopName and email are required.' });
      return;
    }

    const leadsPath = path.resolve(__dirname, 'early-access-leads.json');
    let existing: unknown[] = [];
    try {
      if (fs.existsSync(leadsPath)) {
        existing = JSON.parse(fs.readFileSync(leadsPath, 'utf8')) as unknown[];
        if (!Array.isArray(existing)) existing = [];
      }
    } catch {
      existing = [];
    }

    existing.push({
      shopName: shopName.trim().slice(0, 120),
      email: email.trim().slice(0, 160),
      teamSize: (teamSize || '5-15 staff').slice(0, 60),
      biggestPain: (biggestPain || '').trim().slice(0, 300),
      createdAt: new Date().toISOString(),
    });

    try {
      fs.writeFileSync(leadsPath, JSON.stringify(existing, null, 2));
    } catch {
      // Non-fatal in read-only runtimes
    }

    res.json({ ok: true });
  });

  app.post('/api/ai/parse-callout', async (req, res) => {
    const { rawMessage, todayDate, staffRoster } = req.body as {
      rawMessage?: string;
      todayDate?: string;
      staffRoster?: { name: string; role: string }[];
    };

    if (!rawMessage || !rawMessage.trim()) {
      res.status(400).json({ error: 'Please paste an employee callout message first.' });
      return;
    }

    try {
      const rosterSummary = Array.isArray(staffRoster)
        ? staffRoster.map((s) => `${s.name} (${s.role})`).join(', ')
        : 'No roster provided';

      const response = await generateWithRetry({
        model: GEMINI_MODEL,
        contents: [
          `Today's date is ${todayDate || new Date().toISOString().slice(0, 10)}.`,
          `Shop staff roster: ${rosterSummary}.`,
          `Employee callout message: "${rawMessage.trim()}"`,
        ].join('\n'),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'You extract structured shift callout details for a small business manager.',
            'Match calledOutBy to the closest exact name from the provided roster if possible.',
            'roleNeeded MUST be one of: Barista, Shift Lead, Baker, Counter, Prep Cook.',
            'shiftDate MUST be YYYY-MM-DD (resolve "today" or "tomorrow" relative to today\'s date).',
            'startTime and endTime MUST be 24-hour HH:MM strings (e.g., "06:00", "14:00"). If end time is omitted, assume an 8-hour shift.',
            'notes should be a brief, professional shift handoff note for the covering worker (omit private medical details like vomiting/illness).',
            'recommendedBonusType MUST be one of: none, hourly2, hourly3, flat20. Recommend hourly2 or hourly3 for early morning (<07:00), closing, or urgent same-day callouts.',
            'bonusReason should be 1 concise sentence explaining the bonus suggestion.',
          ].join(' '),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              calledOutBy: { type: Type.STRING },
              roleNeeded: { type: Type.STRING },
              shiftDate: { type: Type.STRING },
              startTime: { type: Type.STRING },
              endTime: { type: Type.STRING },
              notes: { type: Type.STRING },
              recommendedBonusType: { type: Type.STRING },
              bonusReason: { type: Type.STRING },
            },
            required: [
              'calledOutBy',
              'roleNeeded',
              'shiftDate',
              'startTime',
              'endTime',
              'notes',
              'recommendedBonusType',
              'bonusReason',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      res.status(503).json({ error: formatGeminiError(err) });
    }
  });

  app.post('/api/ai/recommend-staff', async (req, res) => {
    const {
      roleNeeded,
      shiftDate,
      startTime,
      endTime,
      shiftHours,
      overtimeThresholdHours,
      candidates,
    } = req.body as {
      roleNeeded?: string;
      shiftDate?: string;
      startTime?: string;
      endTime?: string;
      shiftHours?: number;
      overtimeThresholdHours?: number;
      candidates?: {
        id: string;
        name: string;
        role: string;
        status: string;
        weeklyHours: number;
        standbyPriority: number;
        reliableFills: number;
      }[];
    };

    if (!Array.isArray(candidates) || candidates.length === 0) {
      res.status(400).json({ error: 'No staff candidates available to evaluate.' });
      return;
    }

    try {
      const response = await generateWithRetry({
        model: GEMINI_MODEL,
        contents: JSON.stringify({
          shift: {
            roleNeeded,
            shiftDate,
            startTime,
            endTime,
            shiftHours,
            overtimeThresholdHours,
          },
          candidates,
        }),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'You are a practical shift-coverage advisor for a small business.',
            'Pick up to 3 best candidates from the candidates list to text first.',
            'Prioritize: (1) status is "On Call" or "Off Duty" (never pick "Unavailable" or "On Shift" unless no one else exists),',
            '(2) exact role match or Shift Lead cross-coverage,',
            '(3) avoiding overtime (weeklyHours + shiftHours <= overtimeThresholdHours),',
            '(4) higher reliableFills and lower standbyPriority number.',
            'Return exact candidate id values from the input and a crisp <=14-word practical reason for each.',
          ].join(' '),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              picks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    staffId: { type: Type.STRING },
                    name: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: ['staffId', 'name', 'reason'],
                },
              },
            },
            required: ['summary', 'picks'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      res.status(503).json({ error: formatGeminiError(err) });
    }
  });

  app.post('/api/ai/draft-sms', async (req, res) => {
    const {
      tone,
      businessName,
      roleNeeded,
      dateLabel,
      startTime,
      endTime,
      durationHours,
      bonusText,
      firstName,
      claimUrl,
    } = req.body as {
      tone?: 'friendly' | 'urgent' | 'bonus';
      businessName?: string;
      roleNeeded?: string;
      dateLabel?: string;
      startTime?: string;
      endTime?: string;
      durationHours?: number;
      bonusText?: string;
      firstName?: string;
      claimUrl?: string;
    };

    if (!claimUrl) {
      res.status(400).json({ error: 'claimUrl is required.' });
      return;
    }

    try {
      const response = await generateWithRetry({
        model: GEMINI_MODEL,
        contents: JSON.stringify({
          tone: tone ?? 'friendly',
          businessName,
          roleNeeded,
          dateLabel,
          startTime,
          endTime,
          durationHours,
          bonusText: bonusText || 'none',
          firstName,
          claimUrl,
        }),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'Write one natural, human SMS message from a small shop manager to an off-duty employee asking if they can cover an open shift.',
            'Keep the text BEFORE the link concise (under 140 characters), warm, and free of corporate jargon or emojis.',
            'You MUST include the exact claimUrl verbatim at the end of the message.',
          ].join(' '),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              message: { type: Type.STRING },
            },
            required: ['message'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      res.status(503).json({ error: formatGeminiError(err) });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShiftFill server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
