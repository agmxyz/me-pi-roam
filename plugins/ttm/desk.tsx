import { Button, Input, Stack, Text } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type MakeProps,
	type ThingSettingsProps,
	type ThingViewProps,
	useAction,
	useMakeState,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type DeskKind, decidesTwice, REPO, type Settings } from "./contract.ts";
import { messages } from "./messages.ts";

export const DESK_READ = ["repo", "settings", "landings"] as const;
export const SETTINGS_READ = ["repo", "settings"] as const;

const linesOf = (text: string) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "");

/** What a person typed: as text, so that a line being typed is not cleaned under them. */
type Draft = { readonly checks: string; readonly test: string; readonly sensitive: string };
const settingsOf = (draft: Draft): Settings => ({
	checks: linesOf(draft.checks),
	test: draft.test.trim(),
	sensitive: linesOf(draft.sensitive),
});

function Fields({ draft, onDraft }: { readonly draft: Draft; readonly onDraft?: (draft: Draft) => void }) {
	const { t } = useMessages(messages);
	const field = (name: keyof Draft) => (
		<label style={{ alignSelf: "stretch" }}>
			<Text>{t(name)}</Text>
			<textarea
				data-ttm={name}
				onChange={(event) => onDraft?.({ ...draft, [name]: event.currentTarget.value })}
				readOnly={onDraft === undefined}
				rows={4}
				style={{ width: "100%" }}
				value={draft[name]}
			/>
		</label>
	);
	return (
		<>
			{field("checks")}
			{field("test")}
			{field("sensitive")}
		</>
	);
}

export function DeskSettings({ held, readOnly }: ThingSettingsProps<typeof DeskKind, typeof SETTINGS_READ>) {
	const { repo, settings } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState<Draft>();
	const shown = draft ?? {
		checks: settings.checks.join("\n"),
		test: settings.test,
		sensitive: settings.sensitive.join("\n"),
	};
	const twice = decidesTwice(settingsOf(shown));
	const save = async () => {
		if (edit === undefined) return;
		const result = await action.run((ctx) => edit.setSettings(settingsOf(shown), ctx));
		if (result.kind === "done") setDraft((now) => (now === draft ? undefined : now));
	};
	return (
		<Stack gap="xSmall">
			<Text>{repo}</Text>
			<Fields draft={shown} onDraft={edit === undefined ? undefined : setDraft} />
			{draft !== undefined && (
				<Button disabled={action.pending || twice} onClick={save}>
					{t("save")}
				</Button>
			)}
			<ErrorLine text={twice ? t("either") : action.error} />
		</Stack>
	);
}

type MakeInput = { readonly repo: string; readonly settings: Settings };

export function DeskMake({ onState, prefill }: MakeProps<MakeInput>) {
	const { t } = useMessages(messages);
	const [repo, setRepo] = useState(prefill?.repo ?? "");
	const [draft, setDraft] = useState<Draft>({
		checks: prefill?.settings?.checks.join("\n") ?? "",
		test: prefill?.settings?.test ?? "",
		sensitive: prefill?.settings?.sensitive.join("\n") ?? "",
	});
	useMakeState(onState, () => {
		const settings = settingsOf(draft);
		const address = repo
			.trim()
			.replace(/^https:\/\//, "")
			.replace(/(\.git)?\/?$/, "");
		if (decidesTwice(settings)) return { kind: "missing", line: t("either") };
		const complete = new RegExp(REPO).test(address);
		return complete
			? { kind: "ready", input: { repo: address, settings } }
			: { kind: "missing", line: t("incomplete") };
	}, [repo, draft, t]);
	return (
		<Stack gap="xSmall">
			<Text>{t("repo")}</Text>
			<Input
				aria-label={t("repo")}
				data-ttm="repo"
				onChange={(event) => setRepo(event.currentTarget.value)}
				value={repo}
			/>
			<Fields draft={draft} onDraft={setDraft} />
		</Stack>
	);
}

export function DeskScreen({ held }: ThingViewProps<typeof DeskKind, typeof DESK_READ>) {
	const { repo, landings } = held.data;
	const edit = held.can.edit;
	const action = useAction(held);
	const { t } = useMessages(messages);
	return (
		<Stack gap="small">
			<Text>{repo}</Text>
			{landings.length === 0 && <Text>{t("none")}</Text>}
			{landings.map(({ pr, title, url, state, reason, head }) => (
				<div data-ttm-landing={pr} key={pr}>
					<a href={url} rel="noreferrer" target="_blank">{`#${pr} ${title}`}</a>
					<Text>{[state, head.slice(0, 12), reason].filter((part) => part !== "").join(" · ")}</Text>
					{edit !== undefined && reason === "the merge was declined." && (
						<Button disabled={action.pending} onClick={() => action.run((ctx) => edit.askAgain({ pr }, ctx))}>
							{t("askAgain")}
						</Button>
					)}
				</div>
			))}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
