import { IconSearch, IconSettings, IconTags, IconX } from "@tabler/icons-react";
import { Button, HasPermission } from "src/components";
import { MANAGE, PROXY_HOSTS } from "src/modules/Permissions";
import { ColoredIndexBadge } from "./ColoredIndexBadge";
import { ct } from "./i18n";
import { showIndexesManagerModal } from "./IndexesManagerModal";
import { showProxyPagesModal } from "./ProxyPagesModal";
import { type ColoredIndex, getContrastTextColor, type IndexMatchMode, type ProxyPage, sanitizeHexColor } from "./types";

interface ProxyPageTabsProps {
	pages: ProxyPage[];
	activePage?: ProxyPage;
	pageCounts: Record<string, number>;
	onSelectPage: (page: ProxyPage) => void;
	searchQuery: string;
	selectedIndexes?: string[];
	indexMatchMode?: IndexMatchMode;
	onToggleMatchMode?: (mode: IndexMatchMode) => void;
	resultCount: number;
	onClearSearch: () => void;
	availableIndexes: ColoredIndex[];
	onIndexClick: (text: string) => void;
}

export function ProxyPageTabs({
	pages,
	activePage,
	pageCounts,
	onSelectPage,
	searchQuery,
	selectedIndexes = [],
	indexMatchMode = "any",
	onToggleMatchMode,
	resultCount,
	onClearSearch,
	availableIndexes,
	onIndexClick,
}: ProxyPageTabsProps) {
	const isCrossPageSearch = searchQuery.trim().length > 0 || selectedIndexes.length > 0;
	const selectedSet = new Set(selectedIndexes.map((s) => s.toLowerCase()));

	return (
		<div className="border-bottom">
			<div className="d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 pt-2 pb-2">
				<div className="d-flex flex-wrap align-items-center gap-2" role="tablist" aria-label={ct("pages.title")}>
					{pages.map((page) => {
						const isActive = !isCrossPageSearch && activePage?.id === page.id;
						const pageColor = sanitizeHexColor(page.color);
						const count = pageCounts[page.id] ?? 0;
						const countFg = isActive ? getContrastTextColor(pageColor) : undefined;

						return (
							<button
								key={page.id}
								type="button"
								role="tab"
								aria-selected={isActive}
								onClick={() => {
									if (isCrossPageSearch) {
										onClearSearch();
									}
									onSelectPage(page);
								}}
								className={`btn btn-sm d-inline-flex align-items-center gap-2 ${
									isActive ? "fw-semibold shadow-sm" : "btn-ghost-secondary"
								}`}
								style={
									isActive
										? {
												borderColor: pageColor,
												borderBottomWidth: "3px",
												backgroundColor: `${pageColor}18`,
												color: "inherit",
											}
										: {
												borderColor: "transparent",
												borderBottomWidth: "3px",
											}
								}
							>
								<span
									className="rounded-circle d-inline-block flex-shrink-0"
									style={{ width: "10px", height: "10px", backgroundColor: pageColor }}
									aria-hidden="true"
								/>
								<span>{page.name}</span>
								<span
									className={`badge rounded-pill ${isActive ? "" : "bg-secondary-lt"}`}
									style={isActive ? { backgroundColor: pageColor, color: countFg } : undefined}
								>
									{count}
								</span>
							</button>
						);
					})}
				</div>
				<HasPermission section={PROXY_HOSTS} permission={MANAGE} hideError>
					<div className="d-flex flex-wrap gap-1">
						<Button
							size="sm"
							type="button"
							className="d-inline-flex align-items-center gap-1"
							onClick={() => showIndexesManagerModal()}
						>
							<IconTags size={15} />
							<span>{ct("indexes.manage")}</span>
						</Button>
						<Button
							size="sm"
							type="button"
							className="d-inline-flex align-items-center gap-1"
							onClick={() => showProxyPagesModal()}
						>
							<IconSettings size={15} />
							<span>{ct("pages.manage")}</span>
						</Button>
					</div>
				</HasPermission>
			</div>

			{availableIndexes.length > 0 ? (
				<div className="d-flex flex-wrap align-items-center gap-1 px-3 pb-2">
					<span className="text-muted small me-1">{ct("pages.filterByIndex")}:</span>
					{availableIndexes.map((idx) => {
						const isActive =
							selectedSet.has(idx.text.toLowerCase()) ||
							(selectedSet.size === 0 && searchQuery.trim().toLowerCase() === idx.text.toLowerCase());
						return (
							<ColoredIndexBadge
								key={`${idx.text}-${idx.color}`}
								text={idx.text}
								color={idx.color}
								active={isActive}
								onClick={() => onIndexClick(idx.text)}
							/>
						);
					})}
					{selectedIndexes.length >= 2 && onToggleMatchMode ? (
						<button
							type="button"
							className="btn btn-sm btn-outline-secondary py-0 px-2 ms-1"
							onClick={() => onToggleMatchMode(indexMatchMode === "all" ? "any" : "all")}
						>
							{indexMatchMode === "all" ? ct("pages.matchAll") : ct("pages.matchAny")}
						</button>
					) : null}
				</div>
			) : null}

			{isCrossPageSearch ? (
				<div className="d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 py-2 bg-primary-lt border-top small">
					<div className="d-flex align-items-center gap-2">
						<IconSearch size={14} />
						<span className="fw-semibold">{ct("pages.crossPageSearching")}</span>
						<span className="text-muted">({ct("pages.crossPageResults", { count: resultCount })})</span>
					</div>
					<button
						type="button"
						className="btn btn-sm btn-ghost-secondary py-0 px-2 d-inline-flex align-items-center gap-1"
						onClick={onClearSearch}
					>
						<IconX size={14} />
						<span>{ct("pages.clearFilter")}</span>
					</button>
				</div>
			) : null}
		</div>
	);
}
