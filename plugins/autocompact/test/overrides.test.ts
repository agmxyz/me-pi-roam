import assert from "node:assert/strict";
import { it } from "node:test";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { modelOverrides } from "../overrides.ts";

const model = (id: string, contextWindow: number) => ({ model: id as ModelId, contextWindow });

it("starts at the percentage, blocks 10 points later, and leaves smaller models on the default", () => {
	const providers = new Map([
		["one" as ProviderId, [model("large", 1_000_000), model("small", 200_000), model("under", 999_999)]],
		["two" as ProviderId, [model("larger", 2_000_000)]],
	]);
	assert.deepEqual(modelOverrides(providers, 40), {
		"one/large": { reserveTokens: 500_000, backgroundTokens: 100_000 },
		"two/larger": { reserveTokens: 1_000_000, backgroundTokens: 200_000 },
	});
	assert.deepEqual(modelOverrides(new Map([["one" as ProviderId, [model("large", 1_000_000)]]]), 80), {
		"one/large": { reserveTokens: 100_000, backgroundTokens: 100_000 },
	});
});
