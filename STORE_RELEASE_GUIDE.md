# Arrow Cascade — Store Release Guide (Android First → Apple App Store)

**App ID / Bundle Identifier:** `com.arrowcascade.game`  
**Stack:** Vite + TypeScript + Vanilla CSS + SVG Vector Engine + Capacitor 8 (`android/` & `ios/`)

---

## Quick Dev Commands
```bash
npm run dev            # Local web preview
npm run build          # Type-check & build production dist/
npx cap sync           # Copy dist/ into android/ and ios/ native projects
python3 scripts/generate_assets.py   # Regenerate icons & splash screens
```

---

## Phase 1: Google Play Store (Android)

### 1. Test Debug APK (Already built!)
Built output path:
```
android/app/build/outputs/apk/debug/app-debug.apk
```
Install directly onto any Android phone via USB (`adb install -r android/app/build/outputs/apk/debug/app-debug.apk`) or sideload it.

### 2. Generate Your Upload Keystore (one-time, keep safe!)
```bash
keytool -genkeypair -v -storetype PKCS12 \
  -keystore arrow-cascade-upload.keystore \
  -alias arrow-cascade \
  -keyalg RSA -keysize 2048 -validity 10000
```
*Never commit `.keystore` files or passwords to Git.*

### 3. Build Signed Release AAB for Google Play
In Android Studio (`open android/`) → **Build → Generate Signed Bundle / APK → Android App Bundle (AAB)**, OR from CLI:
```bash
cd android
./gradlew bundleRelease \
  -Pandroid.injected.signing.store.file=/path/to/arrow-cascade-upload.keystore \
  -Pandroid.injected.signing.store.password=YOUR_STORE_PASS \
  -Pandroid.injected.signing.key.alias=arrow-cascade \
  -Pandroid.injected.signing.key.password=YOUR_KEY_PASS
```
Output: `android/app/build/outputs/bundle/release/app-release.aab`

### 4. Google Play Console Submission Checklist
- Create a Play Console developer account (\$25 one-time fee).
- Upload `store-assets/play-store-icon-512.png` (512×512 app icon).
- Upload phone screenshots (portrait 1080×1920) & a 1024×500 feature graphic.
- Start with **Internal Testing** / **Closed Testing** (Google requires 12 opted-in testers for 14 days on new personal accounts before Production access).
- Set Data Safety & Content Rating (Everyone / PEGI 3 — offline logic puzzle, zero user data collected by default).
- When ready to monetize: install `@capacitor-community/admob` and wire `showRewardedAd()` inside `src/native.ts` (already isolated as a clean seam!).

---

## Phase 2: Apple App Store (iOS)

> **Why no `.ipa` was built in this Linux VM:** Apple requires macOS + Xcode code signing to compile and sign iOS binaries. The full Xcode project in `ios/` is already generated, synced, and equipped with your 1024×1024 AppIcon!

### Option A — On a Mac (Xcode)
```bash
npm run build
npx cap sync ios
npx cap open ios
```
1. In Xcode, select **App → Signing & Capabilities**, choose your Apple Developer Team (\$99/year).
2. Confirm Bundle Identifier: `com.arrowcascade.game` and portrait-only orientation.
3. Select **Any iOS Device (arm64)** → **Product → Archive** → **Distribute App → App Store Connect**.

### Option B — From Windows/Linux (Cloud CI)
Connect this repository to **Codemagic** or **GitHub Actions (`macos-latest`)**:
1. Run `npm ci && npm run build && npx cap sync ios`.
2. Build & sign the `.ipa` with your App Store Connect API key + provisioning profile.
3. Automatically upload to **TestFlight** and submit for App Store Review.

---

## Ready-Made Future Enhancements (v1.1+)
- **Rewarded Ads & Remove-Ads IAP:** Plug AdMob into `showRewardedAd()` in `src/native.ts` and RevenueCat / Play Billing for a one-time Remove Ads purchase.
- **Global Leaderboards & Cloud Saves:** Connect Firebase Auth + Firestore to sync streaks across Android & iOS.
- **Short-Form Viral Share Cards:** Export an animated PNG/video replay of the player's fastest cascade clear for Reels/Shorts/WhatsApp.
