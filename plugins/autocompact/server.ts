import { defineFacet, int } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { AutocompactKind, DEFAULT_PERCENT } from "./contract.ts";
import { autocompactPlugin } from "./plugin.ts";

const CompactAt = autocompactPlugin.thingValue(AutocompactKind, "percent", {
	version: 1,
	schema: int(),
	empty: DEFAULT_PERCENT,
});

export default defineFacet((host) => {
	thingServer(host, AutocompactKind, {
		values: [CompactAt],
		implement: ({ thing, self }) => {
			const compactAt = CompactAt.at(self, thing);
			return {
				percent: () => compactAt.value,
				setPercent: ({ percent }, ctx) => compactAt.update(() => percent, ctx),
			};
		},
		making: async ({ thing, input }, ctx) => {
			await CompactAt.start(thing, input.percent ?? DEFAULT_PERCENT, ctx);
		},
	});
});
