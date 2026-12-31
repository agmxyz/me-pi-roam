import { spawn } from "node:child_process";

const TIMEOUT_MS = 5 * 60_000;

/**
 * Runs `program` with the login shell's PATH after the server's own: an app started from Finder has no Homebrew on its
 * PATH. Answers what it printed; rejects with its error text.
 */
export function run(program: string, args: readonly string[], cwd?: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const script = 'PATH="$1:$PATH"; export PATH; shift; exec "$@"';
		const child = spawn(
			process.env.SHELL ?? "/bin/sh",
			["-lc", script, program, process.env.PATH ?? "", program, ...args],
			{
				...(cwd === undefined ? {} : { cwd }),
				// Never a prompt: nobody is there to answer it.
				env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
				stdio: ["ignore", "pipe", "pipe"],
				timeout: TIMEOUT_MS,
				killSignal: "SIGKILL",
			},
		);
		const out: Buffer[] = [];
		const err: Buffer[] = [];
		child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
		child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
		child.on("error", reject);
		child.on("close", (code) => {
			if (code === 0) resolve(Buffer.concat(out).toString());
			else {
				const text = Buffer.concat(err).toString().trim().slice(0, 1000);
				reject(new Error(text || `${program} ended with ${code}`));
			}
		});
	});
}
