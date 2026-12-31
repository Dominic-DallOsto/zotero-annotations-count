import { config } from "../../package.json";
import { getString } from "../utils/locale";
import {
	getPref,
	initialiseDefaultPref,
	getPrefGlobalName,
} from "../utils/prefs";

const ANNOTATIONS_COUNT_COLUMN_ID = "annotationscount";
const ANNOTATIONS_COUNT_COLUMN_FORMAT_SHOW_ICON_PREF =
	"annotationscount-show-icon";
const DONT_SHOW_ZERO_COUNTS_PREF = "annotationscount-hide-zeros";

export default class ZoteroAnnotationsCount {
	annotationsCountColumnId?: string | false;
	preferenceUpdateObservers?: symbol[];
	itemUpdateObserver?: string;

	constructor() {
		this.initialiseDefaultPreferences();
		this.addAnnotationsCountColumn();
		this.addPreferencesMenu();
		this.addPreferenceUpdateObservers();
		this.addItemUpdateObserver();
	}

	public loadWindow(win: Window) {
		// Use Fluent for localization
		// As mentioned in https://groups.google.com/g/zotero-dev/c/wirqnj_EQUQ/m/ud3k0SpMAAAJ
		// As seen in https://github.com/zotero/make-it-red/blob/5a7ee1be2f147a327220c1e5a4129d6c6169999c/src-2.0/make-it-red.js#L33
		// eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
		win.MozXULElement.insertFTLIfNeeded("zotero-reading-list-addon.ftl");
	}

	public unload() {
		this.removeAnnotationsCountColumn();
		this.removePreferencesMenu();
		this.removePreferenceUpdateObservers();
		this.removeItemUpdateObserver();
	}

	public unloadWindow(win: Window) {}

	initialiseDefaultPreferences() {
		initialiseDefaultPref(
			ANNOTATIONS_COUNT_COLUMN_FORMAT_SHOW_ICON_PREF,
			false,
		);
		initialiseDefaultPref(
			ANNOTATIONS_COUNT_COLUMN_FORMAT_SHOW_ICON_PREF,
			false,
		);
	}

	addAnnotationsCountColumn() {
		this.annotationsCountColumnId = Zotero.ItemTreeManager.registerColumn({
			dataKey: config.addonID,
			iconPath: getPref(ANNOTATIONS_COUNT_COLUMN_FORMAT_SHOW_ICON_PREF)
				? `chrome://${config.addonRef}/content/icons/favicon.png`
				: undefined,
			label: getString("annotations-column-name"),
			pluginID: config.addonID,
			minWidth: 26,
			staticWidth: true,
			dataProvider: (item: Zotero.Item, dataKey: string) => {
				return this.getItemAnnotationsCount(item).toString();
			},
			renderCell: (
				index: number,
				data: string,
				column: { className: string },
			) => {
				const cell = this.createSpanElement(
					`cell ${column.className}`,
					"",
				);
				cell.style.display = "flex";
				cell.style.justifyContent = "center";
				const text = this.createSpanElement(
					"cell-text",
					this.formatAnnotationsCount(data),
				);
				cell.append(text);

				return cell;
			},
			zoteroPersist: ["width", "hidden", "sortDirection"],
		});
	}

	createSpanElement(className: string, innerText: string) {
		const span = document.createElementNS(
			"http://www.w3.org/1999/xhtml",
			"span",
		);
		span.className = className;
		span.innerText = innerText;
		return span;
	}

	removeAnnotationsCountColumn() {
		if (this.annotationsCountColumnId) {
			Zotero.ItemTreeManager.unregisterColumn(
				this.annotationsCountColumnId,
			);
			this.annotationsCountColumnId = undefined;
		}
	}

	// copied from Zotero
	isAttachmentWithExtractableAnnotations(item: Zotero.Item) {
		// For now, consider all PDF attachments eligible, since we want to extract external
		// annotations in unprocessed files if present
		// item.isPDFAttachment() && item.getAnnotations().some(x => x.annotationType != 'ink');
		return (
			item.isPDFAttachment() ||
			((item.isEPUBAttachment() ||
				item.isSnapshotAttachment() ||
				item.isFileAttachment()) && // needed to detect standalone HTML snapshots
				item.getAnnotations().length)
		);
	}

