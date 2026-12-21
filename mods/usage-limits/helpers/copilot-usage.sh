#!/bin/sh
# Prints GitHub Copilot's quota (the JSON of /copilot_internal/user) and exits.
#
# Uses your logged-in `gh` accounts (their own keyring tokens; nothing is stored
# or written). Prefers the account whose premium quota is limited, since a seat
# with unlimited quota has nothing to show. Override with HERDR_USAGE_GH_USER.
#
# Exit: 0 = printed a reply, 127 = gh not found, 1 = no account could read it.

command -v gh >/dev/null 2>&1 || exit 127

users=${HERDR_USAGE_GH_USER:-$(gh auth status 2>/dev/null | sed -n 's/.*account \([^ ]*\) .*/\1/p')}
first=""
for u in $users; do
  token=$(gh auth token --user "$u" 2>/dev/null) || continue
  out=$(GH_TOKEN="$token" gh api copilot_internal/user 2>/dev/null) || continue
  [ -n "$first" ] || first=$out
  case $out in
    *'"premium_interactions"'*) ;;
    *) continue ;;
  esac
  if printf '%s' "$out" | tr -d ' \n' | grep -q '"premium_interactions":{[^}]*"unlimited":false'; then
    printf '%s\n' "$out"
    exit 0
  fi
done

[ -n "$first" ] || exit 1
printf '%s\n' "$first"
