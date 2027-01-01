import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { checkOut, git as gitIn } from "./git.ts";
import type { Check, Forge } from "./landing.ts";
import { run } from "./run.ts";

const api = async <T>(path: string, ...args: string[]) =>
	JSON.parse(await run("glab", ["api", "--hostname", "gitlab.com", path, ...args])) as T;
const list = <T>(path: string) => api<T[]>(`${path}${path.includes("?") ? "&" : "?"}per_page=100`, "--paginate");

type RestMerge = {
	state: "opened" | "closed" | "merged" | "locked";
	draft: boolean;
	title: string;
	web_url: string;
	sha: string;
	source_branch: string;
	target_branch: string;
	source_project_id: number | null;
	target_project_id: number;
	has_conflicts: boolean;
	detailed_merge_status: string;
};
type RestPipeline = { id: number; ref: string; source: string; status: string };
type RestJob = { name: string; status: string; allow_failure: boolean };

/** While GitLab works out whether a merge request conflicts. */
const UNSETTLED = ["unchecked", "checking", "preparing"];

function checkOf({ name, status, allow_failure }: RestJob): Check {
	if (status === "success") return { name, result: "passed" };
	if (status === "failed" || status === "canceled") return { name, result: allow_failure ? "skipped" : "failed" };
	// A manual job runs when a person starts it: nothing to wait for.
	return { name, result: status === "skipped" || status === "manual" ? "skipped" : "pending" };
}

/** GitLab's project `project` (`group/name`); `cache` holds the commits its updates are made from. */
export function gitlab(project: string, cache: string): Forge {
	const at = `projects/${encodeURIComponent(project)}`;
	const merge = (pr: number) => api<RestMerge>(`${at}/merge_requests/${pr}`);
	const tipOf = async (branch: string) =>
		(await api<{ commit: { id: string } }>(`${at}/repository/branches/${encodeURIComponent(branch)}`)).commit.id;

	const dir = join(cache, `${encodeURIComponent(project)}.git`);
	const git = (...args: string[]) => gitIn("glab", dir, ...args);
	const remote = `https://gitlab.com/${project}.git`;
	/** Fetches commits into a store without a checkout, their files only when a merge needs them. */
	const fetch = async (...commits: string[]) => {
		await mkdir(dir, { recursive: true });
		await git("init", "--quiet", "--bare");
		await git("config", "remote.origin.url", remote);
		await git("config", "remote.origin.promisor", "true");
		await git("fetch", "--quiet", "--no-tags", "--filter=blob:none", "origin", ...commits);
	};
	/** The files of a clean merge of `theirs` into `ours`; rejects on a conflict. */
	const mergeTree = async (ours: string, theirs: string) =>
		(await git("merge-tree", "--write-tree", ours, theirs)).trim();

	return {
		pull: async (pr) => {
			const found = await merge(pr);
			return {
				state: found.state === "merged" ? "merged" : found.state === "closed" ? "closed" : "open",
				draft: found.draft,
				fork: found.source_project_id !== found.target_project_id,
				mergeable:
					found.state === "locked" || UNSETTLED.includes(found.detailed_merge_status)
						? null
						: !found.has_conflicts,
				title: found.title,
				url: found.web_url,
				head: found.sha,
				base: found.target_branch,
			};
		},
		behind: async (base, head) => {
			const tip = await tipOf(base);
			const common = await api<{ id: string }>(`${at}/repository/merge_base?refs%5B%5D=${tip}&refs%5B%5D=${head}`);
			return common.id !== tip;
		},
		checks: async (head) => {
			// GitLab's own answer counts one pipeline; a push pipeline of the same commit may have failed.
			const pipelines = [
				...(await list<RestPipeline>(`${at}/pipelines?sha=${head}`)),
				...(await list<RestPipeline>(`${at}/pipelines?sha=${head}&source=parent_pipeline`)),
			];
			// Run again, a pipeline is replaced by the next of its kind; child pipelines are of one kind and all count.
			const newest = new Map<string, RestPipeline>();
			for (const pipeline of pipelines) {
				const { id, ref, source } = pipeline;
				const kind = source === "parent_pipeline" ? String(id) : `${source} ${ref}`;
				if ((newest.get(kind)?.id ?? 0) < id) newest.set(kind, pipeline);
			}
			const checks = await Promise.all(
				[...newest.values()].map(async ({ id, source, status }) => {
					const jobs = [
						...(await list<RestJob>(`${at}/pipelines/${id}/jobs`)),
						...(await list<RestJob>(`${at}/pipelines/${id}/bridges`)),
					].map(checkOf);
					// A pipeline that failed without a failed job: a broken CI file, or another service's status.
					const own = checkOf({ name: `${source} pipeline`, status, allow_failure: false });
					const told = jobs.some(({ result }) => result === own.result);
					return told || own.result === "skipped" ? jobs : [...jobs, own];
				}),
			);
			return checks.flat();
		},
		checkOut: (commit, dir) => checkOut("glab", remote, commit, dir),
		files: async (pr) =>
			(await list<{ old_path: string; new_path: string }>(`${at}/merge_requests/${pr}/diffs`)).flatMap(
				({ old_path, new_path }) => (old_path === new_path ? [new_path] : [new_path, old_path]),
			),
		update: async (pr, head) => {
			const { source_branch, target_branch } = await merge(pr);
			const tip = await tipOf(target_branch);
			await fetch(head, tip);
			const tree = await mergeTree(head, tip);
			const message = `Merge branch '${target_branch}' into '${source_branch}'`;
			const commit = (await git("commit-tree", tree, "-p", head, "-p", tip, "-m", message)).trim();
			// No force: refused if someone pushed after `head`.
			await git("push", "--quiet", "origin", `${commit}:refs/heads/${source_branch}`);
		},
		isUpdate: async (commit, from, base) => {
			await fetch(commit);
			const [tree, parents] = (await git("show", "--no-patch", "--format=%T%n%P", commit)).trim().split("\n");
			const [ours, theirs, ...more] = (parents ?? "").split(" ");
			if (ours !== from || theirs === undefined || more.length > 0) return false;
			const reached = await api<{ id: string }>(
				`${at}/repository/merge_base?refs%5B%5D=${theirs}&refs%5B%5D=${await tipOf(base)}`,
			);
			// Merged again here: the commit holds what a clean merge gives, and nothing else.
			return reached.id === theirs && (await mergeTree(from, theirs)) === tree;
		},
		merge: async (pr, head) => {
			// How it merges and whether it squashes are the project's and the merge request's own settings.
			await api(`${at}/merge_requests/${pr}/merge`, "-X", "PUT", "-f", `sha=${head}`);
		},
	};
}
