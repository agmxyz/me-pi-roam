import assert from "node:assert/strict";
import { it } from "node:test";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { runSettings } from "../overrides.ts";

const model = (id: string, contextWindow: number) => ({ model: id as ModelId, contextWindow });

it("compacts models of 1M tokens or more at 40% and leaves smaller ones on the default", () => {
	const providers = new Map([
		["one" as ProviderId, [model("large", 1_000_000), model("small", 200_000), model("under", 999_999)]],
		["two" as ProviderId, [model("large", 1_000_000), model("larger", 2_000_000)]],
	]);
	assert.deepEqual(runSettings(providers), {
		compaction: {
			modelOverrides: {
				"one/large": { reserveTokens: 600_000 },
				"two/large": { reserveTokens: 600_000 },
				"two/larger": { reserveTokens: 1_200_000 },
			},
		},
	});
});
