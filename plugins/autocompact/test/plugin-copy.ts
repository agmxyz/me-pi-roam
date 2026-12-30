import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("../", import.meta.url));
export async function pluginCopy() {
	const dir = await realpath(await mkdtemp(join(tmpdir(), "autocompact-")));
	await cp(SOURCE, dir, { recursive: true, filter: (path) => !path.startsWith(join(SOURCE, "test")) });
	return { dir, remove: () => rm(dir, { recursive: true, force: true }) };
}

export const modelsFile = (windows: Record<string, number>, baseUrl = "http://127.0.0.1:9/v1") =>
	JSON.stringify({
		providers: {
			local: {
				baseUrl,
				api: "openai-completions",
				apiKey: "test",
				models: Object.entries(windows).map(([id, contextWindow]) => ({ id, contextWindow })),
			},
		},
	});
