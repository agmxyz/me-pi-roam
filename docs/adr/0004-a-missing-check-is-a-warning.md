# A failed check blocks; a missing check is a warning

A forge can report success for a commit whose tests failed, because it may count only one of several pipelines on that commit. So the plugin reads every check on the commit itself: any that failed stops the merge, and any that is running holds it.

A person lists the checks they expect in a repo. One that did not run does not block a merge into `main`; the approval card names it, or says that no check ran at all. Requiring every expected check would be stricter, but some repos have no CI, or run a check only when certain files change, and there every merge would stop. The person approving decides instead, and an approval covers only the missing checks its card named. The cost is that a warning seen on most cards is soon no longer read.

A merge into a spec branch has no approval, so there a missing check must still be asked about.

Agents cannot change the list.
