# An approval covers one commit and ttm's own updates to it

An approval to merge into `main` is given for one commit. If `main` moves before the merge, ttm merges it in; the approval still counts when there was no conflict and the result is green. Any other new commit needs a new approval. Asking again after every move of `main` would be stricter, but in a busy repo `main` can move faster than checks and a person's answer, so approvals would keep expiring. The cost is that a combination nobody saw can reach `main` if the checks miss a problem.

A repo has at most one approval open at a time, raised only when that pull request is ready to merge.
