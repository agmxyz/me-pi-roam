import assert from "node:assert/strict";
import { beforeEach, it } from "node:test";
import { type Answer, type Check, type Forge, type Landing, type Pull, step, type World } from "../landing.ts";

let pull: Pull;
let checks: Check[];
let behind: boolean;
let own: boolean;
let answer: Answer;
let busy: boolean;
let updateFails: boolean;
let expected: string[] | undefined;
let now: number;
let calls: string[];
let onMerge: () => void;
let landing: Landing;

beforeEach(() => {
	pull = {
		state: "open",
		draft: false,
		fork: false,
		mergeable: true,
		title: "T",
		url: "u",
		head: "a",
		base: "main",
	};
	checks = [{ name: "test", result: "passed" }];
	behind = false;
	own = false;
	answer = "open";
	busy = false;
	updateFails = false;
	expected = ["test"];
	now = 1_000;
	calls = [];
	onMerge = () => {
		pull = { ...pull, state: "merged" };
	};
	landing = {
		repo: "github.com/o/r",
		pr: 1,
		desk: "d" as Landing["desk"],
		session: "s" as Landing["session"],
		conversation: "1",
		state: "checking",
		reason: "",
		declined: 0,
		title: "T",
		url: "u",
		base: "main",
		head: "a",
		reviewed: "a",
		review: "fine",
		approved: "",
		accepted: [],
		request: "",
		asks: 1,
		updating: "",
		updatingAt: 0,
		missingSince: 0,
		tell: "",
		told: 0,
	};
});

const forge: Forge = {
	pull: async () => pull,
	behind: async () => behind,
	checks: async () => checks,
	files: async () => ["src/a.ts", ".github/workflows/ci.yml"],
	update: async (_pr, head) => {
		if (updateFails) throw new Error("protected branch");
		calls.push(`update ${head}`);
	},
	isUpdate: async () => own,
	merge: async (_pr, head) => {
		calls.push(`merge ${head}`);
		onMerge();
	},
};
/** Runs `steps` steps, storing what `save` was given as the server does. */
async function run(steps = 1) {
	for (let i = 0; i < steps; i++) {
		const world: World = {
			forge,
			settings: expected && { checks: expected, sensitive: [".github/**"] },
			now,
			busy,
			save: async (next) => {
				landing = next;
			},
			ask: async (_landing, { missing }, sensitive) => {
				calls.push(`ask ${[...missing, ...sensitive].join()}`);
				return "request";
			},
			answer: async () => answer,
		};
		landing = await step(landing, world);
	}
	return landing;
}

it("asks for a ready pull request, naming its sensitive files, and merges the approved commit", async () => {
	assert.equal((await run()).state, "asking");
	assert.equal((await run()).state, "asking");
	answer = "approved";
	assert.equal((await run(3)).state, "merged");
	assert.deepEqual(calls, ["ask .github/workflows/ci.yml", "merge a"]);
});

it("waits for every running check, also one nobody expects", async () => {
	for (const name of ["test", "eslint"]) {
		checks = [
			{ name: "test", result: "passed" },
			{ name, result: "pending" },
		];
		now += 60 * 60_000;
		assert.equal((await run()).reason, `Waiting for ${name}`);
	}
	assert.deepEqual(calls, []);
});

it("stops on a failed check that nobody named", async () => {
	checks.push({ name: "eslint", result: "failed" });
	assert.match((await run()).reason, /eslint/);
	assert.equal(landing.state, "stopped");
});

it("gives an expected check five minutes to appear, then asks with a warning", async () => {
	checks = [{ name: "lint", result: "passed" }];
	assert.equal((await run()).reason, "Waiting for test to start");
	now += 4 * 60_000;
	assert.equal((await run()).state, "checking");
	now += 2 * 60_000;
	assert.equal((await run()).state, "asking");
	assert.deepEqual(calls, ["ask test,.github/workflows/ci.yml"]);
});

it("asks at once about a skipped check", async () => {
	checks = [{ name: "test", result: "skipped" }];
	assert.equal((await run()).state, "asking");
	assert.match(calls[0]!, /^ask test,/);
});

