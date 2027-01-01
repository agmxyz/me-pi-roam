// The plugin on a real server: an agent hands over with its tool, another reviews, the owner answers in the Inbox.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	Request,
	RequestInbox,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type DeskId, DeskKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const HEAD = "a".repeat(40);
const { PATH } = process.env;

let t: TestServer;
let dir: string;
let owner: PagePerson;
let home: WorkspaceId;
let desk: DeskId;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "ttm-"));
	process.env.TTM_FAKE_GH = join(dir, "repo.json");
	process.env.TTM_POLL_MS = "100";
	process.env.PATH = `${join(ROOT, "test")}:${PATH}`;
	await writeFile(process.env.TTM_FAKE_GH, JSON.stringify({ state: "open", head: HEAD, calls: [] }));
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	const by = { kind: "person", person: owner.person } as const;
	await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const input = { folder: ids.folder(dir) };
		const pi = await things.pi({}, ctx);
		home = (await makeWorkspace(things, Project, { workspace: pi, name: "Home", input, by }, ctx)).workspace;
		const settings = { checks: ["test"], sensitive: ["src/**"], test: "" };
		const made = { workspace: home, name: "Desk", input: { repo: "github.com/o/r", settings }, by };
		desk = (await makeThing(things, DeskKind, made, ctx)).thing;
	}, context);
});
afterEach(async () => {
	process.env.PATH = PATH;
	for (const name of ["GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0"]) delete process.env[name];
	await t?.close(context);
	await rm(dir, { recursive: true, force: true });
});

const as = async <T>(who: PiRoamPrincipal, work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	(await t.client(who, context)).root(work, context);
const calls = async () => JSON.parse(await readFile(join(dir, "repo.json"), "utf8")).calls as string[];

async function eventually<T>(what: string, read: () => Promise<T | undefined>): Promise<T> {
	for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) {
		const value = await read();
		if (value !== undefined) return value;
	}
	throw new Error(`timed out: ${what}`);
}

const landing = () =>
	as(owner, async (ctx) => {
		const read = withTicks(await ctx.get(DeskKind.contract, { workspace: home, thing: desk }), "read")!;
		return read.landings.value[0];
	});
const reaches = (state: string, reason = "") =>
	eventually(`${state} ${reason}`, async () => {
		const now = await landing();
		return now?.state === state && now.reason.includes(reason) ? now : undefined;
	});
const cards = () =>
	as(owner, async (ctx) => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx)).rows);

/** Runs one script as the main agent of a new session; the session and what it saw. */
async function mainAgent(code: string): Promise<{ session: SessionId; seen: string }> {
	const script = [callAnswer("codemode", { code }), "Done."];
	const provider = await testModelProvider(t, { workspace: home, by: owner, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const by = { kind: "person", person: owner.person } as const;
	const session = await t.host.root(async (ctx) => {
		const args = { workspace: home, name: "Delivery", input: { model }, by };
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, args, ctx)).workspace);
	}, context);
	const seen = await as(owner, async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent", ctx))).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		const main = (await until(agent.main, (key) => key !== null, within("its conversation", ctx)))!;
		const feed = await ctx.get(AgentConversation, { session, conversation: main });
		await withTicks(feed, "send")!.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
		const read = withTicks(feed, "read")!;
		await until(read.view, (view) => JSON.stringify(view)?.includes('"Done."') === true, within("Done.", ctx));
		return JSON.stringify((await read.entries({ limit: 50, order: "ascending" }, ctx)).items);
	});
	return { session, seen };
}

const HAND_OVER = () => `return await tools.agmxyz__ttm__desk__hand_over({ desk: "${desk}", pr: 1 });`;
const review = (session: SessionId, conversation: string, head = HEAD, pass = true) =>
	as({ kind: "worker", session }, async (ctx) => {
		const held = withTicks(await ctx.get(DeskKind.contract, { workspace: session, thing: desk }), "write")!;
		await held.review({ pr: 1, head, pass, findings: "Looks right.", conversation }, ctx);
	});

it("merges once after a hand over, a review by another agent and the owner's yes, over a restart", async () => {
	const { session } = await mainAgent(HAND_OVER());
	await reaches("checking", "Needs a review");
	await assert.rejects(review(session, "1"), /may not review it/);
	assert.deepEqual(await cards(), []);
	await review(session, "2");
	await reaches("asking");
	const [card] = await cards();
	t = await t.restart(context);
	await sleep(500);
	assert.equal((await cards()).length, 1);
	await as(owner, async (ctx) =>
		(await ctx.get(Request, { request: card!.request })).answer!({ answer: { approve: true } }, ctx),
	);
	await reaches("merged");
	await sleep(500);
	assert.deepEqual(await calls(), [`merge ${HEAD}`]);
});

it("merges nothing once declined, and only a person may ask again", async () => {
	const { session } = await mainAgent(HAND_OVER());
	await review(session, "2");
	await reaches("asking");
	const [card] = await cards();
	await as(owner, async (ctx) => (await ctx.get(Request, { request: card!.request })).decline!({}, ctx));
	await reaches("stopped", "declined");
	const { seen } = await mainAgent(HAND_OVER());
	assert.match(seen, /only a person may ask again/);
	await as(owner, async (ctx) => {
		const held = withTicks(await ctx.get(DeskKind.contract, { workspace: home, thing: desk }), "edit")!;
		await held.askAgain({ pr: 1 }, ctx);
	});
	await reaches("asking");
	assert.deepEqual(await calls(), []);
});

