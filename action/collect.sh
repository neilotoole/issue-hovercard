#!/usr/bin/env bash
# The first step of action.yml: write the data file, and set the file output.
set -euo pipefail

args=()
if [[ "${INPUT_INCLUDE_PRIVATE}" == "true" ]]; then
  args+=(--include-private)
fi
paths=()
while IFS= read -r line; do
  if [[ -n "${line// /}" ]]; then
    paths+=("${line}")
  fi
done <<<"${INPUT_PATHS}"

file="${RUNNER_TEMP}/issue-cards.json"
node "${GITHUB_ACTION_PATH}/bin/issue-hovercard.js" --out "${file}" ${args[@]+"${args[@]}"} \
  -- ${paths[@]+"${paths[@]}"}
echo "file=${file}" >>"${GITHUB_OUTPUT}"
