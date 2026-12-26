import { IconEdit, IconTrash } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { useState } from "react";
import { Alert } from "react-bootstrap";
import Modal from "react-bootstrap/Modal";
import { Button, Loading } from "src/components";
import { deleteGlobalIndex, renameGlobalIndex } from "./api";
import { ColoredIndexBadge } from "./ColoredIndexBadge";
import { ct } from "./i18n";
import { sanitizeHexColor } from "./types";
import { PROXY_INDEXES_QUERY_KEY, useIndexesSummary } from "./useProxyPages";

const showIndexesManagerModal = () => {
	EasyModal.show(IndexesManagerModal, {});
};

const IndexesManagerModal = EasyModal.create(({ visible, remove }: InnerModalProps) => {
	const queryClient = useQueryClient();
	const { data: indexes = [], isLoading, error } = useIndexesSummary();
	const [editingKey, setEditingKey] = useState<string | null>(null);
	const [draftText, setDraftText] = useState("");
	const [draftColor, setDraftColor] = useState("#206bc4");
	const [busy, setBusy] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);

	const refresh = () => {
		queryClient.invalidateQueries({ queryKey: PROXY_INDEXES_QUERY_KEY });
		queryClient.invalidateQueries({ queryKey: ["proxy-hosts"] });
	};

	const handleSave = async (oldText: string) => {
		if (!draftText.trim()) {
			return;
		}
		setBusy(true);
		setActionError(null);
		try {
			await renameGlobalIndex({
				oldText,
				newText: draftText.trim(),
				newColor: sanitizeHexColor(draftColor),
			});
			setEditingKey(null);
			refresh();
		} catch (err: any) {
			setActionError(err?.message || "Rename failed");
		} finally {
			setBusy(false);
		}
	};

	const handleDelete = async (text: string) => {
		setBusy(true);
		setActionError(null);
		try {
			await deleteGlobalIndex(text);
			refresh();
		} catch (err: any) {
			setActionError(err?.message || "Delete failed");
		} finally {
			setBusy(false);
		}
	};

	return (
		<Modal show={visible} onHide={remove} size="lg" centered>
			<Modal.Header closeButton>
				<Modal.Title>{ct("indexes.manage")}</Modal.Title>
			</Modal.Header>
			<Modal.Body>
				{error ? <Alert variant="danger">{error.message}</Alert> : null}
				{actionError ? <Alert variant="danger">{actionError}</Alert> : null}

				{isLoading ? (
					<Loading noLogo />
				) : indexes.length === 0 ? (
					<div className="text-muted py-3">{ct("indexes.empty")}</div>
				) : (
					<div className="list-group">
						{indexes.map((item) => {
							const isEditing = editingKey === item.text;
							return (
								<div key={item.text} className="list-group-item">
									{isEditing ? (
										<div className="d-flex flex-wrap align-items-center gap-2">
											<input
												type="text"
												className="form-control form-control-sm"
												style={{ maxWidth: "200px" }}
												value={draftText}
												maxLength={40}
												onChange={(e) => setDraftText(e.target.value)}
											/>
											<input
												type="color"
												className="form-control form-control-color form-control-sm"
												value={sanitizeHexColor(draftColor)}
												onChange={(e) => setDraftColor(e.target.value)}
											/>
											<ColoredIndexBadge
												text={draftText.trim() || item.text}
												color={draftColor}
												size="md"
											/>
											<div className="ms-auto d-flex gap-1">
												<Button
													size="sm"
													type="button"
													disabled={busy}
													onClick={() => setEditingKey(null)}
												>
													{ct("pages.cancel")}
												</Button>
												<Button
													size="sm"
													type="button"
													className="btn-lime"
													disabled={busy || !draftText.trim()}
													onClick={() => handleSave(item.text)}
												>
													{ct("indexes.rename")}
												</Button>
											</div>
										</div>
									) : (
										<div className="d-flex align-items-center justify-content-between gap-2">
											<div className="d-flex align-items-center gap-2">
												<ColoredIndexBadge text={item.text} color={item.color} size="md" />
												<span className="badge bg-secondary-lt">
													{ct("pages.hostsCount", { count: item.count })}
												</span>
											</div>
											<div className="d-flex gap-1">
												<button
													type="button"
													className="btn btn-sm btn-ghost-secondary"
													disabled={busy}
													onClick={() => {
														setEditingKey(item.text);
														setDraftText(item.text);
														setDraftColor(item.color);
													}}
												>
													<IconEdit size={15} />
												</button>
												<button
													type="button"
													className="btn btn-sm btn-ghost-danger"
													title={ct("indexes.deleteAll")}
													disabled={busy}
													onClick={() => handleDelete(item.text)}
												>
													<IconTrash size={15} />
												</button>
											</div>
										</div>
									)}
								</div>
							);
						})}
					</div>
				)}
			</Modal.Body>
			<Modal.Footer>
				<Button type="button" onClick={remove}>
					{ct("pages.close")}
				</Button>
			</Modal.Footer>
		</Modal>
	);
});

export { showIndexesManagerModal };
