import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { BuildIcon, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { ApprovalForm } from "./approval.tsx";
import { DeskKind, DeskView, MergeApproval } from "./contract.ts";
import { DESK_READ, DeskMake, DeskScreen, DeskSettings, SETTINGS_READ } from "./desk.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, DeskKind, {
		title: messages.message("title"),
		icon: BuildIcon,
		views: [
			{
				id: DeskView,
				title: messages.message("landings"),
				area: "main",
				component: DeskScreen,
				read: DESK_READ,
			},
		],
		make: { component: DeskMake },
		settings: { component: DeskSettings, read: SETTINGS_READ },
	});
	requestForm(self, MergeApproval, ApprovalForm, { icon: BuildIcon });
	self.contribute(Translations, messages.translations);
});
