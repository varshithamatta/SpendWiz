# Finance App (React Native + Firebase)

Personal finance mobile app built with Expo (JavaScript) and Firebase.

## Features

- Google sign in (Firebase Auth)
- Add, edit, delete, and view transactions
- Income/expense categories
- Dashboard with total income, total expense, and current balance
- Monthly summary reports with category breakdown
- AI chat assistant in Analysis screen (Gemini, Ollama, or your own secure endpoint)

## Tech Stack

- React Native + Expo
- Firebase Authentication
- Cloud Firestore
- React Navigation

## Setup

1. Install dependencies:

```bash
npm install
```

2. Copy env template and fill values:

```bash
cp .env.example .env
```

3. Add Firebase config values in `.env`.
4. Configure AI in `.env` using one of these options:
- Gemini Developer API:
  - `EXPO_PUBLIC_GEMINI_API_KEY=your-key`
  - `EXPO_PUBLIC_GEMINI_MODEL=gemini-2.5-flash-lite`
- Recommended for local use with Ollama:
  - `EXPO_PUBLIC_OLLAMA_BASE_URL=http://127.0.0.1:11434`
  - `EXPO_PUBLIC_OLLAMA_MODEL=llama3:latest`
- Optional custom backend:
  - `EXPO_PUBLIC_AI_CHAT_ENDPOINT=https://your-backend.example.com/chat`

5. If you use Ollama, install it locally, run `ollama serve`, and pull a model such as:

```bash
ollama pull llama3
```

6. In Firebase Console:
- Enable `Authentication > Sign-in method > Google`.
- Create Firestore database.
- Deploy rules from `firestore.rules`.

7. Start app:

```bash
npm run start
```

## Android Downloadable Build

This project is configured to build downloadable Android artifacts with Expo Application Services (EAS).

1. Install dependencies:

```bash
npm install
```

2. Sign in to Expo:

```bash
npx expo login
```

3. Create a downloadable APK for direct install on Android phones:

```bash
npm run build:android:apk
```

4. Create an Android App Bundle (`.aab`) for Play Store upload:

```bash
npm run build:android
```

Notes:
- The first EAS build will prompt to link or create an Expo project for this app.
- APK output is best for sharing a directly installable file.
- AAB output is best for publishing to Google Play.
- For installed Android builds, set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `.env`, make sure the Android app package is `com.fapp.financeapp`, and register the build signing SHA fingerprints in Firebase or Google Cloud.
- For production, avoid shipping public AI API keys in `EXPO_PUBLIC_*` variables; use your own backend instead.

## Firestore Data Model

Collection: `transactions`

- `userId` (string)
- `type` (`income` | `expense`)
- `amount` (number)
- `category` (string)
- `date` (ISO string)
- `note` (string)
- `createdAt` (timestamp)
- `updatedAt` (timestamp)

## Project Structure

```text
src/
  components/
  config/
  constants/
  context/
  navigation/
  screens/
  services/
  utils/
```

## Notes

- For Expo Go testing, set `EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID`.
- For Android builds, this app uses `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` to request a Google ID token for Firebase Auth.
- For installed Android APKs built from this repo with the default debug keystore, register these fingerprints on the `com.fapp.financeapp` Android app in Firebase:
  - SHA1: `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`
  - SHA256: `FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`
- For iOS builds, set the iOS client ID.
- Gemini mode:
  - The app sends requests directly to the Gemini Developer API and prefers Gemini whenever `EXPO_PUBLIC_GEMINI_API_KEY` is set.
  - Google currently lists a free tier for `gemini-2.5-flash` and `gemini-2.5-flash-lite`; this app defaults to `gemini-2.5-flash-lite`.
  - Because this is an Expo client app, any `EXPO_PUBLIC_*` API key is exposed to the app bundle. For production, use your own backend instead of a public client key.
- Ollama mode:
  - The app sends chat requests to `<EXPO_PUBLIC_OLLAMA_BASE_URL>/api/chat`.
  - Finance context is injected into the system prompt for personalized answers.
  - For Android emulator, `http://10.0.2.2:11434` usually works better than `127.0.0.1`.
  - For a physical device, use your computer's LAN IP, for example `http://192.168.1.10:11434`.
- Custom endpoint mode:
  - Request body: `{ "messages": [{ "role": "user|assistant", "content": "..." }], "financeContext": { ... } }`
  - Auth header: `Authorization: Bearer <firebase-id-token>` (if logged in)
  - Response body: `{ "reply": "..." }` (or `{ "message": "..." }` / `{ "content": "..." }`)
