import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { type Ctx, BACKGROUND_CONTEXT as context, sessionOf, until } from "@earendil-works/pi-roam/v1";
import { type ModelId, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { DESKTOP, type OpenedPage, openPage, owner, within } from "@earendil-works/pi-roam/v1/testing";
import { fakeModel } from "./fake-model.ts";
import { modelsFile, pluginCopy } from "./plugin-copy.ts";

let plugin: Awaited<ReturnType<typeof pluginCopy>>;
let page: OpenedPage;
let model: Awaited<ReturnType<typeof fakeModel>>;
before(async () => {
	model = await fakeModel(450_000);
	plugin = await pluginCopy();
	page = await openPage(
		{ plugins: [plugin.dir], as: owner, viewport: DESKTOP, ownServer: "its models come from a models.json" },
		context,
	);
	await writeFile(
		join(page.server.dataDir, "models.json"),
		modelsFile({ large: 1_000_000, small: 200_000 }, model.url),
	);
});
after(async () => {
	try {
		await page?.close(context);
	} finally {
		model?.close();
		await plugin?.remove();
	}
});

async function sessionOn(model: string, ctx: Ctx) {
	const things = await ctx.get(Things, {});
	const pi = await things.pi({}, ctx);
	const by = { kind: "person", person: page.as.person } as const;
	const make = (input: object) =>
		makeWorkspace(things, SessionWorkspace, { workspace: pi, name: model, input, by }, ctx);
	const { workspace } = await make({ model: null });
	const models = await ctx.get(SessionModels, { workspace, agents: "own" });
	const [provider] = await until(models.providers, (providers) => providers.length > 0, within("the provider", ctx));
	const chosen = await make({ model: { provider: provider!, model: model as ModelId, thinking: "off" } });
	return { pi, session: sessionOf(chosen.workspace), workspace: chosen.workspace };
}

it("shows the compaction point beside the figures on a 1M model only", async () => {
	const large = await page.server.host.root((ctx) => sessionOn("large", ctx), context);
	await page.open(`/w/${large.pi}/${large.workspace}`);
	await page.browser.wait(`document.querySelector("[data-composer-figures]")`);
	await page.browser.wait(`document.querySelector("[data-autocompact]")`);
	assert.equal(await page.browser.text("[data-autocompact]"), "auto 40%");
	const mark = await page.browser.box("[data-autocompact]");
	const figures = await page.browser.box("[data-composer-figures]");
	assert.ok(mark.x >= figures.x + figures.width, "after the figures");
	const small = await page.server.host.root((ctx) => sessionOn("small", ctx), context);
	await page.open(`/w/${small.pi}/${small.workspace}`);
	await page.browser.wait(`document.querySelector('[data-figure="context"]')?.textContent.includes("200")`);
	assert.equal(await page.browser.evaluate(`document.querySelector("[data-autocompact]") === null`), true);
});

it("shows no compaction while a job is in progress, and one when the next starts", async () => {
	const { pi, workspace } = await page.server.host.root((ctx) => sessionOn("large", ctx), context);
	await page.open(`/w/${pi}/${workspace}`);
	await page.browser.wait(`document.querySelector("[data-autocompact]")`);
	await page.browser.evaluate(`{
		window.markers = [];
		const note = () => {
			const now = document.body.innerText.match(/Compacting context|Context compacted/)?.[0] ?? "";
			if (now !== (window.markers.at(-1) ?? "")) window.markers.push(now);
		};
		new MutationObserver(note).observe(document.body, { subtree: true, childList: true, characterData: true });
	}`);
	const say = async (text: string, answers: number) => {
		await page.browser.type("[data-composer] [contenteditable]", text);
		await page.browser.enter();
		await page.browser.wait(`document.body.innerText.split("all done").length - 1 >= ${answers}`);
	};
	await say("work 6 #1", 1);
	assert.equal(model.seen.requests, 7);
	assert.equal(model.seen.summaries, 0);
	assert.deepEqual(await page.browser.evaluate("window.markers"), [], "nothing flickers");
	await say("work 0 #2", 2);
	await page.browser.wait(`document.body.innerText.includes("Context compacted")`);
	assert.equal(model.seen.summaries, 1);
});

it("changes the percentage in Settings, and the mark follows", async () => {
	const { pi, workspace } = await page.server.host.root((ctx) => sessionOn("large", ctx), context);
	await page.open(`/w/${pi}/settings`);
	const row = `[...document.querySelectorAll("[data-things-row]")].find((row) => row.innerText.includes("Autocompact"))`;
	await page.browser.wait(row);
	await page.browser.evaluate(`${row}.click()`);
	const picker = "[data-autocompact-percent] button, button[data-autocompact-percent]";
	await page.browser.wait(`document.querySelector("${picker}")`);
	await page.browser.click(picker);
	await page.browser.wait(`document.querySelector('[data-pick-option="60"]')`);
	await page.browser.click('[data-pick-option="60"]');
	await page.browser.wait(`document.body.innerText.includes("run on to 70%")`);
	await page.open(`/w/${pi}/${workspace}`);
	await page.browser.wait(`document.querySelector("[data-autocompact]")?.innerText === "auto 60%"`);
});
