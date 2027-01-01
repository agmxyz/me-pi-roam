// Runs desks' test commands. What runs is known only here, so a restart of Pi Roam starts it again.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, open, rm } from "node:fs/promises";
import { join } from "node:path";
import { textOf } from "./landing.ts";
import { inLoginShell } from "./run.ts";

export type TestResult = { readonly passed: true } | { readonly passed: false; why: string; output: string };
type Run = {
	readonly head: string;
	readonly command: string;
	readonly abort: AbortController;
	readonly ended: Promise<void>;
	result?: TestResult;
};

const TIMEOUT_MINUTES = 15;
const OUTPUT_BYTES = 6000;

/** `dir` is this object's own: what a crash left there is removed before the first run. */
export function localTests(dir: string, timeoutMs = TIMEOUT_MINUTES * 60_000) {
	const runs = new Map<string, Run>();
	let cleared: Promise<void> | undefined;

	const test = async (command: string, checkOut: (dir: string) => Promise<void>, signal: AbortSignal) => {
		cleared ??= rm(dir, { recursive: true, force: true, maxRetries: 5 });
		await cleared;
		await mkdir(dir, { recursive: true });
		const own = await mkdtemp(join(dir, "run-"));
		try {
			const code = join(own, "code");
			await checkOut(code);
			signal.throwIfAborted();
			return await execute(
				command,
				code,
				join(own, "output"),
				AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
			);
		} finally {
			await rm(own, { recursive: true, force: true, maxRetries: 5 });
		}
	};
	const stop = (key: string) => {
		runs.get(key)?.abort.abort();
		runs.delete(key);
	};

	return {
		/** The result of `command` on `head`, none while it runs. Starts it, in place of `key`'s run of anything else. */
		result: (key: string, head: string, command: string, checkOut: (dir: string) => Promise<void>) => {
			const now = runs.get(key);
			if (now?.head === head && now.command === command) return now.result;
			stop(key);
			const abort = new AbortController();
			const ended = test(command, checkOut, abort.signal).then(
				(result) => {
					run.result = result;
				},
				(error) => {
					run.result = { passed: false, why: `the local tests could not run: ${textOf(error)}`, output: "" };
				},
			);
			const run: Run = { head, command, abort, ended };
			runs.set(key, run);
			return undefined;
		},
		stop,
		/** Stops every run, and waits until their checkouts are gone. */
		close: async () => {
			const ending = [...runs.values()].map(({ ended }) => ended);
			for (const key of [...runs.keys()]) stop(key);
			await Promise.all(ending);
		},
	};
}

/** Runs `command` in `cwd` until it ends or `signal` aborts, and then ends every process of its group. */
async function execute(command: string, cwd: string, log: string, signal: AbortSignal): Promise<TestResult> {
	// A file, not a pipe: a process the command left behind would hold a pipe open.
	const output = await open(log, "w+");
	try {
		const code = await new Promise<number | NodeJS.Signals | null>((resolve, reject) => {
			const [shell, args] = inLoginShell("sh", ["-c", command]);
			const child = spawn(shell, args, { cwd, detached: true, stdio: ["ignore", output.fd, output.fd] });
			const end = () => {
				if (child.pid === undefined) return;
				try {
					process.kill(-child.pid, "SIGKILL");
				} catch {
					// Nothing of the group is left to end.
				}
			};
			signal.addEventListener("abort", end, { once: true });
			child.on("error", reject);
			child.on("exit", (status, killedBy) => {
				signal.removeEventListener("abort", end);
				end();
				resolve(status ?? killedBy);
			});
			if (signal.aborted) end();
		});
		if (code === 0) return { passed: true };
		const { size } = await output.stat();
		const tail = Buffer.alloc(Math.min(size, OUTPUT_BYTES));
		await output.read(tail, 0, tail.length, size - tail.length);
		const why = signal.aborted
			? `the local tests took longer than ${TIMEOUT_MINUTES} minutes.`
			: `the local tests failed (ended with ${code}).`;
		return { passed: false, why, output: tail.toString().trim() };
	} finally {
		await output.close();
	}
}
