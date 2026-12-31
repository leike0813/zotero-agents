#!/usr/bin/env bash
# Publish only from a verified component release job.
set -euo pipefail
kind=$1
aggregate=$2
[[ "$aggregate" =~ ^[0-9a-f]{64}$ ]]
tag="native-$aggregate"
stage=$(mktemp -d)
trap 'rm -r -- "$stage"' EXIT
case "$kind" in
  bridge) files=(addon/bin/*/zotero-bridge addon/bin/*/zotero-bridge.exe) ;;
  sidecar) files=(addon/bin/*/synthesis-sidecar/synthesis-sidecar addon/bin/*/synthesis-sidecar/synthesis-sidecar.exe) ;;
  stdio)
    files=(addon/bin/win32-x64/zotero-stdio-bridge.exe)
    echo "$aggregate  ${files[0]}" | sha256sum -c -
    ;;
  *) exit 1 ;;
esac
if [[ $kind != stdio ]]; then test "${#files[@]}" -eq 7; fi
for file in "${files[@]}"; do
  install -Dm755 "$file" "$stage/${file#addon/}"
done
(
  cd "$stage"
  export TZ=UTC
  find bin -type f -exec touch -t 200001010000 {} +
  find bin -type f | LC_ALL=C sort | zip -Xq native.zip -@
)
if ! gh release view "$tag" >/dev/null 2>&1; then
  gh release create "$tag" --prerelease --target "${GITHUB_SHA:?}" --title "$tag" --notes "Verified $kind runtime assets"
fi
mkdir "$stage/readback"
for file in "$stage/native.zip" "${@:3}"; do
  name=$(basename "$file")
  if ! gh release download "$tag" --pattern "$name" --dir "$stage/readback" 2>/dev/null; then
    gh release upload "$tag" "$file"
    gh release download "$tag" --pattern "$name" --dir "$stage/readback"
  fi
  cmp "$file" "$stage/readback/$name"
done
