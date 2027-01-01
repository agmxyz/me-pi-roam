import { agentTool, arr, bool, defineFacet, obj, str, Workspace } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { Commit, DeskId, DeskKind, LandingView, PullNumber } from "./contract.ts";

const DESK_FROM = `\`desk\` from ${agentTool(Workspace.name, "things")}, the one whose \`repo\` is the pull request's`;

export default defineFacet((_host, self) => {
	thingTools(self, DeskKind, {
		description:
			"Merge desks (ttm): hand over a pull request to be merged once it is reviewed, green and approved by a person.",
		tools: () => [read(), handOver(), review()],
	});
});

const read = () =>
	defineTool({
		name: "read",
		description: `Reads a merge desk: its repo, expected checks or test command, and landings (${DESK_FROM}).`,
		replay: "safe",
		parameters: obj({ desk: DeskId }),
		structuredOutputSchema: obj({ repo: str(), checks: arr(str()), test: str(), landings: arr(LandingView) }),
		execute: async ({ desk }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const held = await getThingWith(DeskKind, desk, "read", ctx);
					return {
						repo: held.repo.value,
						checks: held.settings.value.checks,
						test: held.settings.value.test,
						landings: held.landings.value,
					};
				}, context),
			),
	});

const handOver = () =>
	defineTool({
		name: "hand-over",
		scope: "main",
		description:
			`Hands over an open pull request to be merged (${DESK_FROM}). Then carry on or end your turn, never poll: ttm ` +
			"messages you when it needs a review, stops or is merged. Never merge it yourself.",
		parameters: obj({ desk: DeskId, pr: PullNumber }),
		structuredOutputSchema: LandingView,
		execute: async ({ desk, pr }, api, context) =>
			answered(
				await chord(
					async (ctx) =>
						(await getThingWith(DeskKind, desk, "write", ctx)).handOver(
							{ pr, conversation: String(api.conversationId) },
							ctx,
						),
					context,
				),
			),
	});

const review = () =>
	defineTool({
		name: "review",
		description:
			`Records your independent review of one commit of a pull request (${DESK_FROM}). Only for a subagent that did not ` +
			"write the change. `pass` is false when a finding is Medium or worse; `findings` lists them, or says what you checked.",
		parameters: obj({ desk: DeskId, pr: PullNumber, head: Commit, pass: bool(), findings: str({ max: 20_000 }) }),
		structuredOutputSchema: obj({ recorded: bool() }),
		execute: async ({ desk, ...verdict }, api, context) => {
			await chord(
				async (ctx) =>
					(await getThingWith(DeskKind, desk, "write", ctx)).review(
						{ ...verdict, conversation: String(api.conversationId) },
						ctx,
					),
				context,
			);
			return answered({ recorded: true });
		},
	});
