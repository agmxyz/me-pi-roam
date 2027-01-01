import { ttmPlugin } from "./plugin.ts";

export const messages = ttmPlugin.messages({
	en: {
		title: "Merge desk",
		landings: "Landings",
		tickRead: "Read",
		tickWrite: "Hand over and review",
		tickEdit: "Settings",
		requestTitle: "Approve a merge",
		repo: "Repository address (https://github.com/… or https://gitlab.com/…)",
		checks: "Checks you expect to run, one per line (none: leave it empty)",
		test: "Or a command that ttm runs on this computer to test each commit; it alone decides (none: leave it empty)",
		either: "Give a test command or expected checks, not both.",
		sensitive: "Sensitive files to warn about, one pattern per line",
		incomplete: "Give the repository's address on github.com or gitlab.com.",
		save: "Save",
		askAgain: "Ask me again",
		warnMissing: (checks: string) => `⚠️ These checks did not run: ${checks}`,
		warnSensitive: (files: string) => `⚠️ Sensitive files changed: ${files}`,
		passed: (checks: string) => `Checks passed: ${checks === "" ? "none" : checks}`,
		review: (text: string) => `Review: ${text}`,
		commit: (head: string, base: string) => `Commit ${head} into ${base}`,
		merge: "Merge",
		decline: "Decline",
		failed: "Your answer was not saved. Try again.",
		none: "No pull request has been handed over yet.",
	},
});
