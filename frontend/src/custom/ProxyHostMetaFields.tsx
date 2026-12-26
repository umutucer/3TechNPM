import { IconPlus } from "@tabler/icons-react";
import { useFormikContext } from "formik";
import { type KeyboardEvent, useState } from "react";
import { ColoredIndexBadge } from "./ColoredIndexBadge";
import { ct } from "./i18n";
import { type ColoredIndex, PRESET_COLORS, type ProxyPage, sanitizeHexColor } from "./types";
import { useDockerTargets } from "./useProxyPages";

interface ProxyHostMetaFieldsProps {
	pages: ProxyPage[];
	existingIndexes: ColoredIndex[];
	showDockerPicker?: boolean;
	forwardHostField?: string;
	forwardPortField?: string;
}

export function ProxyHostMetaFields({
	pages,
	existingIndexes,
	showDockerPicker = true,
	forwardHostField = "forwardHost",
	forwardPortField = "forwardPort",
}: ProxyHostMetaFieldsProps) {
	const { values, setFieldValue } = useFormikContext<any>();
	const { data: dockerDiscovery } = useDockerTargets({ enabled: showDockerPicker });
	const [draftText, setDraftText] = useState("");
	const [draftColor, setDraftColor] = useState<string>(PRESET_COLORS[1]);

	const currentPageId =
		values?.meta?.proxyPageId && pages.some((p) => p.id === values.meta.proxyPageId)
			? values.meta.proxyPageId
			: (pages[0]?.id ?? "default");
	const selectedPage = pages.find((p) => p.id === currentPageId) ?? pages[0];
	const indexes: ColoredIndex[] = Array.isArray(values?.meta?.proxyIndexes) ? values.meta.proxyIndexes : [];

	const addIndex = (text: string, color: string) => {
		const trimmed = text.trim();
		if (!trimmed) {
			return;
		}
		if (indexes.some((item) => item.text.toLowerCase() === trimmed.toLowerCase())) {
			return;
		}
		const nextIndexes: ColoredIndex[] = [
			...indexes,
			{
				text: trimmed,
				color: sanitizeHexColor(color),
			},
		];
		setFieldValue("meta.proxyIndexes", nextIndexes);
	};

	const handleAddClick = () => {
		addIndex(draftText, draftColor);
		setDraftText("");
	};

	const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter") {
			e.preventDefault();
			e.stopPropagation();
			handleAddClick();
		}
	};

	const handleRemove = (text: string) => {
		const nextIndexes = indexes.filter((item) => item.text.toLowerCase() !== text.toLowerCase());
		setFieldValue("meta.proxyIndexes", nextIndexes);
	};

	const suggestions = existingIndexes.filter(
		(candidate) => !indexes.some((assigned) => assigned.text.toLowerCase() === candidate.text.toLowerCase()),
	);

	return (
		<div className="my-3">
			{pages.length > 0 ? (
				<div className="mb-3">
					<label className="form-label" htmlFor="proxyHostPageId">
						{ct("pages.selectLabel")}
					</label>
					<div className="input-group">
						<span className="input-group-text">
							<span
								className="rounded-circle d-inline-block"
								style={{
									width: "12px",
									height: "12px",
									backgroundColor: sanitizeHexColor(selectedPage?.color),
								}}
								aria-hidden="true"
							/>
						</span>
						<select
							id="proxyHostPageId"
							className="form-select"
							value={currentPageId}
							onChange={(e) => setFieldValue("meta.proxyPageId", e.target.value)}
						>
							{pages.map((page, index) => (
								<option key={page.id} value={page.id}>
									{page.name}
									{index === 0 ? ` (${ct("pages.default")})` : ""} — ?page={page.slug}
								</option>
							))}
						</select>
					</div>
					<div className="form-hint">{ct("pages.selectHelp")}</div>
				</div>
			) : null}

			<div className="mb-3">
				<label className="form-label" htmlFor="proxyHostIndexInput">
					{ct("indexes.label")}
				</label>

				{indexes.length > 0 ? (
					<div className="d-flex flex-wrap gap-2 mb-2">
						{indexes.map((item) => (
							<ColoredIndexBadge
								key={item.text}
								text={item.text}
								color={item.color}
								size="md"
								onRemove={() => handleRemove(item.text)}
							/>
						))}
					</div>
				) : null}

				<div className="d-flex flex-wrap align-items-center gap-2">
					<input
						id="proxyHostIndexInput"
						type="text"
						className="form-control form-control-sm flex-grow-1"
						style={{ minWidth: "180px" }}
						value={draftText}
						maxLength={40}
						placeholder={ct("indexes.placeholder")}
						onChange={(e) => setDraftText(e.target.value)}
						onKeyDown={handleKeyDown}
					/>
					<input
						type="color"
						className="form-control form-control-color form-control-sm"
						value={sanitizeHexColor(draftColor)}
						title={ct("indexes.colorPicker")}
						onChange={(e) => setDraftColor(e.target.value)}
					/>
					<button
						type="button"
						className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
						onClick={handleAddClick}
						disabled={!draftText.trim()}
					>
						<IconPlus size={14} />
						<span>{ct("indexes.add")}</span>
					</button>
				</div>

				<div className="d-flex flex-wrap align-items-center gap-1 mt-2">
					{PRESET_COLORS.map((preset) => {
						const isSelected = draftColor.toLowerCase() === preset.toLowerCase();
						return (
							<button
								key={preset}
								type="button"
								aria-label={preset}
								title={preset}
								className="rounded-circle border-0 p-0"
								style={{
									width: "18px",
									height: "18px",
									backgroundColor: preset,
									outline: isSelected ? "2px solid currentColor" : "none",
									outlineOffset: "1px",
								}}
								onClick={() => setDraftColor(preset)}
							/>
						);
					})}
				</div>

				{suggestions.length > 0 ? (
					<div className="mt-2">
						<div className="text-muted small mb-1">{ct("indexes.suggestions")}</div>
						<div className="d-flex flex-wrap gap-1">
							{suggestions.map((item) => (
								<ColoredIndexBadge
									key={`${item.text}-${item.color}`}
									text={item.text}
									color={item.color}
									onClick={() => addIndex(item.text, item.color)}
								/>
							))}
						</div>
					</div>
				) : null}

				<div className="form-hint">{ct("indexes.help")}</div>
			</div>

			<div className="mb-3">
				<label className="form-label" htmlFor="proxyHostNotes">
					{ct("notes.label")}
				</label>
				<textarea
					id="proxyHostNotes"
					className="form-control form-control-sm"
					rows={2}
					maxLength={500}
					placeholder={ct("notes.placeholder")}
					value={typeof values?.meta?.notes === "string" ? values.meta.notes : ""}
					onChange={(e) => setFieldValue("meta.notes", e.target.value)}
				/>
			</div>

			{showDockerPicker && dockerDiscovery?.available && dockerDiscovery.targets.length > 0 ? (
				<div className="mb-3">
					<div className="form-label small text-muted mb-1">{ct("docker.label")}</div>
					<div className="d-flex flex-wrap gap-1">
						{dockerDiscovery.targets.flatMap((target) => {
							const host = target.ipAddress || target.name;
							const ports = target.ports.length > 0 ? target.ports : [80];
							return ports.map((port) => (
								<button
									key={`${target.id}-${port}`}
									type="button"
									className="btn btn-sm btn-outline-secondary py-0 px-2"
									title={ct("docker.use", { host, port })}
									onClick={() => {
										setFieldValue(forwardHostField, host);
										setFieldValue(forwardPortField, port);
									}}
								>
									{target.name}:{port}
								</button>
							));
						})}
					</div>
				</div>
			) : null}
		</div>
	);
}
