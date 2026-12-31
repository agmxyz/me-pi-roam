# Green means the checks a person named, not the forge's verdict

A forge can report success for a commit whose tests failed, because it may count only one of several pipelines on that commit. For each repo a person therefore names the checks that must pass. A merge is refused if a named check is missing, skipped or unfinished, or if any pipeline on the commit failed. A repo without CI is refused for now. Agents cannot change these settings.
