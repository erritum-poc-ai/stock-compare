#!/usr/bin/env bash
set -euo pipefail

# Only native compilation needs ccache. Try the runner's existing package
# index first and refresh it if the package is missing or the mirror changed.
install_ccache() {
  if command -v ccache >/dev/null; then
    return
  fi
  if ! sudo apt-get install --yes --no-install-recommends ccache; then
    sudo apt-get update --quiet
    sudo apt-get install --yes --no-install-recommends ccache
  fi
}

install_ccache &
installer=$!
status=0
pnpm install --frozen-lockfile || status=$?
echo "pnpm finished after ${SECONDS}s"
wait "$installer"
exit "$status"
