import { join } from "node:path";
import {
	arr,
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	invalid,
	obj,
	type PiRoamPrincipal,
	type RequestId,
	reportError,
	type SessionId,
	sleep,
	str,
	ThingPlace,
} from "@earendil-works/pi-roam/v1";
import {
	RequestOutcomeOf,
	raiseAsServer,
	ServerRuntime,
	serveRequestTypes,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { DeskId, DeskKind, decidesTwice, MergeApproval, nameOf, Settings } from "./contract.ts";
import { forgeOf } from "./forge.ts";
import { type Answer, active, type Checks, type Landing, step } from "./landing.ts";
import { localTests } from "./local-tests.ts";
import { ttmPlugin } from "./plugin.ts";
import { Store, serveStore } from "./store.ts";

const RepoOf = ttmPlugin.thingValue(DeskKind, "repo", { version: 1, schema: str(), empty: "" });
const WarningsOf = ttmPlugin.thingValue(DeskKind, "settings", {
	version: 1,
	schema: obj({ checks: arr(str()), sensitive: arr(str()) }),
	empty: { checks: [], sensitive: [] },
});
const TestOf = ttmPlugin.thingValue(DeskKind, "test", { version: 1, schema: str(), empty: "" });
/** A desk's settings for the loop, which holds no thing; none once the desk is gone. */
const DeskSettings = ttmPlugin.local("desk-settings", {
	version: 2,
	params: { desk: DeskId },
	members: { repo: str(), settings: Settings },
});
/** The variable is for tests. */
const POLL_MS = Number(process.env.TTM_POLL_MS ?? 10_000);
const LANDINGS_SHOWN = 100;

const settingsOf = ([lists, test]: readonly [Omit<Settings, "test">, string]): Settings => ({ ...lists, test });
const checked = (settings: Settings) => {
	if (decidesTwice(settings)) {
		throw invalid("args", "ttm: a desk has a test command or a list of expected checks, not both");
	}
	return settings;
};
const viewOf = ({ pr, title, url, state, reason, head }: Landing) => ({ pr, title, url, state, reason, head });

export default defineFacet((host, self) => {
	serveRequestTypes(self, [MergeApproval]);
	serveStore(host);
	host.serve(DeskSettings, ({ desk }, self) => ({
		repo: RepoOf.at(self, desk).value,
		settings: self.derive([WarningsOf.at(self, desk).value, TestOf.at(self, desk).value], settingsOf),
	}));

	thingServer(host, DeskKind, {
		values: [RepoOf, WarningsOf, TestOf],
		implement: ({ thing, caller, self }) => {
			const repo = RepoOf.at(self, thing);
			const warnings = WarningsOf.at(self, thing);
			const test = TestOf.at(self, thing);
			const store = self.get(Store, {});
			const runtime = self.registry(ServerRuntime);
			const rows = self.liveQuery(store.landings.ofDesk, { desk: thing }, { first: LANDINGS_SHOWN });
			const find = async (pr: number, ctx: Ctx<PiRoamPrincipal>) =>
				(await store.all({}, ctx)).find(({ landing }) => landing.repo === repo.value.value && landing.pr === pr);
			const put = async (version: number, landing: Landing, ctx: Ctx<PiRoamPrincipal>) => {
				if (!(await store.put({ version, landing }, ctx))) {
					throw invalid("args", `ttm: #${landing.pr} changed meanwhile; read the desk and try again`);
				}
			};
			return {
				repo: () => repo.value,
				settings: () => self.derive([warnings.value, test.value], settingsOf),
				landings: () => self.derive([rows], ([{ rows: now }]) => now.map(({ landing }) => viewOf(landing))),
				handOver: async ({ pr, conversation }, ctx) => {
					if (caller.kind !== "agent") throw invalid("args", "ttm: only a session's agent hands over");
					const found = await find(pr, ctx);
					const old = found?.landing;
					if (old !== undefined && active(old)) {
						throw invalid("args", `ttm: #${pr} was handed over already (${old.state}: ${old.reason})`);
					}
					const pull = await forgeOf(repo.value.value, runtime.value.cacheDir).pull(pr);
					if (pull.state !== "open") throw invalid("args", `ttm: #${pr} is ${pull.state}`);
					const same = old !== undefined && old.head === pull.head && old.base === pull.base;
					if (same && old.declined === 1) {
						throw invalid("args", `ttm: a person declined this commit of #${pr}; only a person may ask again`);
					}
					const landing: Landing = {
						repo: repo.value.value,
						pr,
						desk: thing,
						session: caller.session,
						conversation,
						state: "checking",
						reason: "",
						declined: 0,
						title: pull.title,
						url: pull.url,
						base: pull.base,
						head: pull.head,
						reviewed: same ? old.reviewed : "",
						review: same ? old.review : "",
						approved: "",
						accepted: [],
						request: "",
						asks: (old?.asks ?? 0) + 1,
						updating: "",
						updatingAt: 0,
						missingSince: 0,
						tell: "",
						told: old?.told ?? 0,
					};
					await put(found?.version ?? 0, landing, ctx);
					return viewOf(landing);
				},
				review: async ({ pr, head, pass, findings, conversation }, ctx) => {
					const found = await find(pr, ctx);
					if (found === undefined || found.landing.state !== "checking") {
						throw invalid("args", `ttm: #${pr} is not waiting for a review`);
					}
					const { version, landing } = found;
					if (caller.kind !== "agent" || caller.session !== landing.session) {
						throw invalid("args", "ttm: the session that handed it over has it reviewed");
					}
					if (conversation === landing.conversation) {
						throw invalid("args", "ttm: the agent that handed it over may not review it; start a new subagent");
					}
					if (landing.head !== head) {
						throw invalid("args", `ttm: #${pr} is at ${landing.head} now; review that commit`);
					}
					await put(
						version,
						pass
							? { ...landing, reviewed: head, review: findings.slice(0, 1000) || "no findings", reason: "" }
							: {
									...landing,
									state: "stopped",
									reason: "the review has findings.",
									tell: `${nameOf(landing)} stopped: the review has findings. Fix them, then hand it over again.\n\n${findings}`,
									told: landing.told + 1,
								},
						ctx,
					);
					return null;
				},
				setSettings: async (next, ctx) => {
					const { test: command, ...lists } = checked(next);
					const write = [() => warnings.update(() => lists, ctx), () => test.update(() => command, ctx)];
					// What is emptied goes first: the desk never has both a command and expected checks.
					for (const one of command === "" ? write.reverse() : write) await one();
					return null;
				},
				askAgain: async ({ pr }, ctx) => {
					const found = await find(pr, ctx);
					if (found?.landing.declined !== 1) throw invalid("args", `ttm: #${pr} was not declined`);
					await put(
						found.version,
						{ ...found.landing, state: "checking", reason: "", declined: 0, tell: "" },
						ctx,
					);
					return null;
				},
			};
		},
		making: async ({ thing, input }, ctx) => {
			await RepoOf.start(thing, input.repo, ctx);
			const { test, ...lists } = checked(input.settings);
			await WarningsOf.start(thing, lists, ctx);
			await TestOf.start(thing, test, ctx);
		},
	});

	contribute(host, ttmPlugin.id("landings-run"), (self) => {
		const store = self.get(Store, {});
		const things = self.get(Things, {});
		const runtime = self.registry(ServerRuntime);

		/** Where the desk lives, not where it was reached through: a request goes with the archive of its workspace. */
		const homeOf = async (desk: DeskId, root: Ctx<PiRoamPrincipal>) =>
			(await root.get(ThingPlace, { thing: desk })).workspace.value;
		const gone = async (session: SessionId, ctx: Context) =>
			(await things.archivedOf({ workspaces: [session] }, ctx))[0]?.archived !== false;

		const askAsServer = async (
			landing: Landing,
			sensitive: readonly string[],
			{ passed, missing }: Checks,
			root: Ctx<PiRoamPrincipal>,
		) =>
			(
				await raiseAsServer(
					things,
					MergeApproval,
					{
						workspace: await homeOf(landing.desk, root),
						input: {
							repo: landing.repo,
							pr: landing.pr,
							title: landing.title,
							url: landing.url,
							base: landing.base,
							head: landing.head,
							passed: [...passed],
							missing: [...missing],
							review: landing.review,
							sensitive: [...sensitive],
						},
						why: `${nameOf(landing)} is ready to merge`,
						by: { kind: "plugin", plugin: ttmPlugin.name },
						key: `${landing.repo}#${landing.pr}:${landing.head}:${landing.asks}`,
					},
					root,
				)
			).request;

		const advance = async (
			row: { version: number; landing: Landing },
			busy: boolean,
			tests: ReturnType<typeof localTests>,
			ctx: Context,
		) => {
			let { version } = row;
			const save = async (landing: Landing) => {
				if (!(await store.put({ version, landing }, ctx))) throw new Changed();
				version += 1;
			};
			await runtime.value.host.root(async (root) => {
				const { repo, settings } = await root.get(DeskSettings, { desk: row.landing.desk });
				const forge = forgeOf(row.landing.repo, runtime.value.cacheDir);
				const next = await step(row.landing, {
					forge,
					// A desk that is gone reads as empty.
					settings: repo.value === "" ? undefined : settings.value,
					now: Date.now(),
					busy,
					save,
					test: async (landing, command) => {
						const { repo, pr, head } = landing;
						const pass = { repo, pr, head, command };
						if (await store.hasPassed(pass, ctx)) return { passed: true };
						const result = tests.result(nameOf(landing), head, command, (dir) => forge.checkOut(head, dir));
						if (result?.passed === true) await store.keepPass(pass, ctx);
						return result;
					},
					ask: (landing, checks, sensitive) => askAsServer(landing, sensitive, checks, root),
					answer: async (request): Promise<Answer> => {
						const { value } = (await root.get(RequestOutcomeOf, { request: request as RequestId })).outcome;
						if (value.kind === "open") return "open";
						if (value.kind === "resolved") {
							return (value.result as { approve: boolean }).approve ? "approved" : "declined";
						}
						return value.kind;
					},
				});
				if (next !== row.landing) await save(next);
				if (!active(next)) tests.stop(nameOf(next));
				if (next.tell === "") return;
				// An archived session hears nothing; the desk still shows why the landing stopped.
				if (await gone(next.session, root)) return save({ ...next, tell: "" });
				await (await root.get(SessionControl, { session: next.session })).send(
					{
						text: next.tell,
						author: { kind: "plugin", plugin: ttmPlugin.name, name: "ttm" },
						requestId: `ttm:${next.repo}#${next.pr}:${next.told}`,
						whenBusy: "followUp",
					},
					root,
				);
				await save({ ...next, tell: "" });
			}, ctx);
		};

		self.onLive(async (ctx) => {
			const tests = localTests(join(runtime.value.cacheDir, "ttm", "tests"));
			try {
				while (ctx.abortSignal?.aborted !== true) {
					const repos = Map.groupBy(await store.all({}, ctx), ({ landing }) => landing.repo);
					await Promise.all(
						[...repos.values()].map(async (rows) => {
							// One at a time in a repo: a merge moves the base under the next.
							for (const row of rows) {
								if (!active(row.landing)) tests.stop(nameOf(row.landing));
								if (!active(row.landing) && row.landing.tell === "") continue;
								const others = (await store.all({}, ctx)).filter(
									({ landing }) => landing.repo === row.landing.repo && landing.pr !== row.landing.pr,
								);
								const busy = others.some(
									({ landing }) => landing.state === "asking" || landing.state === "merging",
								);
								try {
									await advance(row, busy, tests, ctx);
								} catch (error) {
									if (ctx.abortSignal?.aborted === true || error instanceof Changed) continue;
									reportError(`ttm: ${nameOf(row.landing)}`, error, ctx);
								}
							}
						}),
					);
					await sleep(POLL_MS, ctx);
				}
			} finally {
				await tests.close();
			}
		});
	});
});

/** Someone else stored the landing meanwhile: the next round reads it again. */
class Changed extends Error {}
