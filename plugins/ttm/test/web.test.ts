import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { DESKTOP, ids, type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { type DeskId, DeskKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
let page: OpenedPage;
let dir: string;
let pi: WorkspaceId;
let home: WorkspaceId;
let desk: DeskId;

before(async () => {
	dir = await mkdtemp(join(tmpdir(), "ttm-web-"));
	page = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP, ownServer: "its own desk" }, context);
	await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: page.as.person } as const;
		pi = await things.pi({}, ctx);
		const input = { folder: ids.folder(dir) };
		home = (await makeWorkspace(things, Project, { workspace: pi, name: "Home", input, by }, ctx)).workspace;
		const settings = { checks: ["test"], sensitive: [], test: "" };
		const made = { workspace: home, name: "Our desk", input: { repo: "github.com/o/r", settings }, by };
		desk = (await makeThing(things, DeskKind, made, ctx)).thing;
	}, context);
});
after(async () => {
	await page?.close(context);
	await rm(dir, { recursive: true, force: true });
});

it("shows a desk, and saves its settings", async () => {
	await page.open(`/w/${pi}/${home}/t/${desk}`);
	await page.browser.wait(`document.body.innerText.includes("No pull request has been handed over yet.")`);
	await page.open(`/w/${pi}/${home}/t/${desk}/settings`);
	await page.browser.wait(`document.querySelector('[data-ttm="sensitive"]')`);
	await page.browser.type('[data-ttm="sensitive"]', ".github/**");
	await page.browser.evaluate(
		`[...document.querySelectorAll("button")].find((button) => button.innerText === "Save").click()`,
	);
	await page.browser.wait(`![...document.querySelectorAll("button")].some((button) => button.innerText === "Save")`);
	await page.browser.reload();
	await page.browser.wait(`document.querySelector('[data-ttm="sensitive"]')?.value === ".github/**"`);
	assert.equal(await page.browser.evaluate(`document.querySelector('[data-ttm="checks"]').value`), "test");
});

it("takes a test command in place of the expected checks, not beside them", async () => {
	await page.browser.type('[data-ttm="test"]', "npm test");
	await page.browser.wait(`document.body.innerText.includes("Give a test command or expected checks, not both.")`);
	const save = `[...document.querySelectorAll("button")].find((button) => button.innerText === "Save")`;
	assert.equal(await page.browser.evaluate(`${save}.disabled`), true);
	await page.browser.evaluate(`(() => {
		document.querySelector('[data-ttm="checks"]').select();
		document.execCommand("delete");
	})()`);
	await page.browser.wait(`${save}?.disabled === false`);
	await page.browser.evaluate(`${save}.click()`);
	await page.browser.wait(`!${save}`);
	await page.browser.reload();
	await page.browser.wait(`document.querySelector('[data-ttm="test"]')?.value === "npm test"`);
	assert.equal(await page.browser.evaluate(`document.querySelector('[data-ttm="checks"]').value`), "");
});
