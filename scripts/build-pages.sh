#!/usr/bin/env bash
# Build the GitHub Pages site into _site/.
#
# Every page in this repository is "body only", the way Claude artifacts store it:
# claude.ai wraps it in a doctype/head skeleton when it serves it. This script adds
# the same kind of skeleton, so the page files themselves never need editing.
#
#   hub/        -> _site/            (the hub is the home page)
#   <tool>/     -> _site/<tool>/
#
# On github.io the hub's links to claude.ai are rewritten to the tool folders.
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=_site
TOOLS="processes raser hsqc tocsy mixer"

# claude.ai artifact link -> folder on the site
declare -A LINK=(
  [processes]="https://claude.ai/artifact/CjJ9h31r71vK1MKGEPHf5P"
  [raser]="https://claude.ai/artifact/1ZMBgt6EQic1xuJEYNi8SF"
  [hsqc]="https://claude.ai/artifact/HR5ngiJZmAPYLf3iWsaHA8"
  [tocsy]="https://claude.ai/artifact/Hn44c7yayUJoAbwugKg1RE"
  [mixer]="https://claude.ai/artifact/Fqvi9KPNHE6hpiqEc5XwfQ"
)

HEAD='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>'

wrap() { # wrap <body-only file> <out file>
  { printf '%s\n' "$HEAD"; tr -d '\r' < "$1"; printf '\n</body></html>\n'; } > "$2"
}

copy_dir() { # copy_dir <src folder> <dest folder>
  mkdir -p "$2"
  for f in "$1"/*; do
    [ "$(basename "$f")" = index.html ] && continue
    cp "$f" "$2/"
  done
  wrap "$1/index.html" "$2/index.html"
}

# warn if a folder's engine copy has drifted from engine/
for d in hub $TOOLS; do
  for f in ah-core.js ah-core.css; do
    if ! cmp -s "engine/$f" "$d/$f"; then
      echo "::warning::$d/$f differs from engine/$f (run scripts/sync-engine.ps1)"
    fi
  done
done

rm -rf "$OUT"
copy_dir hub "$OUT"
for t in $TOOLS; do copy_dir "$t" "$OUT/$t"; done

# hub links: claude.ai -> folders on this site, opened in the same tab
for t in $TOOLS; do
  sed -i "s#${LINK[$t]}#$t/#g" "$OUT/index.html"
done
sed -i "s#a.target = '_blank'; a.rel = 'noopener'; ##" "$OUT/index.html"
# on github.io the tool pages drop the note that saving only works on the GitHub version (it links to itself)
for t in $TOOLS; do
  sed -i '/^<p[^>]*>Saving files (.*only works on the GitHub version.*<\/p>$/d' "$OUT/$t/index.html"
done
# on github.io the No-input mixer card comes right after Processes
sed -i "s#^const LOG = \[#P.splice(1, 0, ...P.splice(P.findIndex((p) => p.id === 'mix'), 1));\n&#" "$OUT/index.html"
# on github.io the hub is already "on the web": drop the sentence that links to this site
sed -i 's# Use them here, or on the web at <a href="https://autohostileprocesses.github.io/auto-hostile/">autohostileprocesses.github.io/auto-hostile</a>\.##' "$OUT/index.html"

touch "$OUT/.nojekyll"
echo "Built $OUT/: hub + $TOOLS"
