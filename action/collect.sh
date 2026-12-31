#!/usr/bin/env bash
# The first step of action.yml: write the data file, and set the file output.
set -euo pipefail

args=()
# action.yml ignores case too.
if [[ "${INPUT_INCLUDE_PRIVATE}" == [Tt][Rr][Uu][Ee] ]]; then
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

# If a service doesn't answer, its items keep the cards that were last published.
if [[ -n "${INPUT_BRANCH}" ]]; then
  previous="${RUNNER_TEMP}/link-hovercard-previous.json"
  old=$(git ls-remote origin "refs/heads/${INPUT_BRANCH}" | cut -f 1)
  # There's no branch before the first run. If it has other files, publish.sh stops.
  if [[ -n "${old}" ]]; then
    git fetch --quiet --depth=1 origin "refs/heads/${INPUT_BRANCH}"
    if git show FETCH_HEAD:link-hovercard-data.json >"${previous}"; then
      args+=(--previous "${previous}")
    fi
  fi
fi

file="${INPUT_OUT:-${RUNNER_TEMP}/link-hovercard-data.json}"
if [[ "${file}" == *[$'\r\n']* ]]; then
  echo "link-hovercard: out can't have a line break in it" >&2
  exit 1
fi
# A later step can run in another directory. On Windows, it may also not know this
# shell's own kind of path, such as /d/a/b, so let Node make it a full path.
file=$(node -p 'require("node:path").resolve(process.argv[1])' -- "${file}")
node "${GITHUB_ACTION_PATH}/bin/link-hovercard.js" --out "${file}" ${args[@]+"${args[@]}"} \
  -- ${paths[@]+"${paths[@]}"}
echo "file=${file}" >>"${GITHUB_OUTPUT}"