it("keeps its card when the session that handed over is archived", async () => {
	const { session } = await mainAgent(HAND_OVER());
	await review(session, "2");
	await reaches("asking");
	const [card] = await cards();
	await as(owner, async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: home }), "move")!.archiveWorkspace(
			{ workspace: session, archived: true },
			ctx,
		),
	);
	await sleep(500);
	assert.deepEqual(
		(await cards()).map(({ request }) => request),
		[card!.request],
	);
	await as(owner, async (ctx) =>
		(await ctx.get(Request, { request: card!.request })).answer!({ answer: { approve: true } }, ctx),
	);
	await reaches("merged");
});

/** Gives the desk `command`, and its repo on the forge one commit with a file; answers the commit. */
async function testedBy(command: string): Promise<string> {
	const origin = join(dir, "origin");
	const git = (...args: string[]) => execFileSync("git", args, { cwd: origin, encoding: "utf8" }).trim();
	await mkdir(origin);
	git("init", "--quiet");
	await writeFile(join(origin, "a.txt"), "from the commit");
	git("add", ".");
	git("-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "--quiet", "-m", "Add a");
	const head = git("rev-parse", "HEAD");
	process.env.GIT_CONFIG_COUNT = "1";
	process.env.GIT_CONFIG_KEY_0 = `url.file://${origin}.insteadOf`;
	process.env.GIT_CONFIG_VALUE_0 = "https://github.com/o/r.git";
	await writeFile(join(dir, "repo.json"), JSON.stringify({ state: "open", head, calls: [], checksUnread: true }));
	await as(owner, async (ctx) => {
		const held = withTicks(await ctx.get(DeskKind.contract, { workspace: home, thing: desk }), "edit")!;
		await assert.rejects(held.setSettings({ checks: ["test"], sensitive: [], test: command }, ctx), /not both/);
		await held.setSettings({ checks: [], sensitive: [], test: command }, ctx);
	});
	return head;
}

it("tests the commit in a checkout of its own, again after a restart, and once it passed never again", async () => {
	const ran = join(dir, "ran");
	const go = join(dir, "go");
	const head = await testedBy(
		`echo "$(pwd) $(git rev-parse HEAD) $(cat a.txt)" >> ${ran}; until [ -e ${go} ]; do sleep 0.05; done`,
	);
	const runs = async () => (existsSync(ran) ? (await readFile(ran, "utf8")).trim().split("\n") : []);
	const { session } = await mainAgent(HAND_OVER());
	await reaches("checking", "Running the local tests");
	await eventually("the first run", async () => (await runs()).length === 1 || undefined);
	t = await t.restart(context);
	await eventually("the second run", async () => (await runs()).length === 2 || undefined);
	assert.deepEqual(await cards(), []);
	await writeFile(go, "");
	await reaches("checking", "Needs a review");
	await review(session, "2", head);
	await reaches("asking");
	const [card] = await cards();
	const { input } = await as(owner, async (ctx) =>
		(await ctx.get(Request, { request: card!.request })).read!({}, ctx),
	);
	const { passed, missing } = input as { passed: string[]; missing: string[] };
	assert.deepEqual({ passed, missing }, { passed: ["local tests"], missing: [] });
	t = await t.restart(context);
	await as(owner, async (ctx) =>
		(await ctx.get(Request, { request: card!.request })).answer!({ answer: { approve: true } }, ctx),
	);
	await reaches("merged");
	const all = await runs();
	assert.equal(all.length, 2);
	for (const line of all) {
		assert.ok(line.endsWith(` ${head} from the commit`), line);
		assert.ok(!existsSync(line.slice(0, line.indexOf(` ${head}`))), "its checkout is gone");
	}
});

it("tells the session how the test command failed; agents read the command but can't change it", async () => {
	await testedBy("echo 1 is not 2; exit 3");
	const { session, seen } = await mainAgent(
		`await tools.agmxyz__ttm__desk__hand_over({ desk: "${desk}", pr: 1 }); return await tools.agmxyz__ttm__desk__read({ desk: "${desk}" });`,
	);
	assert.match(seen, /echo 1 is not 2; exit 3/);
	await as({ kind: "worker", session }, async (ctx) => {
		const held = await ctx.get(DeskKind.contract, { workspace: session, thing: desk });
		assert.equal(withTicks(held, "edit"), undefined);
	});
	await reaches("stopped", "the local tests failed (ended with 3)");
	await eventually("the message", async () =>
		as(owner, async (ctx) => {
			const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
			const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent", ctx))).rows;
			const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
			const feed = await ctx.get(AgentConversation, { session, conversation: agent.main.value! });
			const { items } = await withTicks(feed, "read")!.entries({ limit: 50, order: "ascending" }, ctx);
			return /The end of their output:[^"]*1 is not 2/.test(JSON.stringify(items)) || undefined;
		}),
	);
});
