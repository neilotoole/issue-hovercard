#!/usr/bin/env bash
# Refuse to publish items from private repos on a branch that anyone can read.
# action.yml runs this only with both include-private and branch.
set -euo pipefail

cannot_tell() {
  echo "link-hovercard: include-private and branch can't be used together here, because it isn't" \
    "clear if the branch would be public: $1" >&2
  exit 1
}

# The branch goes to origin, which isn't always the repo that the workflow is in,
# and can have more than one URL. Don't print them, because they can have a token.
urls=$(git remote get-url --push --all origin)
if [[ "${urls}" == *$'\n'* ]]; then
  cannot_tell "the origin remote has more than one push URL"
fi
# Such as https://github.com/OWNER/REPO, git@github.com:OWNER/REPO.git or
# ssh://git@github.com/OWNER/REPO.git.
shopt -s nocasematch
repo='([^/:@]+/[^/:@]+)/?$'
if [[ "${urls}" =~ ^https://([^/@]*@)?github\.com/${repo} ||
  "${urls}" =~ ^ssh://([^/@]*@)?github\.com/${repo} ||
  "${urls}" =~ ^([^/:@]+@)?github\.com:${repo} ]]; then
  repo="${BASH_REMATCH[2]}"
else
  cannot_tell "the origin remote isn't a github.com repo"
fi

# Ask as Git does, but without signing in: 200 if the repo is public, or 401 if not.
response=$(curl --silent --show-error --max-time 20 --retry 3 --output /dev/null \
  --dump-header - --write-out '%{http_code}' \
  "https://github.com/${repo}/info/refs?service=git-upload-pack") ||
  cannot_tell "the request to GitHub failed"
status="${response##*$'\n'}"
if [[ "${status}" == 200 ]]; then
  echo "link-hovercard: include-private would publish private titles on a public branch." \
    'To do that anyway, leave out "branch" and publish the "file" output yourself.' >&2
  exit 1
fi
# A proxy can also answer 401.
if [[ "${status}" != 401 || "${response}" != *'www-authenticate: basic realm="github"'* ]]; then
  cannot_tell "GitHub's answer was unexpected (status ${status})"
fi