it("warns that no check ran in a repo that expects none", async () => {
	expected = [];
	checks = [];
	await run();
	now += 6 * 60_000;
	assert.equal((await run()).state, "asking");
	assert.match(calls[0]!, /^ask any check at all,/);
});

it("asks again when its own update leaves a check missing that had passed", async () => {
	await run();
	answer = "approved";
	behind = true;
	await run(2);
	pull = { ...pull, head: "a2" };
	behind = false;
	own = true;
	checks = [{ name: "test", result: "skipped" }];
	assert.equal((await run()).state, "asking");
	assert.ok(!calls.includes("merge a2"));
});

it("merges nothing for a desk that is gone", async () => {
	expected = undefined;
	assert.equal((await run()).state, "stopped");
});

it("asks for a review once, and never merges without it", async () => {
	landing = { ...landing, reviewed: "" };
	assert.match((await run()).tell, /independent review of commit a/);
	landing = { ...landing, tell: "" };
	assert.equal((await run(3)).tell, "");
	assert.equal(landing.state, "checking");
	assert.deepEqual(calls, []);
});

it("drops the review and the approval at a new commit", async () => {
	landing = { ...landing, approved: "a" };
	pull = { ...pull, head: "b" };
	assert.match((await run(2)).reason, /Needs a review of b/);
	assert.deepEqual(calls, []);
});

it("keeps the approval over its own update of the base", async () => {
	await run();
	answer = "approved";
	behind = true;
	await run(2);
	assert.deepEqual(calls.slice(1), ["update a"]);
	pull = { ...pull, head: "a2" };
	behind = false;
	own = true;
	checks = [{ name: "test", result: "pending" }];
	assert.equal((await run()).state, "checking");
	checks = [{ name: "test", result: "passed" }];
	assert.equal((await run(2)).state, "merged");
	assert.deepEqual(calls.slice(1), ["update a", "merge a2"], "no second question");
});

it("stops when the base cannot be added", async () => {
	behind = true;
	updateFails = true;
	assert.match((await run()).reason, /could not be added: protected branch/);
	assert.equal(landing.state, "stopped");
});

it("does not keep the approval when the new commit is not its own", async () => {
	await run();
	answer = "approved";
	behind = true;
	await run(2);
	pull = { ...pull, head: "x" };
	behind = false;
	assert.match((await run()).reason, /Needs a review of x/);
	assert.ok(!calls.includes("merge x"));
});

it("goes back to checking when a commit arrives while it asks", async () => {
	await run();
	pull = { ...pull, head: "b" };
	assert.equal((await run()).state, "checking");
	assert.equal(landing.asks, 2, "the old card is not asked again");
});

it("stops when declined, and asks anew when the card expired", async () => {
	await run();
	answer = "expired";
	assert.equal((await run()).state, "checking");
	await run();
	answer = "declined";
	await run();
	assert.deepEqual([landing.state, landing.declined, landing.asks], ["stopped", 1, 3]);
});

it("waits while another pull request of the repo is asked about", async () => {
	busy = true;
	assert.equal((await run(2)).state, "checking");
	assert.deepEqual(calls, []);
});

it("does not merge again after a crash behind the merge", async () => {
	landing = { ...landing, state: "merging" };
	pull = { ...pull, state: "merged" };
	assert.equal((await run()).state, "merged");
	assert.deepEqual(calls, []);
});

it("believes the forge when a merge call failed", async () => {
	landing = { ...landing, state: "merging" };
	onMerge = () => {
		pull = { ...pull, state: "merged" };
		throw new Error("timeout");
	};
	assert.equal((await run()).state, "merged");
	landing = { ...landing, state: "merging" };
	pull = { ...pull, state: "open" };
	onMerge = () => {
		throw new Error("not allowed");
	};
	assert.match((await run()).reason, /refused the merge: not allowed/);
});

for (const [what, change] of [
	["closed", { state: "closed" }],
	["given another base", { base: "other" }],
	["from a fork", { fork: true }],
	["a draft", { draft: true }],
	["in conflict", { mergeable: false }],
] as const) {
	it(`stops a pull request that is ${what}`, async () => {
		pull = { ...pull, ...change };
		assert.equal((await run()).state, "stopped");
		assert.notEqual(landing.tell, "");
	});
}
