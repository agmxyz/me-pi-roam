# Autocompact

Compacts models with a context window of 1M tokens or more at a percentage you choose, 40% by default. Smaller models keep Pi Roam's default.

A job in progress isn't interrupted: it may run 10 points further (to 50%) before it has to compact. If it ends sooner, the next message compacts in the background.

Change it in Settings → Autocompact. A project or session can override or disable it. Affected sessions show `auto 40%` below the message field.

Only one plugin can set Pi Roam's `compaction` setting. If two do, the first by name wins.
