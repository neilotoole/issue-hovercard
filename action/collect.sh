#!/usr/bin/env bash
# The first step of action.yml: write the data file, and set the file output.
set -euo pipefail

args=()
if [[ "${INPUT_INCLUDE_PRIVATE}" == "true" ]]; then
  args+=(--include-private)
fi
while read -r host; do
  if [[ -n "${host}" ]]; then
    args+=(--gitea-host "${host}")
  fi
done <<<"${INPUT_GITEA_HOSTS}"
paths=()
while IFS= read -r line; do
  if [[ -n "${line// /}" ]]; then
    paths+=("${line}")
  fi
done <<<"${INPUT_PATHS}"

file="${INPUT_OUT:-${RUNNER_TEMP}/link-cards.json}"
if [[ "${file}" != /* && "${file}" != [A-Za-z]:* ]]; then
  # A later step can run in another directory.
  file="${PWD}/${file}"
fi
node "${GITHUB_ACTION_PATH}/bin/link-hovercard.js" --out "${file}" ${args[@]+"${args[@]}"} \
  -- ${paths[@]+"${paths[@]}"}
echo "file=${file}" >>"${GITHUB_OUTPUT}"
