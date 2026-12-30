import type { ModelInfo, ProviderId } from "@earendil-works/pi-roam/v1/providers";

const LARGE_WINDOW_TOKENS = 1_000_000;

/** How much further, in points of the window, a job in progress may run before it has to compact. */
export const JOB_MARGIN = 10;

export const isLarge = (contextWindow: number) => contextWindow >= LARGE_WINDOW_TOKENS;

export type ModelWindow = Pick<ModelInfo, "model" | "contextWindow">;
export type ProviderModels = ReadonlyMap<ProviderId, readonly ModelWindow[]>;

/** Background compaction starts at `percent`, blocking compaction `JOB_MARGIN` later. */
export function modelOverrides(providers: ProviderModels, percent: number) {
	const overrides: Record<string, { reserveTokens: number; backgroundTokens: number }> = {};
	for (const [provider, models] of providers) {
		for (const { model, contextWindow } of models) {
			if (!isLarge(contextWindow)) continue;
			overrides[`${provider}/${model}`] = {
				reserveTokens: Math.round((contextWindow * (100 - percent - JOB_MARGIN)) / 100),
				backgroundTokens: Math.round((contextWindow * JOB_MARGIN) / 100),
			};
		}
	}
	return overrides;
}
