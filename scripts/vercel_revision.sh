#!/usr/bin/env bash
# Resolve the public alias, not the latest attempt (which may have been blocked).
set -euo pipefail
[[ $WEB =~ ^https://[a-zA-Z0-9.-]+$ ]]
response=$(curl -sS --retry 2 --max-time 20 -H "Authorization: Bearer $VERCEL_TOKEN" \
  "https://api.vercel.com/v13/deployments/${WEB#https://}?teamId=$VERCEL_ORG_ID")
if jq -e '.error.code == "not_found"' <<<"$response" >/dev/null; then
  exit 0 # No production deployment yet.
fi
jq -er --arg project "$VERCEL_PROJECT_ID" '
  select(.projectId == $project and .readyState == "READY") |
  .meta.githubCommitSha | select(test("^[a-f0-9]{40}$"))' <<<"$response"
