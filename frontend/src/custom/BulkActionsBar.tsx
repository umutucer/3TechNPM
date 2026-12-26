import { IconPlus, IconPower, IconTrash, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { type BulkOperationPayload, runBulkProxyHostAction } from "./api";
import { ct } from "./i18n";
import { PRESET_COLORS, type ProxyPage } from "./types";

interface BulkActionsBarProps {
	selectedIds: number[];
	pages: ProxyPage[];
	onClearSelection: () => void;
	onCompleted: () => void;
}

export function BulkActionsBar({ selectedIds, pages, onClearSelection, onCompleted }: BulkActionsBarProps) {
	const [targetPageId, setTargetPageId] = useState(pages[0]?.id ?? "");
	const [indexText, setIndexText] = useState("");
	const [indexColor, setIndexColor] = useState<string>(PRESET_COLORS[1]);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState<string | null>(null);

	if (selectedIds.length === 0) {
		return null;
	}

	const runAction = async (payload: Omit<BulkOperationPayload, "hostIds">) => {
		setBusy(true);
		setMessage(null);
		try {
			const res = await runBulkProxyHostAction({ ...payload, hostIds: selectedIds });
			setMessage(ct("bulk.success", { count: res.updatedIds.length }));
			onCompleted();
		} catch (err: any) {
			setMessage(err?.message || "Error");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="d-flex flex-wrap align-items-center gap-2 px-3 py-2 bg-lime-lt border-bottom">
			<span className="badge bg-lime text-white">{ct("bulk.selected", { count: selectedIds.length })}</span>

			<div className="d-flex align-items-center gap-1">
				<select
					className="form-select form-select-sm w-auto"
					value={targetPageId || pages[0]?.id || ""}
					disabled={busy}
					onChange={(e) => setTargetPageId(e.target.value)}
				>
					{pages.map((p) => (
						<option key={p.id} value={p.id}>
							{p.name}
						</option>
					))}
				</select>
				<button
					type="button"
					className="btn btn-sm btn-outline-primary"
					disabled={busy || !pages.length}
					onClick={() => runAction({ action: "move_page", pageId: targetPageId || pages[0]?.id })}
				>
					{ct("bulk.apply")}
				</button>
			</div>

			<div className="d-flex align-items-center gap-1">
				<input
					type="text"
					className="form-control form-control-sm"
					style={{ width: "120px" }}
					value={indexText}
					maxLength={40}
					placeholder={ct("bulk.addIndex")}
					disabled={busy}
					onChange={(e) => setIndexText(e.target.value)}
				/>
				<input
					type="color"
					className="form-control form-control-color form-control-sm"
					value={indexColor}
					disabled={busy}
					onChange={(e) => setIndexColor(e.target.value)}
				/>
				<button
					type="button"
					className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
					disabled={busy || !indexText.trim()}
					onClick={() =>
						runAction({ action: "add_index", index: { text: indexText.trim(), color: indexColor } })
					}
				>
					<IconPlus size={14} />
				</button>
				<button
					type="button"
					className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
					title={ct("bulk.removeIndex")}
					disabled={busy || !indexText.trim()}
					onClick={() => runAction({ action: "remove_index", text: indexText.trim() })}
				>
					<IconTrash size={14} />
				</button>
			</div>

			<button
				type="button"
				className="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1"
				disabled={busy}
				onClick={() => runAction({ action: "enable" })}
			>
				<IconPower size={14} />
				<span>{ct("bulk.enable")}</span>
			</button>
			<button
				type="button"
				className="btn btn-sm btn-outline-warning d-inline-flex align-items-center gap-1"
				disabled={busy}
				onClick={() => runAction({ action: "disable" })}
			>
				<IconPower size={14} />
				<span>{ct("bulk.disable")}</span>
			</button>

			{message ? <span className="small fw-semibold ms-1">{message}</span> : null}

			<button
				type="button"
				className="btn btn-sm btn-ghost-secondary ms-auto d-inline-flex align-items-center gap-1"
				onClick={onClearSelection}
			>
				<IconX size={14} />
				<span>{ct("bulk.clear")}</span>
			</button>
		</div>
	);
}
