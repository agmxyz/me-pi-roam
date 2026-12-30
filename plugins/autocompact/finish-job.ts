import { CompactionTask, defineExtension, hook, LiveDoc } from "@earendil-works/pi-roam/v1/worker";

/**
 * Declines background compaction while a job is in progress, so one that ends before the blocking point never compacts.
 * The first request of the next job compacts instead. Blocking, overflow and `/compact` compactions always run.
 */
export function finishJobFirst(applies: (model: string) => boolean) {
	return defineExtension({
		name: "agmxyz.autocompact.finish-job",
		hooks: [
			hook(CompactionTask, {
				beforeCompact: async ({ reason }, api, context) => {
					if (reason !== "threshold") return undefined;
					const { model } = await api.agent(context);
					if (model === undefined || !applies(`${model.provider}/${model.modelId}`)) return undefined;
					const live = await api.snapshot(LiveDoc, api.conversationId, context);
					const compaction = live?.compactions?.find(({ taskId }) => taskId === api.taskId);
					const inProgress = (live?.run?.turns ?? 0) > 0;
					return compaction?.blocking === false && inProgress ? { kind: "decline" } : undefined;
				},
			}),
		],
	});
}
