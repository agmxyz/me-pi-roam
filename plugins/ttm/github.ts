import { spawn } from "node:child_process";
import type { Check, Forge, Pull } from "./landing.ts";

const TIMEOUT_MS = 60_000;

/**
 * Runs `gh` with the login shell's PATH after the server's own: an app started from Finder has no Homebrew on its PATH.
 */
function gh(args: readonly string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		const script = 'PATH="$1:$PATH"; export PATH; shift; exec gh "$@"';
		const child = spawn(process.env.SHELL ?? "/bin/sh", ["-lc", script, "gh", process.env.PATH ?? "", ...args], {
			stdio: ["ignore", "pipe", "pipe"],
			timeout: TIMEOUT_MS,
			killSignal: "SIGKILL",
		});
		const out: Buffer[] = [];
		const err: Buffer[] = [];
		child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
		child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
		child.on("error", reject);
		child.on("close", (code) => {
			if (code === 0) resolve(Buffer.concat(out).toString());
			else reject(new Error(Buffer.concat(err).toString().trim().slice(0, 1000) || `gh ended with ${code}`));
		});
	});
}

const api = async <T>(path: string, ...args: string[]) => JSON.parse(await gh(["api", path, ...args])) as T;
const pages = <T>(path: string) => api<T[]>(path, "--paginate", "--slurp");

type RestPull = {
	state: string;
	merged: boolean;
	draft: boolean;
	mergeable: boolean | null;
	title: string;
	html_url: string;
	head: { sha: string; repo: { full_name: string } | null };
	base: { ref: string; repo: { full_name: string } };
};
type RestCommit = {
	sha: string;
	parents: { sha: string }[];
	commit: { verification: { verified: boolean } };
	committer: { login: string } | null;
};
type RestRun = { name: string; status: string; conclusion: string | null };

const FAILED = ["failure", "cancelled", "timed_out", "action_required", "startup_failure", "stale"];

function checkOf({ name, status, conclusion }: RestRun): Check {
	if (status !== "completed") return { name, result: "pending" };
	if (conclusion === "success") return { name, result: "passed" };
	return { name, result: FAILED.includes(conclusion ?? "failure") ? "failed" : "skipped" };
}

export const github = (repo: string): Forge => ({
	pull: async (pr) => {
		const pull = await api<RestPull>(`repos/${repo}/pulls/${pr}`);
		return {
			state: pull.merged ? "merged" : pull.state === "open" ? "open" : "closed",
			draft: pull.draft,
			fork: pull.head.repo?.full_name !== pull.base.repo.full_name,
			mergeable: pull.mergeable,
			title: pull.title,
			url: pull.html_url,
			head: pull.head.sha,
			base: pull.base.ref,
		} satisfies Pull;
	},
	behind: async (base, head) =>
		(await api<{ behind_by: number }>(`repos/${repo}/compare/${encodeURIComponent(base)}...${head}`)).behind_by > 0,
	checks: async (head) => {
		const runs = await pages<{ check_runs: RestRun[] }>(`repos/${repo}/commits/${head}/check-runs?per_page=100`);
		const statuses = await pages<{ statuses: { context: string; state: string }[] }>(
			`repos/${repo}/commits/${head}/status?per_page=100`,
		);
		return [
			...runs.flatMap((page) => page.check_runs).map(checkOf),
			...statuses
				.flatMap((page) => page.statuses)
				.map(({ context, state }): Check => {
					const result = state === "success" ? "passed" : state === "pending" ? "pending" : "failed";
					return { name: context, result };
				}),
		];
	},
	files: async (pr) =>
		(await pages<{ filename: string; previous_filename?: string }[]>(`repos/${repo}/pulls/${pr}/files?per_page=100`))
			.flat()
			.flatMap(({ filename, previous_filename }) =>
				previous_filename === undefined ? [filename] : [filename, previous_filename],
			),
	update: async (pr, head) => {
		await api(`repos/${repo}/pulls/${pr}/update-branch`, "-X", "PUT", "-f", `expected_head_sha=${head}`);
	},
	isUpdate: async (commit, from, base) => {
		const found = await api<RestCommit>(`repos/${repo}/commits/${commit}`);
		const [ours, theirs, ...more] = found.parents;
		// Signed by GitHub itself: a merge commit pushed by anyone else could hold other changes.
		if (!found.commit.verification.verified || found.committer?.login !== "web-flow") return false;
		if (ours?.sha !== from || theirs === undefined || more.length > 0) return false;
		const { status } = await api<{ status: string }>(
			`repos/${repo}/compare/${theirs.sha}...${encodeURIComponent(base)}`,
		);
		return status === "ahead" || status === "identical";
	},
	merge: async (pr, head) => {
		const allowed = await api<Record<string, boolean>>(`repos/${repo}`);
		const method = ["squash", "merge", "rebase"].find(
			(name) => allowed[name === "merge" ? "allow_merge_commit" : `allow_${name}_merge`],
		);
		if (method === undefined) throw new Error(`${repo} allows no merge method that this login can see`);
		await api(`repos/${repo}/pulls/${pr}/merge`, "-X", "PUT", "-f", `sha=${head}`, "-f", `merge_method=${method}`);
	},
});
