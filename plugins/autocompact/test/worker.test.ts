import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import {
	builtInPlugin,
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-roam/v1/worker";
import { HarnessSettings, HeldThings } from "@earendil-works/pi-roam/v1/worker/harness";
import { AutocompactKind } from "../contract.ts";
import { modelsFile, pluginCopy } from "./plugin-copy.ts";

let plugin: Awaited<ReturnType<typeof pluginCopy>>;
let t: TestServer;
let h: TestHarness;
before(async () => {
	plugin = await pluginCopy();
	t = await testServer({ plugins: [plugin.dir, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [plugin.dir, builtInPlugin("providers"), builtInPlugin("mentions")] }, context);
});
after(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await plugin?.remove();
	}
});

async function reservesBecome(expected: readonly number[]) {
	const settings = await h.host.registry(HarnessSettings, context);
	const reserves = (overrides: object | undefined) =>
		Object.values(overrides ?? {}).map(({ reserveTokens }: { reserveTokens: number }) => reserveTokens);
	const { compaction } = await until(
		settings,
		(value) => String(reserves(value.compaction?.modelOverrides)) === String(expected),
		within("the compaction overrides", context),
	);
	return Object.keys(compaction?.modelOverrides ?? {});
}

const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	t.host.root(work, context, { principal: await owner(t, context) });

const writeModels = (windows: Record<string, number>) => writeFile(join(t.dataDir, "models.json"), modelsFile(windows));

it("follows the models the session's agents hold, keyed as the harness names them", async () => {
	await reservesBecome([]);
	await writeModels({ large: 1_000_000, small: 200_000 });
	const [key] = await reservesBecome([500_000]);
	const held = await h.host.registry(HeldThings, context);
	const providers = [...held.value!.things.values()].flat().map(({ thing }) => `${thing}/large`);
	assert.ok(providers.includes(key!), key);

	await writeModels({ large: 1_000_000, larger: 2_000_000, small: 200_000 });
	await reservesBecome([500_000, 1_000_000]);

	await h.restart(context);
	let atFirstRequest: number | undefined;
	h.respond([
		async () => {
			const { compaction } = (await h.host.registry(HarnessSettings, context)).value;
			atFirstRequest = Object.keys(compaction?.modelOverrides ?? {}).length;
			return fauxAssistantMessage([fauxText("ok")]);
		},
	]);
	assert.equal((await h.ask("hi", context)).status, "done");
	assert.equal(atFirstRequest, 2, "a new worker's first request already has the overrides");

	await asOwner(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: h.workspace });
		await until(pi.state, () => pi.makeThing !== undefined, within("Make in the session", ctx));
		const { thing } = await pi.makeThing!({ kind: AutocompactKind.name, name: "Later", input: { percent: 60 } }, ctx);
		await reservesBecome([300_000, 600_000]);
		const held = await ctx.get(AutocompactKind.contract, { workspace: h.workspace, thing });
		await until(held.state, () => withTicks(held, "edit") !== undefined, within("Edit", ctx));
		await withTicks(held, "edit")!.setPercent({ percent: 20 }, ctx);
		await reservesBecome([700_000, 1_400_000]);
		await pi.removeThing!({ thing }, ctx);
		await reservesBecome([500_000, 1_000_000]);
		const [seeded] = [...(await h.host.registry(HeldThings, context)).value!.things.get(AutocompactKind.name)!];
		await pi.hideThing!({ thing: seeded!.thing, shown: false }, ctx);
		await reservesBecome([]);
		await pi.hideThing!({ thing: seeded!.thing, shown: true }, ctx);
		await reservesBecome([500_000, 1_000_000]);
	});

	await writeFile(join(t.dataDir, "models.json"), JSON.stringify({ providers: {} }));
	await reservesBecome([]);
	assert.deepEqual(h.errors, []);
});
