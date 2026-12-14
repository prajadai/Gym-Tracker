# NextRep mobile

The Flutter app loads the NextRep website in the device WebView. It uses the same backend, accounts and workout records. The web deployment controls which features appear. Use an HTTPS frontend that includes the changes you want to test and points to an API reachable from the phone.

From this directory, with Flutter and the Android or iOS toolchain installed:

```sh
flutter pub get
flutter run --dart-define=NEXTREP_WEB_URL=https://your-nextrep-frontend.example
```

For local development, use a trusted HTTPS development origin reachable by the device and configure the API's CORS origins for it. Allow camera access when prompted. Verify the rep overlay and selfie/back switch on a physical phone, and try both taking a meal photo and selecting an existing one.
