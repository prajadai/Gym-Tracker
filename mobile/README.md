# NextRep mobile

The Flutter app uses Android System WebView for the same screens as the website.
The test APK bundles a snapshot of the local frontend, including the MediaPipe
model. It uses the deployed NextRep HTTPS origin for WebView assets and connects
to the live Render API. Sign in with a live account. Changes affect real records.
Local database users are unavailable. Server changes require separate deployment.

## Build the Android test APK

Install Flutter, the Android SDK, a compatible JDK and Node.js. From mobile/ run

```sh
(cd ../frontend && npm ci)
flutter pub get
./build-android.sh
```

Install build/app/outputs/flutter-apk/app-debug.apk on a test device.
Rebuild after frontend edits. Keep Android System WebView updated.
Test login, workouts, progress, meal logging and role-specific actions with a
test account. Check both camera directions for rep counting and try taking
a meal photo and choosing an existing image. Camera permission is optional.

## Run against a hosted website

Plain `flutter run` loads the deployed site. To use a development site, run
`flutter run --dart-define=NEXTREP_WEB_URL=https://your-nextrep-frontend.example`.
Use a trusted HTTPS site reachable from the device with its origin allowed by
the API's CORS configuration.
