# Autocompact

Compacts models with a context window of 1M tokens or more at 40% of it. Smaller models keep Pi Roam's default.

Affected sessions show `auto 40%` below the message field.

To change the numbers, edit `COMPACT_AT` and `LARGE_WINDOW_TOKENS` in `overrides.ts`.

Only one plugin can set Pi Roam's `compaction` setting. If two do, the first by name wins.
