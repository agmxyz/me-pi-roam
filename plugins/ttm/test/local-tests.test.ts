import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { localTests, type TestResult } from "../local-tests.ts";

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "ttm-local-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const checkOut = async (to: string) => {
	await mkdir(to);
};
async function resultOf(tests: ReturnType<typeof localTests>, command: string): Promise<TestResult> {
	for (const end = Date.now() + 10_000; Date.now() < end; await sleep(20)) {
		const result = tests.result("o/r #1", "a", command, checkOut);
		if (result !== undefined) return result;
	}
	throw new Error("timed out");
}

it("ends a command that takes too long, with the processes it started", async () => {
	const tests = localTests(join(dir, "tests"), 1000);
	const result = await resultOf(tests, `(sleep 2; touch ${join(dir, "late")}) & echo started; sleep 60`);
	assert.deepEqual(result, {
		passed: false,
		why: "the local tests took longer than 15 minutes.",
		output: "started",
	});
	await sleep(1500);
	assert.deepEqual(await readdir(dir), ["tests"]);
	assert.deepEqual(await readdir(join(dir, "tests")), []);
});

it("answers once the command ends, whatever it left running, with the end of a long output", async () => {
	const tests = localTests(join(dir, "tests"));
	const result = await resultOf(tests, "sleep 60 & seq 1 100000; echo last; exit 1");
	assert.ok(!result.passed && result.output.endsWith("100000\nlast") && result.output.length <= 6000);
});

it("says why a commit could not be checked out", async () => {
	const tests = localTests(join(dir, "tests"));
	const refuse = () => Promise.reject(new Error("no such commit"));
	tests.result("o/r #1", "a", "true", refuse);
	await sleep(200);
	assert.deepEqual(tests.result("o/r #1", "a", "true", refuse), {
		passed: false,
		why: "the local tests could not run: no such commit",
		output: "",
	});
});

it("ends its run when the landing moves to another commit, and every run when it closes", async () => {
	const tests = localTests(join(dir, "tests"));
	const late = (name: string) => `sleep 1; touch ${join(dir, name)}`;
	tests.result("o/r #1", "a", late("old"), checkOut);
	await sleep(300);
	tests.result("o/r #1", "b", late("new"), checkOut);
	await sleep(300);
	await tests.close();
	assert.deepEqual(await readdir(join(dir, "tests")), []);
	await sleep(1200);
	assert.deepEqual(await readdir(dir), ["tests"]);
});
