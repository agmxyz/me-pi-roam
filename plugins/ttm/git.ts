import { mkdir } from "node:fs/promises";
import { run } from "./run.ts";

/** Runs git in `dir`, signed in to the forge with the login of its command line. */
export const git = (cli: "gh" | "glab", dir: string, ...args: string[]) =>
	run("git", ["-c", "credential.helper=", "-c", `credential.helper=!${cli} auth git-credential`, ...args], dir);

/** Puts the files of `commit`, without its history, in the new folder `dir`. */
export async function checkOut(cli: "gh" | "glab", remote: string, commit: string, dir: string): Promise<void> {
	await mkdir(dir);
	// No template: the person's own hooks are not part of the commit.
	await git(cli, dir, "init", "--quiet", "--template=");
	await git(cli, dir, "remote", "add", "origin", remote);
	await git(cli, dir, "fetch", "--quiet", "--no-tags", "--depth=1", "origin", commit);
	await git(cli, dir, "checkout", "--quiet", "--detach", commit);
}
