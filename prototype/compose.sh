#!/usr/bin/env bash
# Composes templates the way the `template-validate` CI job does, inside prototype/build/.
#   prototype/compose.sh <name> [overlay ...]     e.g. compose.sh app template-mfe template-telemetry
# The tree keeps its node_modules between runs, so an overlay can be added to a composed app.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
name="$1"; shift
out="$root/prototype/build/$name"
tarball="$root/prototype/build/gears-frontx-telemetry-0.6.0.tgz"
mkdir -p "$out"
copy() { tar -C "$1" --exclude=node_modules --exclude=dist --exclude=package-lock.json -cf - . | { mkdir -p "$2"; tar -C "$2" -xf -; }; }

copy "$root/template-shell" "$out"
[ -f "$out/package-lock.json" ] || cp "$root/template-shell/package-lock.json" "$out/"
for overlay in "$@"; do
  node -e 'for (const s of require(process.argv[1]).ownershipBoundaries.exclusiveSubtrees) console.log(s)' \
    "$root/$overlay/frontx-template.json" | while read -r subtree; do
    if [ -d "$root/$overlay/$subtree" ]; then copy "$root/$overlay/$subtree" "$out/${subtree%/}"
    else mkdir -p "$(dirname "$out/$subtree")"; cp "$root/$overlay/$subtree" "$out/$subtree"; fi
  done
  if [ "$overlay" = template-mfe ]; then
    copy "$root/template-mfe/packages/vite-plugin-mfe-gts" "$out/packages/vite-plugin-mfe-gts"
  fi
done
# telemetry 0.6.0 is not on the registry: in the composed copy only, point the exact pins at the
# packed tarball. (A root `overrides` entry does not work: npm 11 ignores it while a lockfile
# exists, and without one it resolves the file: path against each workspace's own folder.)
if [ "$#" -gt 0 ]; then
  mkdir -p "$out/vendor" && cp "$tarball" "$out/vendor/"
  grep -rl --include=package.json --exclude-dir=node_modules --exclude-dir=dist '"@gears-frontx/telemetry": "0.6.0"' "$out/src-app" \
    | xargs sed -i 's#"@gears-frontx/telemetry": "0.6.0"#"@gears-frontx/telemetry": "file:../../../vendor/gears-frontx-telemetry-0.6.0.tgz"#'
fi
echo "composed $out"
