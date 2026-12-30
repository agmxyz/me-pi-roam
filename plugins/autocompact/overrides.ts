import type { ModelInfo, ProviderId } from "@earendil-works/pi-roam/v1/providers";

const LARGE_WINDOW_TOKENS = 1_000_000;
const COMPACT_AT = 0.4;

export function compactPercent(contextWindow: number): number | undefined {
	return contextWindow < LARGE_WINDOW_TOKENS ? undefined : Math.round(COMPACT_AT * 100);
}

export type ModelWindow = Pick<ModelInfo, "model" | "contextWindow">;
export type ProviderModels = ReadonlyMap<ProviderId, readonly ModelWindow[]>;

export function runSettings(providers: ProviderModels) {
	const modelOverrides: Record<string, { reserveTokens: number }> = {};
	for (const [provider, models] of providers) {
		for (const { model, contextWindow } of models) {
			if (compactPercent(contextWindow) === undefined) continue;
			modelOverrides[`${provider}/${model}`] = { reserveTokens: Math.round(contextWindow * (1 - COMPACT_AT)) };
		}
	}
	return { compaction: { modelOverrides } };
}
