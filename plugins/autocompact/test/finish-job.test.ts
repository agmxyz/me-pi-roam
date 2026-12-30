import assert from "node:assert/strict";
import { it } from "node:test";
import { createModels, fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { createRegistry, defineExtension, defineTool, Harness, LiveDoc } from "@earendil-works/pi-durable";
import { MemoryStorage } from "@earendil-works/pi-durable/storage/memory";
import { BACKGROUND_CONTEXT as context, obj } from "@earendil-works/pi-roam/v1";
import { finishJobFirst } from "../finish-job.ts";

const TEXT = "word ".repeat(700);

/** A 10k window that compacts in the background from 3k and blocks at 6.5k; each step adds about 1.8k. */
async function harness(applies: boolean) {
	const faux = fauxProvider({ models: [{ id: "m", contextWindow: 10_000, maxTokens: 1000 }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const log: string[] = [];
	let steps = 0;
	faux.setResponses(
		Array.from({ length: 60 }, () => (request: unknown) => {
			if (JSON.stringify(request).includes("context summarization assistant")) {
				log.push("summary");
				return fauxAssistantMessage([fauxText("summary")]);
			}
			log.push("request");
			if (steps-- <= 0) return fauxAssistantMessage([fauxText("done")]);
			return fauxAssistantMessage([fauxText(TEXT), fauxToolCall("work", {})], { stopReason: "toolUse" });
		}),
	);
	const registry = createRegistry();
	const work = defineTool({
		name: "work",
		description: "Works",
		parameters: obj({}),
		execute: async () => ({ output: [{ type: "text", text: TEXT }] }),
	});
	registry.install(defineExtension({ name: "work", tools: [work] }));
	registry.install(finishJobFirst(() => applies));
	const reports: unknown[] = [];
	const h = await Harness.open(
		new MemoryStorage(),
		{
			models,
			registry,
			settings: () => ({ compaction: { reserveTokens: 3500, backgroundTokens: 3500, keepRecentTokens: 200 } }),
			onReport: (report) => reports.push(report),
		},
		context,
	);
	h.resume();
	const conversation = await h.root(context);
	await conversation.configure({ model: { provider: faux.provider.id, modelId: "m" } }, context);
	let asked = 0;
	const idle = async () => {
		while ((await h.snapshot(LiveDoc, conversation.id, context))?.compactions !== undefined)
			await new Promise((resolve) => setTimeout(resolve, 5));
	};
	return {
		log,
		reports,
		idle,
		job: async (length: number) => {
			steps = length;
			log.length = 0;
			const sent = await conversation.submit({ type: "input", content: "go", requestId: `job-${asked++}` }, context);
			await sent.wait(context);
			await idle();
			return log.filter((entry) => entry === "summary").length;
		},
		compact: async () => {
			log.length = 0;
			await conversation.compact(undefined, context);
			await idle();
			return log.filter((entry) => entry === "summary").length;
		},
		close: () => h.close(context),
	};
}

it("lets a job finish, then compacts when the next one starts", async () => {
	const h = await harness(true);
	assert.equal(await h.job(3), 0, "the job ends past the background point without a summary");
	assert.equal(await h.job(0), 1, "the next job starts with one");
	assert.deepEqual(h.reports, []);
	await h.close();
});

it("compacts a job that reaches the blocking point", async () => {
	const h = await harness(true);
	assert.ok((await h.job(8)) >= 1);
	assert.deepEqual(h.reports, []);
	await h.close();
});

it("leaves /compact and other models alone", async () => {
	const own = await harness(true);
	assert.equal(await own.job(3), 0);
	assert.equal(await own.compact(), 1, "/compact");
	await own.close();
	const other = await harness(false);
	assert.ok((await other.job(3)) >= 1, "another model compacts mid-job, as without the plugin");
	await other.close();
});
