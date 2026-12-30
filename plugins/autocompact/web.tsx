import { defineFacet } from "@earendil-works/pi-roam/v1";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo } from "react";
import styles from "./mark.module.css";
import { compactPercent } from "./overrides.ts";
import { autocompactPlugin } from "./plugin.ts";

const CHOICE = ["model"] as const;

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "footer", part: autocompactPlugin.id("mark"), component: Mark });
});

function Mark({ where: { session, conversation } }: ComposerButtonProps) {
	const params = useMemo(
		() => (session === undefined || conversation === undefined ? undefined : { session, conversation }),
		[session, conversation],
	);
	const held = useHeld(ConversationChoice, params, CHOICE);
	const offered = useSessionModels(session, "own");
	const choice = held.kind === "ready" ? held.held.data.model : null;
	const rows = offered.kind === "ready" ? offered.rows : [];
	const model = rows
		.find(({ provider }) => provider === choice?.provider)
		?.models.find((info) => info.model === choice?.model);
	const percent = model && compactPercent(model.contextWindow);
	return percent === undefined ? null : (
		<span className={styles.mark} data-autocompact="">
			auto {percent}%
		</span>
	);
}
