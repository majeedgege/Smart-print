# Al Majeed Smart Print — Deployment & Android APK Guide

## 1. Firebase Setup & Security Rules
1. Provision Firestore & Authentication (`firebase-applet-config.json`).
2. Enable **Google Sign-In** in Firebase Console -> Authentication -> Sign-in method.
3. Deploy the verified ruleset:
   ```bash
   npm run lint:rules
   npm run test:rules
   firebase deploy --only firestore:rules
   ```
4. Sign in as the designated Super Admin email (`majeedgege@gmail.com`) to complete the **First-Time Super Admin Setup Wizard**.

## 2. Full-Stack Production Build & Deployment
```bash
npm install
npm run build
NODE_ENV=production PORT=3000 npm start
```
Set environment variables securely in your hosting environment:
- `PORT=3000`
- `FILE_SIGNING_SECRET=<64-char-random-hex>`
- `APP_URL=https://your-domain.com`

## 3. Android APK Build Strategy (PWA + Capacitor / Trusted Web Activity)
The web platform ships as a compliant **Progressive Web App (PWA)** with `manifest.webmanifest`, `192x192` / `512x512` / `maskable` icons, offline status handling, and in-app install prompt.

### Option A: Capacitor Native Android APK (Recommended for Camera, File Chooser & Print/Share)
1. Install Capacitor in a companion wrapper or root:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/camera @capacitor/push-notifications
   npx cap init "Al Majeed Smart Print" "pk.almajeed.smartprint" --web-dir dist
   npx cap add android
   ```
2. Add permissions to `android/app/src/main/AndroidManifest.xml`:
   - `android.permission.CAMERA` (QR scanning & document photo capture)
   - `android.permission.READ_MEDIA_IMAGES` & `android.permission.READ_EXTERNAL_STORAGE` (Gallery & PDF picker)
   - `android.permission.POST_NOTIFICATIONS` (Order & print alerts)
3. Override `WebChromeClient.onShowFileChooser` in `MainActivity.java` if customizing gallery/document chooser, and point `server.url` to your production HTTPS URL (or bundle `dist/`).
4. Build release APK / AAB:
   ```bash
   npm run build
   npx cap sync android
   cd android && ./gradlew assembleRelease
   ```

### Option B: Bubblewrap TWA (Play Store Trusted Web Activity)
```bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest=https://your-domain.com/manifest.webmanifest
bubblewrap build
```
Generates a signed Android `.apk` and `.aab` directly from the PWA manifest.
