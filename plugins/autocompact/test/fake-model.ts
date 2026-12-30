import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const TEXT = "word ".repeat(22_000);

/**
 * An OpenAI-compatible model that reports `tokens` of context on every answer. A message "work N" gets N answers that
 * call a tool, then "all done".
 */
export async function fakeModel(tokens: number) {
	const seen = { requests: 0, summaries: 0 };
	let left = 0;
	let answered = "";
	const server = createServer(async (request, response) => {
		const chunks: Buffer[] = [];
		for await (const chunk of request) chunks.push(chunk);
		const body = Buffer.concat(chunks).toString();
		const summary = body.includes("context summarization assistant");
		if (summary) seen.summaries++;
		else {
			seen.requests++;
			const asked = [...body.matchAll(/work (\d+) #(\d+)/g)].at(-1);
			if (asked !== undefined && asked[2] !== answered) {
				answered = asked[2]!;
				left = Number(asked[1]);
			}
		}
		const works = !summary && left-- > 0;
		const delta = works
			? {
					content: TEXT,
					tool_calls: [
						{ index: 0, id: `call_${seen.requests}`, function: { name: "no_such_tool", arguments: "{}" } },
					],
				}
			: { content: summary ? "## Goal\nsummary" : "all done" };
		response.writeHead(200, { "content-type": "text/event-stream" });
		const send = (data: object) =>
			response.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", ...data })}\n\n`);
		send({ choices: [{ index: 0, delta: { role: "assistant", ...delta } }] });
		await new Promise((resolve) => setTimeout(resolve, 150));
		send({ choices: [{ index: 0, delta: {}, finish_reason: works ? "tool_calls" : "stop" }] });
		send({ choices: [], usage: { prompt_tokens: tokens, completion_tokens: 10, total_tokens: tokens + 10 } });
		response.end("data: [DONE]\n\n");
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		seen,
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}
