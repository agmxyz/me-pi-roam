# Ticket to Merge (ttm)

ttm takes tickets that a person has chosen to merged pull requests, asking that person before anything reaches `main`.

## Language

**Ticket**:
One piece of work described in an issue tracker. All delivered work starts from one.
_Avoid_: Task, job, issue

**Spec**:
A ticket whose work is split across other tickets, which are delivered together.
_Avoid_: Epic, project, PRD

**Delivery**:
One request to take a spec, or a list of tickets, to merged pull requests in one repo. A feature that spans two repos is two deliveries.
_Avoid_: Run, batch, job

**Plan**:
The tickets of a delivery, the order between them and the base of each, as shown to a person before work starts.
_Avoid_: Proposal, brief

**Start**:
A person's acceptance of a plan. No ticket is worked on before it.
_Avoid_: Launch, approval

**Blocked**:
Said of a ticket that must wait until another ticket has merged, or until a person releases it because the other ticket is in another repo.
_Avoid_: Stuck, waiting

**Base**:
The branch a pull request merges into.
_Avoid_: Target branch

**Spec branch**:
The base that collects the pull requests of one spec before a single pull request takes them to `main`.
_Avoid_: Integration branch, feature branch

**Approval**:
A person's permission to merge one commit into `main`. It also covers clean merges of `main` that ttm adds to that commit, and nothing else.
_Avoid_: Start, review, sign-off

**Writer**:
The agent that takes one ticket to a pull request, and fixes what its reviews and checks find.
_Avoid_: Executor, implementer, worker

**Reviewer**:
An agent, never the writer, that checks one commit against its ticket and the repo's standards.
_Avoid_: Approver

**Green**:
Said of a commit on which no check has failed or is still running, and every check expected for the repo has passed. The forge's own "success" is not enough. Where the repo has a test command, green means only that the command passed on the commit.
_Avoid_: Approved, reviewed, passing

**Test command**:
The command that decides whether a commit is green in a repo whose checks ttm does not read.
_Avoid_: Local check, pipeline, CI

**Landing**:
The path of one handed-over pull request to its merge: checked, approved if it goes to `main`, and merged.
_Avoid_: Delivery, merge queue

**Stuck**:
Said of a ticket that cannot go on without a person's decision.
_Avoid_: Blocked, failed
