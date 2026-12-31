import {
	admin,
	arr,
	bool,
	type IdOf,
	int,
	method,
	obj,
	participant,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { ttmPlugin } from "./plugin.ts";

/** The checks a card warns about when they did not run, and the files it warns about when they changed. */
export const Settings = obj({ checks: arr(str()), sensitive: arr(str()) });
export type Settings = Static<typeof Settings>;
const Line = str({ min: 1, max: 300 });
const SettingsInput = obj({ checks: arr(Line, { max: 50 }), sensitive: arr(Line, { max: 50 }) });

/** A repo by its forge and path: `github.com/owner/name`, `gitlab.com/group/subgroup/name`. */
export const REPO = "^(github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+|gitlab\\.com(/[A-Za-z0-9_.-]+){2,})$";
export const Repo = str({ pattern: REPO, max: 300 });

/** A pull request as people of its forge write it. */
export const nameOf = ({ repo, pr }: { readonly repo: string; readonly pr: number }) =>
	`${repo.slice(repo.indexOf("/") + 1)} ${repo.startsWith("gitlab.com/") ? "!" : "#"}${pr}`;
export const PullNumber = int({ min: 1 });
export const Commit = str({ pattern: "^[0-9a-f]{40}$" });

/** One landing as people and agents see it. */
export const LandingView = obj({ pr: int(), title: str(), url: str(), state: str(), reason: str(), head: str() });
export type LandingView = Static<typeof LandingView>;

export const DeskView = ttmPlugin.view("landings");

/** Merges one repo's pull requests. Its settings decide what a person is warned about, so only people make one or change it. */
export const DeskKind = ttmPlugin.thing("desk", {
	version: 1,
	make: { atLeast: admin, for: "people" },
	state: { repo: str(), settings: Settings, landings: arr(LandingView) },
	methods: {
		handOver: method(obj({ pr: PullNumber, conversation: str() }), LandingView),
		review: method(
			obj({ pr: PullNumber, head: Commit, pass: bool(), findings: str({ max: 20_000 }), conversation: str() }),
		),
		setSettings: method(SettingsInput),
		askAgain: method(obj({ pr: PullNumber })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["repo", "settings", "landings"], atLeast: viewer },
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "handOver", "review"],
			atLeast: participant,
		},
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "setSettings", "askAgain"],
			atLeast: admin,
		},
	},
	input: obj({ repo: Repo, settings: SettingsInput }),
});

export type DeskId = IdOf<typeof DeskKind>;
export const DeskId = str<DeskId>();

export const MergeApproval = ttmPlugin.request("merge", {
	version: 1,
	input: obj({
		repo: str(),
		pr: int(),
		title: str(),
		url: str(),
		base: str(),
		head: str(),
		passed: arr(str()),
		missing: arr(str()),
		review: str(),
		sensitive: arr(str()),
	}),
	answer: obj({ approve: bool() }),
	answeredBy: { atLeast: admin },
	title: messages.message("requestTitle"),
	describe: ({ repo, pr, title, url, base, head, passed, missing, review, sensitive }) =>
		[
			`${nameOf({ repo, pr })}: ${title}`,
			url,
			`Merge ${head.slice(0, 12)} into ${base}`,
			`Passed: ${passed.join(", ") || "none"}`,
			...(missing.length === 0 ? [] : [`WARNING, did not run: ${missing.join(", ")}`]),
			`Review: ${review}`,
			...(sensitive.length === 0 ? [] : [`WARNING, sensitive files changed: ${sensitive.join(", ")}`]),
		].join("\n"),
	waiting: "Waiting for a person to approve the merge",
});