	/**
	 * Count is either:
	 *   -1 -> this is a note or other item that can't have annotations nor attachments, show nothing;
	 *    0 -> show 0 unless the set not to in preferences;
	 * else -> show the number
	 */
	formatAnnotationsCount(count: string) {
		if (
			count == "-1" ||
			(count == "0" && getPref(DONT_SHOW_ZERO_COUNTS_PREF))
		) {
			return "";
		} else {
			return count;
		}
	}

	getItemAnnotationsCount(item: Zotero.Item) {
		if (item.isRegularItem()) {
			// it's an item that could have multiple attachments
			// sum all their annotation counts
			return Zotero.Items.get(item.getAttachments())
				.filter((item) =>
					this.isAttachmentWithExtractableAnnotations(item),
				)
				.map((attachment) => attachment.getAnnotations().length)
				.reduce((sum, numAnnotations) => sum + numAnnotations, 0);
		} else if (this.isAttachmentWithExtractableAnnotations(item)) {
			// it's an attachment - how many annotations does it have
			return item.getAnnotations().length;
		} else {
			return -1;
		}
	}

	addPreferencesMenu() {
		const prefOptions = {
			pluginID: config.addonID,
			src: rootURI + "chrome/content/preferences.xhtml",
			label: getString("pref-title"),
			image: `chrome://${config.addonRef}/content/icons/favicon.png`,
			defaultXUL: true,
		};
		void Zotero.PreferencePanes.register(prefOptions);
	}

	removePreferencesMenu() {
		Zotero.PreferencePanes.unregister(config.addonID);
	}

	addPreferenceUpdateObservers() {
		this.preferenceUpdateObservers = [
			Zotero.Prefs.registerObserver(
				getPrefGlobalName(
					ANNOTATIONS_COUNT_COLUMN_FORMAT_SHOW_ICON_PREF,
				),
				(value: boolean) => {
					this.removeAnnotationsCountColumn();
					this.addAnnotationsCountColumn();
				},
				true,
			),
			Zotero.Prefs.registerObserver(
				getPrefGlobalName(DONT_SHOW_ZERO_COUNTS_PREF),
				(value: boolean) => {
					this.removeAnnotationsCountColumn();
					this.addAnnotationsCountColumn();
				},
				true,
			),
		];
	}

	removePreferenceUpdateObservers() {
		if (this.preferenceUpdateObservers) {
			for (const preferenceUpdateObserverSymbol of this
				.preferenceUpdateObservers) {
				Zotero.Prefs.unregisterObserver(preferenceUpdateObserverSymbol);
			}
			this.preferenceUpdateObservers = undefined;
		}
	}

	refreshItemsView() {
		type ItemsViewLike = {
			refreshAndMaintainSelection?: () => unknown;
			tree?: {
				invalidate?: () => void;
			};
		};

		const itemsView = (ZoteroPane as { itemsView?: ItemsViewLike })
			.itemsView;
		if (!itemsView) {
			return;
		}

		if (typeof itemsView.refreshAndMaintainSelection === "function") {
			void itemsView.refreshAndMaintainSelection();
			return;
		}

		if (typeof itemsView?.tree?.invalidate === "function") {
			itemsView.tree.invalidate();
		}
	}

	addItemUpdateObserver() {
		this.itemUpdateObserver = Zotero.Notifier.registerObserver(
			{
				notify: (
					event: string,
					type: string,
					ids: Array<number | string>,
					_extraData: Record<string, unknown>,
				) => {
					if (
						type !== "item" ||
						!["add", "delete", "trash"].includes(event)
					) {
						return;
					}

					// Annotation changes are also item events in Zotero.
					// Refresh the items table so the parent item's aggregated
					// annotation count stays in sync automatically.
					if (ids.length) {
						this.refreshItemsView();
					}
				},
			},
			["item"],
			config.addonID,
		);
	}

	removeItemUpdateObserver() {
		if (this.itemUpdateObserver !== undefined) {
			Zotero.Notifier.unregisterObserver(this.itemUpdateObserver);
			this.itemUpdateObserver = undefined;
		}
	}
}
