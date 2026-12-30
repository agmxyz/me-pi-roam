import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("../", import.meta.url));
const FILES = ["plugin.json", "plugin.ts", "overrides.ts", "worker.ts", "web.tsx", "mark.module.css"];

export async function pluginCopy() {
	const dir = await realpath(await mkdtemp(join(tmpdir(), "autocompact-")));
	for (const file of FILES) await cp(join(SOURCE, file), join(dir, file));
	return { dir, remove: () => rm(dir, { recursive: true, force: true }) };
}

export const modelsFile = (windows: Record<string, number>) =>
	JSON.stringify({
		providers: {
			local: {
				baseUrl: "http://127.0.0.1:9/v1",
				api: "openai-completions",
				apiKey: "test",
				models: Object.entries(windows).map(([id, contextWindow]) => ({ id, contextWindow })),
			},
		},
	});
