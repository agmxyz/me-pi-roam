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

export const Store = ttmPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		landings: queries(Row, { ofDesk: obj({ desk: DeskId }) }),
		all: method(obj({}), arr(Row)),
		/** Stores `landing` if it is still at `version` (0: none yet), and says whether it did. */
		put: method(Row, bool()),
	},
});

const Landings = ttmPlugin.table("landings", {
	version: 1,
	columns: { repo: str(), pr: int(), desk: DeskId, version: int(), landing: json(Landing, { version: 1 }) },
	key: ["repo", "pr"],
	indexes: { by_desk: ["desk", "repo", "pr"] },
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const rows = self.table(Landings);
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
		};
	});
}
