import {
	ErrorLine,
	type MakeProps,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMakeState,
	useMessages,
	useOverriddenStart,
	useWatch,
} from "@earendil-works/pi-roam/v1/web";
import { LimitRow, type LimitRowProps } from "@earendil-works/pi-roam/v1/web/harness";
import { useState } from "react";
import { AutocompactKind, DEFAULT_PERCENT } from "./contract.ts";
import { messages } from "./messages.ts";
import { JOB_MARGIN } from "./overrides.ts";

const PRESETS = [20, 30, 40, 50, 60, 70, 80] as const;
const READ = ["percent"] as const;

function PercentRow({ value, onPick, pending }: Pick<LimitRowProps, "value" | "onPick" | "pending">) {
	const { t } = useMessages(messages);
	return (
		<>
			<RowList>
				<LimitRow
					data={{ "data-autocompact-percent": "" }}
					format={(percent) => t("percent", percent)}
					label={t("compactAt")}
					onPick={onPick}
					pending={pending}
					presets={PRESETS}
					value={value}
				/>
			</RowList>
			<RowNote>{t("note", value + JOB_MARGIN)}</RowNote>
		</>
	);
}

export function AutocompactSettings({ held, readOnly }: ThingSettingsProps<typeof AutocompactKind>) {
	const percent = useWatch(held.can.read?.percent);
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	if (percent === undefined) return null;
	return (
		<>
			<PercentRow
				onPick={
					edit === undefined
						? undefined
						: (picked) => action.run((ctx) => edit.setPercent({ percent: picked }, ctx))
				}
				pending={action.pending}
				value={percent}
			/>
			<ErrorLine text={action.error} />
		</>
	);
}

type Make = MakeProps<{ readonly percent?: number }>;

export function AutocompactMake({ overrides, ...props }: Make) {
	return overrides === undefined ? (
		<MakeForm {...props} start={DEFAULT_PERCENT} />
	) : (
		<FromOverridden {...props} overrides={overrides} />
	);
}

function FromOverridden({ overrides, ...props }: Make & { readonly overrides: NonNullable<Make["overrides"]> }) {
	const { start } = useOverriddenStart(
		AutocompactKind,
		props.workspace,
		overrides,
		READ,
		({ percent }) => percent,
		DEFAULT_PERCENT,
	);
	return start === undefined ? null : <MakeForm {...props} start={start} />;
}

function MakeForm({ blocked, onState, prefill, start }: Omit<Make, "overrides"> & { readonly start: number }) {
	const [percent, setPercent] = useState(prefill?.percent ?? start);
	useMakeState(onState, () => ({ kind: "ready", input: { percent } }), [percent]);
	return <PercentRow onPick={setPercent} pending={blocked} value={percent} />;
}
