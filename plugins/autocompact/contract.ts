import { admin, editor, type IdOf, int, method, obj, opt, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { autocompactPlugin } from "./plugin.ts";

export const DEFAULT_PERCENT = 40;
export const Percent = int({ min: 20, max: 80 });

/** Where sessions compact: one in Pi, overridden or disabled per place. */
export const AutocompactKind = autocompactPlugin.thing("settings", {
	version: 1,
	make: { atLeast: { people: editor, agents: admin } },
	override: true,
	state: { percent: int() },
	methods: { setPercent: method(obj({ percent: Percent })) },
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["percent"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), for: "people", gives: ["read", "setPercent"], atLeast: editor },
	},
	input: obj({ percent: opt(Percent) }),
	seed: { name: "Autocompact", input: {} },
});

export type AutocompactId = IdOf<typeof AutocompactKind>;
