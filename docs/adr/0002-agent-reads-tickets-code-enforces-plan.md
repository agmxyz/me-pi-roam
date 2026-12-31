# The agent reads the tracker; code enforces the plan

The coordinating agent reads the tickets and their "blocked by" links with whatever tracker access its session has, and submits them as a plan. A person starts the plan, and from then on code enforces its order. The plugin therefore works with any tracker and holds no tracker credentials. The cost is that an agent can miss a link, which is why nothing starts until a person has seen the plan.
