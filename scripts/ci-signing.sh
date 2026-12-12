#!/bin/bash
# Used only by the release workflow on GitHub. Puts the Developer ID certificate in a keychain that
# exists for this one build, and writes the notary key to a file. The build machine is thrown away
# afterwards. Nothing is printed that could show a secret.
set -euo pipefail

: "${SIGNING_CERT_P12:?The SIGNING_CERT_P12 secret is missing}"
: "${SIGNING_CERT_PASSWORD:?The SIGNING_CERT_PASSWORD secret is missing}"
: "${NOTARY_API_KEY_P8:?The NOTARY_API_KEY_P8 secret is missing}"
: "${RUNNER_TEMP:?This script runs on GitHub only}"

KEYCHAIN="$RUNNER_TEMP/release-signing.keychain-db"
KEYCHAIN_PASSWORD="$(openssl rand -hex 24)"
CERT="$RUNNER_TEMP/certificate.p12"
KEY="$RUNNER_TEMP/notary-key.p8"

printf '%s' "$SIGNING_CERT_P12" | base64 --decode > "$CERT"
security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security set-keychain-settings -lut 3600 "$KEYCHAIN"
security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security import "$CERT" -k "$KEYCHAIN" -P "$SIGNING_CERT_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security > /dev/null
rm -f "$CERT"
# Lets codesign use the key without a prompt nobody is there to answer.
security set-key-partition-list -S apple-tool:,apple: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN" > /dev/null
# shellcheck disable=SC2046
security list-keychains -d user -s "$KEYCHAIN" $(security list-keychains -d user | tr -d '"')

if ! security find-identity -v -p codesigning "$KEYCHAIN" | grep -q 'Developer ID Application'; then
  echo "The certificate in SIGNING_CERT_P12 is not a Developer ID Application certificate." >&2
  exit 1
fi

printf '%s' "$NOTARY_API_KEY_P8" | base64 --decode > "$KEY"
chmod 600 "$KEY"
# The path is not a secret. The packaging script reads the key from it.
echo "APPLE_API_KEY=$KEY" >> "$GITHUB_ENV"
echo "Signing is set up."
