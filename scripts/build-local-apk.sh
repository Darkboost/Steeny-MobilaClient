#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [ -z "${ANDROID_HOME:-}" ] && [ -z "${ANDROID_SDK_ROOT:-}" ]; then
  echo "Android SDK is not configured: set ANDROID_HOME or ANDROID_SDK_ROOT."
  exit 1
fi

if ! command -v java >/dev/null 2>&1; then
  echo "Java is not installed."
  exit 1
fi

if ! npx eas-cli@latest whoami >/dev/null 2>&1; then
  echo "Not logged in to Expo. Run: npx eas-cli@latest login"
  exit 1
fi

if [ ! -d node_modules ]; then
  npm install
fi

export EAS_LOCAL_BUILD_ARTIFACTS_DIR="${EAS_LOCAL_BUILD_ARTIFACTS_DIR:-$PWD/build-local}"
mkdir -p "$EAS_LOCAL_BUILD_ARTIFACTS_DIR"

npx eas-cli@latest build --platform android --profile preview --local
