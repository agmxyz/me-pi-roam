# Ticket to Merge

ttm merges pull requests that agents hand over, once they are reviewed, green and approved by you. All approvals wait in one Inbox, for every repo.

It works with github.com and gitlab.com, where a pull request is a merge request. Tickets and specs come later; the words and decisions are in [`GLOSSARY.md`](../../GLOSSARY.md) and [`docs/adr`](../../docs/adr).

## Set up

1. Sign in to `gh` or `glab` on the machine that runs Pi Roam, with a login that may merge and push to the branches.
2. In the repo's project, make a **Merge desk**: the repo's address, either the checks you expect to run by the names the forge shows or a [test command](#test-command), and the files a card should warn about (`.github/**`).
3. Tell a session in that project: "merge #12 when it's ready".

## What happens

The session hands the pull request over and starts a subagent to review it. ttm adds the latest base, waits for the checks or runs the test command, asks you, and merges the commit you approved. If the base moved since, ttm adds it and checks the new commit again, but doesn't ask again. Any other new commit needs a new review and a new approval.

If a check you expect hasn't started after five minutes, or no check ran at all, the card says so and you decide.

It stops, and tells the session why, on a failed check (also one you didn't list), a test command that fails or takes longer than 15 minutes, findings, a conflict, a draft, a fork, a changed base, or a merge that the forge refuses. After you decline, only you can have it ask again, on the desk.

On GitHub the merge method is the first that the repo allows of squash, merge and rebase. On GitLab it is the project's own, and the merge request's setting decides on squashing.

On GitLab ttm looks at every pipeline of the commit, because GitLab's own answer counts only one. It adds the base with a merge commit made from a small store of commits in Pi Roam's cache folder, since GitLab can only rebase, which would rewrite the branch.

## Test command

For a repo without CI. ttm runs the command with `sh` in a new checkout of the commit it is about to merge, removes the checkout afterwards, and lets the result alone decide: it doesn't look at the forge's checks. A commit that passed isn't tested again.

**It runs the pull request's code on the computer that runs Pi Roam, as you**, before anyone has reviewed it. It can reach what Pi Roam can: your files, your logins, the network and Pi Roam's environment variables. Pull requests from forks are refused before it runs.

- The checkout has the commit's files without history, and no installed packages: start with `npm ci` or the like.
- It finds programs on Pi Roam's `PATH`, then on your login shell's, so `node` may not be the version you get in a terminal. Name the version in the command: `PATH="/opt/homebrew/opt/node@26/bin:$PATH"; npm ci && npm test`.
- Processes it leaves running are ended with it, except those that started a process group of their own.

## Limits

- **The approval guards against mistakes, not against an agent that wants around it.** Agents use your `gh` and `glab` logins and can merge from a shell. Protect the branch on the forge too.
- That a review is by another agent is checked; that it is any good is not. ttm only knows that the reviewer isn't the agent that handed over, not who wrote the change.
- A card can't be withdrawn. After a new commit the old one may stay in the Inbox; answering it does nothing.
- The base can still move in the moment between ttm's last look and the merge, unless GitHub requires branches to be up to date.
- GitLab's merged results pipelines and merge trains run on another commit, so ttm doesn't see their checks: the card says that they did not run.
- Archive a session and its landings go on, but nobody fixes what stops them.
