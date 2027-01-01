import { Button, Stack, Text } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { MergeApproval } from "./contract.ts";
import { messages } from "./messages.ts";

type Props = RequestFormProps<Static<typeof MergeApproval.input>, Static<typeof MergeApproval.answer>>;

/** What a person decides on: the warnings first, then what passed. */
export function ApprovalForm({ input, canAnswer, pending, failed, answer, decline }: Props) {
	const { t } = useMessages(messages);
	const { url, base, head, passed, missing, review, sensitive } = input;
	return (
		<Stack gap="small">
			<a href={url} rel="noreferrer" target="_blank">
				{url}
			</a>
			{missing.length > 0 && <Text>{t("warnMissing", missing.join(", "))}</Text>}
			{sensitive.length > 0 && <Text>{t("warnSensitive", sensitive.join(", "))}</Text>}
			<Text>{t("passed", passed.join(", "))}</Text>
			<Text>{t("review", review)}</Text>
			<Text>{t("commit", head.slice(0, 12), base)}</Text>
			{canAnswer && (
				<Stack direction="row" gap="xSmall">
					<Button data-ttm="merge" disabled={pending} onClick={() => answer({ approve: true })}>
						{t("merge")}
					</Button>
					<Button data-ttm="decline" disabled={pending} hierarchy="secondary" onClick={() => decline()}>
						{t("decline")}
					</Button>
				</Stack>
			)}
			<ErrorLine text={failed ? t("failed") : undefined} />
		</Stack>
	);
}
