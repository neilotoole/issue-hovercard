#!/usr/bin/env bash
# Refuse to publish items from private repos on a branch that anyone can read.
# action.yml runs this only with both include-private and branch.
set -euo pipefail

server="${GITHUB_SERVER_URL:-https://github.com}"
host="${server#*://}"

# The branch goes to origin, which isn't always the repo that the workflow is in.
# Its URL can be such as https://github.com/OWNER/REPO or git@github.com:OWNER/REPO.git.
url=$(git remote get-url --push origin)
status=""
if [[ "${url}" =~ (^|[/@])"${host}"[:/]([^/]+/[^/]+)/?$ ]]; then
  # Ask as Git does, but without signing in: 200 if the repo is public, or 401 if not.
  status=$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 20 --retry 3 \
    "${server}/${BASH_REMATCH[2]}/info/refs?service=git-upload-pack") || true
fi

case "${status}" in
  401) ;;
  200)
    echo "link-hovercard: include-private would publish private titles on a public branch." \
      'To do that anyway, leave out "branch" and publish the "file" output yourself.' >&2
    exit 1
    ;;
  *)
    echo "link-hovercard: couldn't tell if the repo is public, so include-private and branch" \
      "can't be used together" >&2
    exit 1
    ;;
esac
