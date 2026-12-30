import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { type Ctx, BACKGROUND_CONTEXT as context, sessionOf, until } from "@earendil-works/pi-roam/v1";
import { type ModelId, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { DESKTOP, type OpenedPage, openPage, owner, within } from "@earendil-works/pi-roam/v1/testing";
import { modelsFile, pluginCopy } from "./plugin-copy.ts";

let plugin: Awaited<ReturnType<typeof pluginCopy>>;
let page: OpenedPage;
before(async () => {
	plugin = await pluginCopy();
	page = await openPage(
		{ plugins: [plugin.dir], as: owner, viewport: DESKTOP, ownServer: "its models come from a models.json" },
		context,
	);
	await writeFile(join(page.server.dataDir, "models.json"), modelsFile({ large: 1_000_000, small: 200_000 }));
});
after(async () => {
	try {
		await page?.close(context);
	} finally {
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
