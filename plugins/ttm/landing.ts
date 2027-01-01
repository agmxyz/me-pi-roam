// One pull request's way to its merge. `step` makes every move; the server only stores, asks and tells.
import { matchesGlob } from "node:path";
import { arr, int, obj, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { DeskId, nameOf, type Settings } from "./contract.ts";
import type { TestResult } from "./local-tests.ts";

export type Pull = {
	readonly state: "open" | "merged" | "closed";
	readonly draft: boolean;
	readonly fork: boolean;
	/** `null` while the forge is still working it out. */
	readonly mergeable: boolean | null;
	readonly title: string;
	readonly url: string;
	readonly head: string;
	readonly base: string;
};
export type Check = { readonly name: string; readonly result: "passed" | "failed" | "pending" | "skipped" };

/** The checks that passed, and the expected ones that did not run. */
export type Checks = { readonly passed: readonly string[]; readonly missing: readonly string[] };

export type Forge = {
	pull(pr: number): Promise<Pull>;
	behind(base: string, head: string): Promise<boolean>;
	checks(head: string): Promise<readonly Check[]>;
	/** Puts the files of `commit` in the new folder `dir`. */
	checkOut(commit: string, dir: string): Promise<void>;
	files(pr: number): Promise<readonly string[]>;
	/** Merges the base into the pull request, only while its head is `head`. */
	update(pr: number, head: string): Promise<void>;
	/** Whether `commit` is the forge's own clean merge of `base` into `from`. */
	isUpdate(commit: string, from: string, base: string): Promise<boolean>;
	/** Merges the pull request, only while its head is `head`. */
	merge(pr: number, head: string): Promise<void>;
};

export const Landing = obj({
	repo: str(),
	pr: int(),
	desk: DeskId,
	session: SessionId,
	/** The conversation that handed it over: it may not review it. */
	conversation: str(),
	/** checking | asking | merging | merged | stopped */
	state: str(),
	/** Why it stopped, or what it waits for. */
	reason: str(),
	declined: int(),
	title: str(),
	url: str(),
	base: str(),
	head: str(),
	/** The commits the review and the approval count for: `head`, or neither counts. */
	reviewed: str(),
	review: str(),
	approved: str(),
	/** The missing checks the last card warned about: an approval covers these and no others. */
	accepted: arr(str()),
	request: str(),
	/** How often a person was asked: a new request needs a new key. */
	asks: int(),
	/** The commit ttm asked the forge to update, and when. */
	updating: str(),
	updatingAt: int(),
	/** Since when the head's expected checks are missing. */
	missingSince: int(),
	/** A message for the session not sent yet, and its number. */
	tell: str(),
	told: int(),
});
export type Landing = Static<typeof Landing>;

export type Answer = "open" | "approved" | "declined" | "expired" | "closed" | "gone";

export type World = {
	readonly forge: Forge;
	/** None once the desk is gone. */
	readonly settings: Settings | undefined;
	readonly now: number;
	/** Whether another landing of the repo is asking or merging. */
	readonly busy: boolean;
	/** The result of the desk's test command on the landing's head; none while it runs. */
	test(landing: Landing, command: string): Promise<TestResult | undefined>;
	/** Raises the approval; the same `asks` raises the same one. */
	ask(landing: Landing, checks: Checks, sensitive: readonly string[]): Promise<string>;
	answer(request: string): Promise<Answer>;
	/** Stores `next` before a step that can't be taken back. */
	save(next: Landing): Promise<void>;
};

/** How long a check may take to appear: CI does not start at once. */
const MISSING_MS = 5 * 60_000;
/** What is missing where no check is expected and none ran. */
const ANY_CHECK = "any check at all";
/** What a card says passed when a desk has a test command. */
const LOCAL_TESTS = "local tests";
const UPDATE_RETRY_MS = 2 * 60_000;

export const active = ({ state }: Landing) => state === "checking" || state === "asking" || state === "merging";

const tell = (landing: Landing, text: string) => ({ tell: text, told: landing.told + 1 });
export const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const stop = (landing: Landing, reason: string, details = ""): Landing => ({
	...landing,
	state: "stopped",
	reason,
	...tell(landing, `${nameOf(landing)} stopped: ${reason}${details}`),
});
const merged = (landing: Landing): Landing => ({
	...landing,
	state: "merged",
	reason: "",
	...tell(landing, `${nameOf(landing)} is merged.`),
});

/** What an open pull request must be at any time, or why it stops. */
function ended(landing: Landing, pull: Pull): Landing | undefined {
	if (pull.state === "merged") return merged(landing);
	if (pull.state === "closed") return stop(landing, "the pull request was closed.");
	if (pull.base !== landing.base) return stop(landing, `its base changed from ${landing.base} to ${pull.base}.`);
	if (pull.fork) return stop(landing, "it comes from a fork.");
	if (pull.draft) return stop(landing, "it is a draft. Mark it ready, then hand it over again.");
	return undefined;
}

/** The landing after one step; the same object when it waits. */
export function step(landing: Landing, world: World): Promise<Landing> {
	switch (landing.state) {
		case "checking":
			return checking(landing, world);
		case "asking":
			return asking(landing, world);
		case "merging":
			return merging(landing, world);
		default:
			return Promise.resolve(landing);
	}
}

const waiting = (landing: Landing, reason: string): Landing =>
	landing.reason === reason ? landing : { ...landing, reason };

const names = (checks: readonly Check[], result: Check["result"]) => [
	...new Set(checks.filter((check) => check.result === result).map(({ name }) => name)),
];

async function checking(from: Landing, world: World): Promise<Landing> {
	const { forge, now, settings } = world;
	const pull = await forge.pull(from.pr);
	const end = ended(from, pull);
	if (end !== undefined) return end;
	if (settings === undefined) return stop(from, "its merge desk is gone.");
	let landing = from;
	if (pull.head !== from.head) {
		const own = from.updating === from.head && (await forge.isUpdate(pull.head, from.head, from.base));
		const carry = (commit: string) => (own && commit === from.head ? pull.head : "");
		landing = {
			...from,
			head: pull.head,
			reviewed: carry(from.reviewed),
			approved: carry(from.approved),
			updating: "",
			missingSince: 0,
		};
	}
	if (pull.mergeable === null) return waiting(landing, "Waiting for the forge to check for conflicts");
	if (!pull.mergeable) {
		return stop(landing, `it conflicts with ${landing.base}. Resolve the conflict, then hand it over again.`);
	}
	if (await forge.behind(landing.base, landing.head)) {
		if (landing.updating === landing.head && now - landing.updatingAt < UPDATE_RETRY_MS) return landing;
		const updating = {
			...landing,
			updating: landing.head,
			updatingAt: now,
			reason: `Adding the latest ${landing.base}`,
		};
		// Stored first: after a crash, the new commit is still known as ttm's own.
		await world.save(updating);
		try {
			await forge.update(landing.pr, landing.head);
		} catch (error) {
			// Someone may have pushed meanwhile: the next step looks at that commit.
			if ((await forge.pull(landing.pr)).head === landing.head) {
				return stop(updating, `the latest ${landing.base} could not be added: ${textOf(error)}`);
			}
		}
		return updating;
	}
	let checks: readonly Check[];
	if (settings.test === "") checks = await forge.checks(landing.head);
	else {
		const result = await world.test(landing, settings.test);
		if (result === undefined) return waiting(landing, "Running the local tests");
		if (!result.passed) {
			const end = result.output === "" ? "" : `\n\nThe end of their output:\n\n${result.output}`;
			return stop(landing, result.why, `${end}\n\nHand it over again to run them again.`);
		}
		checks = [{ name: LOCAL_TESTS, result: "passed" }];
	}
	const failed = names(checks, "failed");
	if (failed.length > 0) {
		return stop(landing, `these checks failed: ${failed.join(", ")}. Fix them, then hand it over again.`);
	}
	if (landing.reviewed !== landing.head) {
		const reason = `Needs a review of ${landing.head}`;
		if (landing.reason === reason) return landing;
		return {
			...landing,
			reason,
			...tell(
				landing,
				`${nameOf(landing)} needs an independent review of commit ${landing.head}. Start a new subagent that did not write the change. It checks the change against its ticket and the repo's standards, then calls ttm's review tool for that commit.`,
			),
		};
	}
	const pending = names(checks, "pending");
	if (pending.length > 0) return waiting({ ...landing, missingSince: 0 }, `Waiting for ${pending.join(", ")}`);
	const passed = names(checks, "passed");
	const missing = settings.checks.filter((name) => !passed.includes(name));
	if (missing.length === 0 && passed.length === 0) missing.push(ANY_CHECK);
	// A skipped check has settled; one that is not there may still appear.
	if (missing.some((name) => !checks.some((check) => check.name === name))) {
		const since = landing.missingSince === 0 ? now : landing.missingSince;
		if (now - since < MISSING_MS) {
			return waiting(
				since === landing.missingSince ? landing : { ...landing, missingSince: since },
				`Waiting for ${missing.join(", ")} to start`,
			);
		}
	}
	if (world.busy) return waiting(landing, "Waiting for another pull request of this repo");
	if (landing.approved === landing.head && missing.every((name) => landing.accepted.includes(name)))
		return { ...landing, state: "merging", reason: "" };
	const files = await forge.files(landing.pr);
	const sensitive = files.filter((file) => settings.sensitive.some((pattern) => matchesGlob(file, pattern)));
	const asked = { ...landing, title: pull.title, url: pull.url, accepted: missing };
	return {
		...asked,
		state: "asking",
		reason: "Waiting for approval",
		request: await world.ask(asked, { passed, missing }, sensitive),
	};
}

async function asking(landing: Landing, world: World): Promise<Landing> {
	const again = { ...landing, state: "checking", reason: "", request: "", asks: landing.asks + 1 };
	const answer = await world.answer(landing.request);
	if (answer === "approved") return { ...again, approved: landing.head };
	if (answer === "declined") return { ...stop(again, "the merge was declined."), declined: 1 };
	if (answer === "expired") return again;
	if (answer !== "open") return stop(again, "the place its request was in is gone.");
	const pull = await world.forge.pull(landing.pr);
	return ended(again, pull) ?? (pull.head === landing.head ? landing : again);
}

/** The state is the stored intention: whatever happened before, the forge is read first. */
async function merging(landing: Landing, { forge }: World): Promise<Landing> {
	const pull = await forge.pull(landing.pr);
	const end = ended(landing, pull);
	if (end !== undefined) return end;
	if (pull.head !== landing.head) return { ...landing, state: "checking" };
	try {
		await forge.merge(landing.pr, landing.head);
	} catch (error) {
		// If this read fails too, the landing stays in merging and reads again.
		if ((await forge.pull(landing.pr)).state !== "merged") {
			return stop(landing, `the forge refused the merge: ${textOf(error)}`);
		}
	}
	return merged(landing);
}
