#!/usr/bin/env bash
# Replace a branch with one commit that holds only link-hovercard-data.json.
#
# Usage: publish.sh FILE BRANCH
#
# The branch never has more than one commit, so frequent runs don't add to the
# repo's history. This doesn't touch the working tree, index or current branch.
set -euo pipefail

file="${1:?Usage: publish.sh FILE BRANCH}"
branch="${2:?Usage: publish.sh FILE BRANCH}"
name="link-hovercard-data.json"
ref="refs/heads/${branch}"

git check-ref-format "${ref}" || {
  echo "link-hovercard: invalid branch name: ${branch}" >&2
  exit 1
}

# This is about to replace the branch, so check that it's not one with anything
# else on it, such as the default branch.
old=$(git ls-remote origin "${ref}" | cut -f 1)
if [[ -n "${old}" ]]; then
  git fetch --quiet --depth=1 origin "${ref}"
  if [[ "$(git ls-tree --name-only "${old}")" != "${name}" ]]; then
    echo "link-hovercard: branch ${branch} has files other than ${name}, so it wasn't replaced" >&2
    exit 1
  fi
fi

export GIT_AUTHOR_NAME="github-actions[bot]" GIT_COMMITTER_NAME="github-actions[bot]"
export GIT_AUTHOR_EMAIL="41898282+github-actions[bot]@users.noreply.github.com"
export GIT_COMMITTER_EMAIL="${GIT_AUTHOR_EMAIL}"

# If the file is in the repo, its .gitattributes could change what's published.
blob=$(git hash-object -w --no-filters "${file}")
tree=$(printf '100644 blob %s\t%s\n' "${blob}" "${name}" | git mktree)
# Hosts such as Netlify could otherwise try to build a site from this branch.
commit=$(git commit-tree "${tree}" -m "Update ${name} [skip ci]")
# Fail if the branch changed since the check above.
git push --quiet --force-with-lease="${ref}:${old}" origin "${commit}:${ref}"
echo "link-hovercard: published ${name} to ${branch}"
