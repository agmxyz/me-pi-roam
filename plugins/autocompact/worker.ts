import {
	BACKGROUND_CONTEXT,
	contribute,
	defineFacet,
	reportError,
	until,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ModelProvider, type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { HarnessSettings, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { type ModelWindow, type ProviderModels, runSettings } from "./overrides.ts";
import { autocompactPlugin } from "./plugin.ts";

export default defineFacet((host) => {
	contribute(host, autocompactPlugin.id("worker"), (self) => {
		const models = self.writable<ProviderModels>(new Map());
		self.contribute(
			HarnessSettings,
			self.derive([models], ([now]) => runSettings(now)),
		);
		const follow = (provider: ProviderId, rows: readonly ModelWindow[]) =>
			models.set(new Map(models.value).set(provider, rows));
		thingHarness(self, ModelProvider, (providers) => {
			const held = new Set(providers.map(({ thing }) => thing));
			if ([...models.value.keys()].some((provider) => !held.has(provider)))
				models.set(new Map([...models.value].filter(([provider]) => held.has(provider))));
			return {
				again: () => {
					const { context, cancel } = withCancel(BACKGROUND_CONTEXT);
					const stopped = () => context.abortSignal?.aborted === true;
					for (const { thing, ref } of providers) {
						ref.models.watch(context).then(
							(watch) => {
								if (stopped()) return;
								follow(thing, watch.value.rows);
								watch.start(async (call) => {
									if (call.kind === "value" && !stopped()) follow(thing, call.value.rows);
								});
							},
							(error: unknown) => {
								if (stopped()) return;
								follow(thing, models.value.get(thing) ?? []);
								reportError("autocompact: following a model provider's models", error, BACKGROUND_CONTEXT);
							},
						);
					}
					return cancel;
				},
				ready: async (context) => {
					await until(models, (now) => providers.every(({ thing }) => now.has(thing)), context);
				},
			};
		});
	});
});
