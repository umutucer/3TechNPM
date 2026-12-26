import { IconArrowDown, IconArrowUp, IconEdit, IconPlus, IconTrash } from "@tabler/icons-react";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { type FormEvent, useMemo, useState } from "react";
import { Alert } from "react-bootstrap";
import Modal from "react-bootstrap/Modal";
import { Button, Loading } from "src/components";
import { useProxyHosts, useUser, useUsers } from "src/hooks";
import { ct } from "./i18n";
import {
	DEFAULT_PAGE_COLOR,
	getContrastTextColor,
	getHostPageId,
	PRESET_COLORS,
	type ProxyPage,
	sanitizeHexColor,
	slugifyPageName,
} from "./types";
import {
	useCreateProxyPage,
	useDeleteProxyPage,
	useProxyPages,
	useReorderProxyPages,
	useUpdateProxyPage,
} from "./useProxyPages";

const showProxyPagesModal = () => {
	EasyModal.show(ProxyPagesModal, {});
};

const ProxyPagesModal = EasyModal.create(({ visible, remove }: InnerModalProps) => {
	const { data: pages = [], isLoading, error } = useProxyPages();
	const { data: hosts = [] } = useProxyHosts(["owner", "access_list", "certificate"]);
	const { data: currentUser } = useUser("me");
	const isAdmin = Boolean(currentUser?.roles?.includes("admin"));
	const { data: users = [] } = useUsers(undefined, { enabled: isAdmin });
	const createMutation = useCreateProxyPage();
	const updateMutation = useUpdateProxyPage();
	const reorderMutation = useReorderProxyPages();
	const deleteMutation = useDeleteProxyPage();

	const [editingId, setEditingId] = useState<string | null>(null);
	const [name, setName] = useState("");
	const [slug, setSlug] = useState("");
	const [slugTouched, setSlugTouched] = useState(false);
	const [color, setColor] = useState<string>(DEFAULT_PAGE_COLOR);
	const [allowedUserIds, setAllowedUserIds] = useState<number[]>([]);
	const [formError, setFormError] = useState<string | null>(null);
	const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

	const pageCounts = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const page of pages) {
			counts[page.id] = 0;
		}
		for (const host of hosts) {
			const pageId = getHostPageId(host, pages);
			counts[pageId] = (counts[pageId] ?? 0) + 1;
		}
		return counts;
	}, [hosts, pages]);

	const resetForm = () => {
		setEditingId(null);
		setName("");
		setSlug("");
		setSlugTouched(false);
		setColor(DEFAULT_PAGE_COLOR);
		setAllowedUserIds([]);
		setFormError(null);
	};

	const startEdit = (page: ProxyPage) => {
		setEditingId(page.id);
		setName(page.name);
		setSlug(page.slug);
		setSlugTouched(true);
		setColor(sanitizeHexColor(page.color));
		setAllowedUserIds(Array.isArray(page.allowedUserIds) ? page.allowedUserIds : []);
		setFormError(null);
		setConfirmDeleteId(null);
	};

	const handleNameChange = (value: string) => {
		setName(value);
		if (!slugTouched) {
			setSlug(value.trim() ? slugifyPageName(value) : "");
		}
	};

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		setFormError(null);
		const trimmedName = name.trim();
		if (!trimmedName) {
			setFormError(ct("pages.nameRequired"));
			return;
		}

		const payload = {
			name: trimmedName,
			slug: slug.trim() ? slugifyPageName(slug) : undefined,
			color: sanitizeHexColor(color),
			...(isAdmin ? { allowedUserIds } : {}),
		};

		try {
			if (editingId) {
				await updateMutation.mutateAsync({ id: editingId, payload });
			} else {
				await createMutation.mutateAsync(payload);
			}
			resetForm();
		} catch (err: any) {
			setFormError(err?.message || "Error");
		}
	};

	const handleMove = async (index: number, direction: -1 | 1) => {
		const targetIndex = index + direction;
		if (targetIndex < 0 || targetIndex >= pages.length) {
			return;
		}
		setFormError(null);
		const nextOrder = pages.map((p) => p.id);
		const [moved] = nextOrder.splice(index, 1);
		nextOrder.splice(targetIndex, 0, moved);
		try {
			await reorderMutation.mutateAsync(nextOrder);
		} catch (err: any) {
			setFormError(err?.message || "Error");
		}
	};

	const handleDelete = async (id: string) => {
		setFormError(null);
		try {
			await deleteMutation.mutateAsync(id);
			if (editingId === id) {
				resetForm();
			}
			setConfirmDeleteId(null);
		} catch (err: any) {
			setFormError(err?.message || "Error");
		}
	};

	const isBusy =
		createMutation.isPending || updateMutation.isPending || reorderMutation.isPending || deleteMutation.isPending;
	const previewColor = sanitizeHexColor(color);
	const previewSlug = slug.trim() ? slugifyPageName(slug) : name.trim() ? slugifyPageName(name) : "page";

	return (
		<Modal show={visible} onHide={remove} size="lg" centered>
			<Modal.Header closeButton>
				<Modal.Title>{ct("pages.title")}</Modal.Title>
			</Modal.Header>
			<Modal.Body>
				{error ? <Alert variant="danger">{error.message}</Alert> : null}
				{formError ? (
					<Alert variant="danger" dismissible onClose={() => setFormError(null)}>
						{formError}
					</Alert>
				) : null}

				{isLoading ? (
					<Loading noLogo />
				) : (
					<>
						<div className="list-group mb-4">
							{pages.length === 0 ? (
								<div className="list-group-item text-muted">{ct("pages.empty")}</div>
							) : (
								pages.map((page, index) => {
									const pageColor = sanitizeHexColor(page.color);
									const isDefault = index === 0;
									const isLastRemaining = pages.length <= 1;
									const isConfirming = confirmDeleteId === page.id;
									const fallbackPage = index === 0 ? pages[1] : pages[0];
									const hostCount = pageCounts[page.id] ?? 0;

									return (
										<div key={page.id} className="list-group-item">
											<div className="d-flex flex-wrap align-items-center gap-2 justify-content-between">
												<div className="d-flex align-items-center gap-2 min-w-0">
													<div className="btn-group btn-group-sm" role="group">
														<button
															type="button"
															className="btn btn-icon btn-sm"
															title={ct("pages.moveUp")}
															disabled={index === 0 || isBusy}
															onClick={() => handleMove(index, -1)}
														>
															<IconArrowUp size={14} />
														</button>
														<button
															type="button"
															className="btn btn-icon btn-sm"
															title={ct("pages.moveDown")}
															disabled={index === pages.length - 1 || isBusy}
															onClick={() => handleMove(index, 1)}
														>
															<IconArrowDown size={14} />
														</button>
													</div>
													<span
														className="rounded-circle flex-shrink-0"
														style={{
															width: "14px",
															height: "14px",
															backgroundColor: pageColor,
														}}
														aria-hidden="true"
													/>
													<div className="d-flex flex-wrap align-items-center gap-2">
														<span className="fw-semibold">{page.name}</span>
														{isDefault ? (
															<span
																className="badge rounded-pill"
																style={{
																	backgroundColor: pageColor,
																	color: getContrastTextColor(pageColor),
																}}
															>
																{ct("pages.default")}
															</span>
														) : null}
														<code className="small text-muted">?page={page.slug}</code>
														<span className="badge bg-secondary-lt">
															{ct("pages.hostsCount", { count: hostCount })}
														</span>
														{page.allowedUserIds && page.allowedUserIds.length > 0 ? (
															<span className="badge bg-purple-lt">
																{ct("pages.restrictedBadge", {
																	count: page.allowedUserIds.length,
																})}
															</span>
														) : null}
													</div>
												</div>
												<div className="d-flex align-items-center gap-1">
													<button
														type="button"
														className="btn btn-sm btn-ghost-secondary"
														title={ct("pages.edit")}
														disabled={isBusy}
														onClick={() => startEdit(page)}
													>
														<IconEdit size={15} />
													</button>
													<button
														type="button"
														className="btn btn-sm btn-ghost-danger"
														title={
															isLastRemaining
																? ct("pages.deleteLastDisabled")
																: ct("pages.delete")
														}
														disabled={isLastRemaining || isBusy}
														onClick={() => setConfirmDeleteId(isConfirming ? null : page.id)}
													>
														<IconTrash size={15} />
													</button>
												</div>
											</div>
											{isConfirming && fallbackPage ? (
												<div className="alert alert-warning mt-2 mb-0 py-2 px-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
													<div className="small">
														<div className="fw-semibold">
															{ct("pages.deleteConfirmTitle", { name: page.name })}
														</div>
														<div>
															{ct("pages.deleteConfirmBody", {
																count: hostCount,
																fallback: fallbackPage.name,
															})}
														</div>
													</div>
													<div className="d-flex gap-2">
														<button
															type="button"
															className="btn btn-sm btn-light"
															onClick={() => setConfirmDeleteId(null)}
														>
															{ct("pages.cancel")}
														</button>
														<button
															type="button"
															className="btn btn-sm btn-danger"
															disabled={isBusy}
															onClick={() => handleDelete(page.id)}
														>
															{ct("pages.deleteConfirmAction")}
														</button>
													</div>
												</div>
											) : null}
										</div>
									);
								})
							)}
						</div>

						<form onSubmit={handleSubmit} className="card card-body bg-body-tertiary mb-0">
							<h4 className="mb-3 d-flex align-items-center gap-2">
								{editingId ? <IconEdit size={18} /> : <IconPlus size={18} />}
								<span>{editingId ? ct("pages.edit") : ct("pages.add")}</span>
							</h4>
							<div className="row g-3">
								<div className="col-md-6">
									<label className="form-label" htmlFor="custom-page-name">
										{ct("pages.name")}
									</label>
									<input
										id="custom-page-name"
										type="text"
										className="form-control"
										value={name}
										maxLength={100}
										placeholder={ct("pages.namePlaceholder")}
										onChange={(e) => handleNameChange(e.target.value)}
										required
									/>
								</div>
								<div className="col-md-6">
									<label className="form-label" htmlFor="custom-page-slug">
										{ct("pages.slug")}
									</label>
									<div className="input-group">
										<span className="input-group-text">?page=</span>
										<input
											id="custom-page-slug"
											type="text"
											className="form-control"
											value={slug}
											maxLength={80}
											placeholder={ct("pages.slugPlaceholder")}
											onChange={(e) => {
												setSlugTouched(true);
												setSlug(e.target.value);
											}}
										/>
									</div>
								</div>
								<div className="col-12">
									<label className="form-label" htmlFor="custom-page-color-hex">
										{ct("pages.color")}
									</label>
									<div className="d-flex flex-wrap align-items-center gap-2">
										{PRESET_COLORS.map((preset) => {
											const isSelected = color.toLowerCase() === preset.toLowerCase();
											return (
												<button
													key={preset}
													type="button"
													aria-label={preset}
													title={preset}
													className="rounded-circle border-0 p-0"
													style={{
														width: "24px",
														height: "24px",
														backgroundColor: preset,
														outline: isSelected ? "2px solid currentColor" : "none",
														outlineOffset: "2px",
													}}
													onClick={() => setColor(preset)}
												/>
											);
										})}
										<input
											type="color"
											className="form-control form-control-color"
											value={previewColor}
											title={ct("pages.color")}
											onChange={(e) => setColor(e.target.value)}
										/>
										<input
											id="custom-page-color-hex"
											type="text"
											className="form-control form-control-sm"
											style={{ width: "96px" }}
											value={color}
											onChange={(e) => setColor(e.target.value)}
										/>
										<span className="ms-auto small text-muted">{ct("pages.preview")}:</span>
										<span
											className="btn btn-sm pe-none d-inline-flex align-items-center gap-2"
											style={{
												borderColor: previewColor,
												borderBottomWidth: "3px",
												backgroundColor: `${previewColor}18`,
											}}
										>
											<span
												className="rounded-circle d-inline-block"
												style={{
													width: "10px",
													height: "10px",
													backgroundColor: previewColor,
												}}
											/>
											<span>{name.trim() || ct("pages.name")}</span>
											<code className="small text-muted">?page={previewSlug}</code>
										</span>
									</div>
								</div>
								{isAdmin && users.length > 0 ? (
									<div className="col-12">
										<div className="form-label mb-1">{ct("pages.allowedUsers")}</div>
										<div className="d-flex flex-wrap gap-2">
											{users.map((u) => {
												const uid = u.id;
												if (!uid) return null;
												const checked = allowedUserIds.includes(uid);
												return (
													<label key={uid} className="form-check form-check-inline mb-0">
														<input
															type="checkbox"
															className="form-check-input"
															checked={checked}
															onChange={() =>
																setAllowedUserIds((prev) =>
																	checked
																		? prev.filter((id) => id !== uid)
																		: [...prev, uid],
																)
															}
														/>
														<span className="form-check-label small">
															{u.nickname || u.name || u.email}
														</span>
													</label>
												);
											})}
										</div>
									</div>
								) : null}
							</div>
							<div className="d-flex justify-content-end gap-2 mt-3">
								{editingId ? (
									<Button type="button" onClick={resetForm} disabled={isBusy}>
										{ct("pages.cancel")}
									</Button>
								) : null}
								<Button type="submit" className="btn-lime" isLoading={isBusy} disabled={isBusy}>
									{editingId ? ct("pages.save") : ct("pages.create")}
								</Button>
							</div>
						</form>
					</>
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

export { showProxyPagesModal };
