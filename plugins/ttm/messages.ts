import { ttmPlugin } from "./plugin.ts";

export const messages = ttmPlugin.messages({
	en: {
		title: "Merge desk",
		landings: "Landings",
		tickRead: "Read",
		tickWrite: "Hand over and review",
		tickEdit: "Settings",
		requestTitle: "Approve a merge",
		repo: "GitHub repository (owner/name)",
		checks: "Checks that must pass, one per line",
		sensitive: "Sensitive files to warn about, one pattern per line",
		incomplete: "Give the repository and at least one check.",
		save: "Save",
		askAgain: "Ask me again",
		none: "No pull request has been handed over yet.",
	},
});
