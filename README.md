# ShiftFill

Instant shift callout and standby coverage tool for small businesses. Report an open shift in seconds, text eligible off-duty staff with 1-tap claim links, and automatically lock the shift and notify everyone else the moment someone claims it.

## Tech Stack
- **Frontend:** React 19, Vite, Tailwind CSS v4, TypeScript
- **Backend:** Express (`server.ts`) with Twilio REST SMS integration
- **Database & Auth:** Firebase Firestore + Google Sign-In (`firebase-applet-config.json`, `firestore.rules`)

## Running Locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and (optionally) fill in your Twilio credentials:
   ```bash
   cp .env.example .env
   ```
   - `TWILIO_ACCOUNT_SID`
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_PHONE_NUMBER`
3. Start the full-stack dev server on port 3000:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```

## Security Notes
- Before sharing publicly with paying shops, review `firestore.rules` and `security_spec.md` and verify your Firebase authorized domains in the Firebase Console.
