import {
	arr,
	bool,
	eq,
	type FacetHost,
	int,
	json,
	method,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { DeskId } from "./contract.ts";
import { Landing } from "./landing.ts";
import { ttmPlugin } from "./plugin.ts";

const Row = obj({ version: int(), landing: Landing });
const Pass = obj({ repo: str(), pr: int(), head: str(), command: str() });

export const Store = ttmPlugin.local("store", {
	version: 2,
	params: {},
	members: {
		landings: queries(Row, { ofDesk: obj({ desk: DeskId }) }),
		all: method(obj({}), arr(Row)),
		/** Stores `landing` if it is still at `version` (0: none yet), and says whether it did. */
		put: method(Row, bool()),
		/** Whether the last pass kept of this pull request is this one. */
		hasPassed: method(Pass, bool()),
		keepPass: method(Pass),
	},
});

const Landings = ttmPlugin.table("landings", {
	version: 1,
	columns: { repo: str(), pr: int(), desk: DeskId, version: int(), landing: json(Landing, { version: 1 }) },
	key: ["repo", "pr"],
	indexes: { by_desk: ["desk", "repo", "pr"] },
});

/** The last commit of each pull request that passed a desk's test command. */
const Passes = ttmPlugin.table("passes", {
	version: 1,
	columns: { repo: str(), pr: int(), head: str(), command: str() },
	key: ["repo", "pr"],
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const rows = self.table(Landings);
		const passes = self.table(Passes);
		return {
			landings: self.queries(
				rows,
				{ map: ({ version, landing }) => ({ version, landing }) },
				{ ofDesk: ({ desk }: { desk: DeskId }) => query(Landings).where((row) => eq(row.desk, desk)) },
			),
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all = [];
					for await (const { version, landing } of tx.rows(rows, query(Landings))) all.push({ version, landing });
					return all;
				}, ctx),
			put: ({ version, landing }, ctx) =>
				self.tx(async (tx) => {
					const { repo, pr, desk } = landing;
					if (((await tx.get(rows, { repo, pr }))?.version ?? 0) !== version) return false;
					tx.put(rows, { repo, pr, desk, version: version + 1, landing });
					return true;
				}, ctx),
			hasPassed: ({ repo, pr, head, command }, ctx) =>
				self.tx(async (tx) => {
					const pass = await tx.get(passes, { repo, pr });
					return pass?.head === head && pass.command === command;
				}, ctx),
			keepPass: (pass, ctx) =>
				self.tx(async (tx) => {
					tx.put(passes, pass);
					return null;
				}, ctx),
		};
	});
}
