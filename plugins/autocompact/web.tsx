import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import {
	CompressIcon,
	inEffectOf,
	thingPage,
	useHeld,
	useMessages,
	useThing,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo } from "react";
import { type AutocompactId, AutocompactKind } from "./contract.ts";
import styles from "./mark.module.css";
import { messages } from "./messages.ts";
import { isLarge } from "./overrides.ts";
import { autocompactPlugin } from "./plugin.ts";
import { AutocompactMake, AutocompactSettings } from "./settings.tsx";

const CHOICE = ["model"] as const;
const PERCENT = ["percent"] as const;

export default defineFacet((_host, self) => {
	thingPage(self, AutocompactKind, {
		title: messages.message("title"),
		icon: CompressIcon,
		views: [],
		configuration: true,
		make: { component: AutocompactMake },
		settings: { component: AutocompactSettings },
		hiddenLine: messages.message("hiddenLine"),
	});
	composerPart(self, { slot: "footer", part: autocompactPlugin.id("mark"), component: Mark });
	self.contribute(Translations, messages.translations);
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
	return session !== undefined && model !== undefined && isLarge(model.contextWindow) ? (
		<PercentMark session={session} />
	) : null;
}

function PercentMark({ session }: { readonly session: SessionId }) {
	const listed = useThings(session, { kind: AutocompactKind });
	const setting = listed.kind === "ready" ? inEffectOf(listed.rows, AutocompactKind.name) : undefined;
	const held = useThing(AutocompactKind, session, setting?.thing as AutocompactId | undefined, PERCENT);
	const { t } = useMessages(messages);
	return held.kind === "ready" ? (
		<span className={styles.mark} data-autocompact="">
			{t("mark", held.held.data.percent)}
		</span>
	) : null;
}
