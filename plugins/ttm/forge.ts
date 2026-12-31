import { join } from "node:path";
import { github } from "./github.ts";
import { gitlab } from "./gitlab.ts";
import type { Forge } from "./landing.ts";

/** The forge of `repo` (`Repo`'s form); `cacheDir` is the server's, for what can be fetched again. */
export function forgeOf(repo: string, cacheDir: string): Forge {
	const path = repo.slice(repo.indexOf("/") + 1);
	return repo.startsWith("gitlab.com/") ? gitlab(path, join(cacheDir, "ttm")) : github(path);
}
