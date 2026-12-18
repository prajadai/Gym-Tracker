#!/bin/sh
set -eu
cd "$(dirname "$0")"
(
  cd ../frontend
  VITE_API_URL=https://gym-tracker-wvu6.onrender.com/api/v1 npm run build -- \
    --base /bundled/nextrep/ --outDir ../mobile/android/app/src/main/assets/nextrep --emptyOutDir
)
flutter build apk --debug --dart-define=NEXTREP_BUNDLED=true
