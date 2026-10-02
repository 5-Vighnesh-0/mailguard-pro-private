# MailGuard mobile (iOS + Android)

React Native app built with Expo. It uses the same Flask API as the website
(`/api/scan`, `/api/history/<domain>`), so scoring fixes ship to both at once.

```
src/app/_layout.tsx      root stack: tabs, account sheet, privacy/terms; restores the session
src/app/(tabs)/          Scan · History · Compare · Message · Learn, each with its own stack
  (analyze,history,compare,message,learn)/   report + lesson screens shared by every tab
src/app/account.tsx      sign in / create account / reset password / verify email / delete
src/lib/account.ts       session (Keychain), email + Apple/Google/GitHub sign-in
src/lib/gate.ts          5 free domains signed out; Compare, Message and alerts need an account
src/lib/legal.ts         Privacy Policy and Terms text (keep in step with what the code does)
src/components/          ReportHero, ShieldImpact, DomainLogo, BeamCard, CodeInput, ui.tsx, ...
```

Shared with the website, so both stay in sync: the Learn content
(`frontend/src/data/protocols.ts`), the Message Check sample
(`frontend/src/data/samples.ts`) and the API types (`frontend/src/lib/types.ts`).
`metro.config.js` lets Metro bundle `frontend/src/data`.

## Run it

1. Start the backend from the repo root. On a real phone it must listen on the network:
   `HOST=0.0.0.0 PORT=5002 venv/bin/python app.py`
2. `cp .env.example .env` and set `EXPO_PUBLIC_API_URL` to `http://<your computer's Wi-Fi IP>:5002`.
3. `npm install`, then `npx expo start`, and scan the QR code with the **Expo Go** app.

Sign-in settings (redirects, Apple audience, provider keys) live in the backend's `.env`;
see the "Mobile app sign-in" block in `.env.example`. In development, emailed codes are
printed in the backend's console instead of being sent.

## Release builds (EAS)

Sign in with Apple works in Expo Go for testing; store builds need an Apple Developer account.

1. `npx eas-cli login`, then `npx eas-cli init` (links the project to your Expo account).
2. Set the server address for each environment on expo.dev (or
   `npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://api.example.com --environment production`).
   Release builds refuse to run without it; `.env` is not uploaded.
3. Set `EXPO_PUBLIC_CONTACT_EMAIL` the same way (shown in the Privacy Policy and Terms).
4. Build: `npx eas-cli build --profile development --platform ios` (dev build),
   `--profile preview` (installable test build) or `--profile production` (store).
5. Submit: `npx eas-cli submit --platform ios` (App Store Connect / TestFlight).

## Checks

```
npx tsc --noEmit
npx expo-doctor
```

Store builds and releases: see `docs/database-and-mobile.md` in the repo root.
