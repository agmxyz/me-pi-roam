import { autocompactPlugin } from "./plugin.ts";

export const messages = autocompactPlugin.messages({
	en: {
		title: "Autocompact",
		hiddenLine: "Disabled here: sessions here and below use Pi's default compaction.",
		tickRead: "See when sessions compact",
		tickUse: "Compact by this setting",
		tickEdit: "Change when sessions compact",
		compactAt: "Compact at",
		percent: (value: number) => `${value}%`,
		note: (value: number) =>
			`Share of the context window, for models with 1M tokens or more. A job in progress may run on to ${value}%.`,
		mark: (value: number) => `auto ${value}%`,
	},
});
