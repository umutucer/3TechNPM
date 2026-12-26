import { IconPlus } from "@tabler/icons-react";
import { useFormikContext } from "formik";
import { type KeyboardEvent, useState } from "react";
import { ColoredIndexBadge } from "./ColoredIndexBadge";
import { DockerTargetPicker } from "./DockerTargetPicker";
import { ct } from "./i18n";
import { type ColoredIndex, PRESET_COLORS, type ProxyPage, sanitizeHexColor } from "./types";

interface ProxyHostMetaFieldsProps {
	pages: ProxyPage[];
	existingIndexes: ColoredIndex[];
	showDockerPicker?: boolean;
	forwardHostField?: string;
	forwardPortField?: string;
	compact?: boolean;
}

export function ProxyHostMetaFields({
	pages,
	existingIndexes,
	showDockerPicker = true,
	forwardHostField = "forwardHost",
	forwardPortField = "forwardPort",
	compact = false,
}: ProxyHostMetaFieldsProps) {
	const { values, setFieldValue } = useFormikContext<any>();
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
		<div className={compact ? "" : "my-3"}>
			{pages.length > 0 ? (
				<div className={compact ? "mb-3" : "mb-3"}>
					<label
						className="form-label mb-1"
						htmlFor="proxyHostPageId"
						title={compact ? ct("pages.selectHelp") : undefined}
					>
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
					{!compact ? <div className="form-hint">{ct("pages.selectHelp")}</div> : null}
				</div>
			) : null}

			<div className="mb-3">
				<label
					className="form-label mb-1"
					htmlFor="proxyHostIndexInput"
					title={compact ? ct("indexes.help") : undefined}
				>
					{ct("indexes.label")}
				</label>

				{indexes.length > 0 ? (
					<div className="d-flex flex-wrap gap-1 mb-2">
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

				<div className="input-group input-group-sm flex-nowrap">
					<input
						id="proxyHostIndexInput"
						type="text"
						className="form-control"
						value={draftText}
						maxLength={40}
						placeholder={ct("indexes.placeholder")}
						onChange={(e) => setDraftText(e.target.value)}
						onKeyDown={handleKeyDown}
					/>
					<input
						type="color"
						className="form-control form-control-color"
						style={{ maxWidth: "38px", padding: "2px" }}
						value={sanitizeHexColor(draftColor)}
						title={ct("indexes.colorPicker")}
						onChange={(e) => setDraftColor(e.target.value)}
					/>
					<button
						type="button"
						className="btn btn-outline-secondary d-inline-flex align-items-center gap-1"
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
									width: "16px",
									height: "16px",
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
						<div
							className="d-flex flex-wrap gap-1"
							style={{ maxHeight: "72px", overflowY: "auto" }}
						>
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

				{!compact ? <div className="form-hint">{ct("indexes.help")}</div> : null}
			</div>

			<div className={showDockerPicker ? "mb-2" : "mb-0"}>
				<label className="form-label mb-1" htmlFor="proxyHostNotes">
					{ct("notes.label")}
				</label>
				<textarea
					id="proxyHostNotes"
					className="form-control form-control-sm"
					rows={compact ? 3 : 2}
					maxLength={500}
					placeholder={ct("notes.placeholder")}
					value={typeof values?.meta?.notes === "string" ? values.meta.notes : ""}
					onChange={(e) => setFieldValue("meta.notes", e.target.value)}
				/>
			</div>

			{showDockerPicker ? (
				<DockerTargetPicker
					forwardHostField={forwardHostField}
					forwardPortField={forwardPortField}
					className="mt-2"
				/>
			) : null}
		</div>
	);
}
