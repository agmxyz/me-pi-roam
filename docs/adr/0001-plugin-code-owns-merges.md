# Plugin code owns merges; agents write and review

This plugin replaces repoctl, a terminal tool with its own delivery engine and one long-lived agent per repo. Here one Roam session coordinates a delivery and its subagents write and review the code, while the plugin's server code owns each merge: it waits for green, asks for approval, merges and reports back. An agent only hands over a pull request, because an agent waiting inside a tool call cannot read messages, and polling while it waits can lose the person's answer.

## Considered Options

- **Move repoctl's engine into Roam**: keeps proven code, but leaves two records of the same work to reconcile and a large engine to maintain.
- **Rebuild all of it as plugin code, one session per ticket**: enforces the most, at roughly three times the estimated code.
- **Leave merging to an agent's tool call**: the least code, rejected for the reasons above.
