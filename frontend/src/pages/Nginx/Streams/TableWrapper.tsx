import { IconHelp, IconSearch } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import Alert from "react-bootstrap/Alert";
import { deleteStream, toggleStream } from "src/api/backend";
import { Button, HasPermission, LoadingPage } from "src/components";
import { useStreams } from "src/hooks";
// [3TECH-CUSTOM] Page tabs, URL filters, and colored string indexes
import { ProxyPageTabs } from "src/custom/ProxyPageTabs";
import { collectExistingIndexes, getHostPageId, matchesIndexFilter, matchesStreamSearch } from "src/custom/types";
import { useProxyPageNavigation, useProxyPages } from "src/custom/useProxyPages";
import { T } from "src/locale";
import { showDeleteConfirmModal, showHelpModal, showStreamModal } from "src/modals";
import { MANAGE, STREAMS } from "src/modules/Permissions";
import { showObjectSuccess } from "src/notifications";
import Table from "./Table";

export default function TableWrapper() {
	const queryClient = useQueryClient();
	const { isFetching, isLoading, isError, error, data } = useStreams(["owner", "certificate"]);
	// [3TECH-CUSTOM] Page management and URL filter state
	const { data: pages = [] } = useProxyPages();
	const {
		activePage,
		selectPage,
		searchQuery: search,
		setSearchQuery: setSearch,
		selectedIndexes,
		toggleIndexFilter,
		indexMatchMode,
		setIndexMatchMode,
		clearFilters,
	} = useProxyPageNavigation(pages);

	const pageCounts = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const page of pages) {
			counts[page.id] = 0;
		}
		for (const host of data ?? []) {
			const pageId = getHostPageId(host, pages);
			counts[pageId] = (counts[pageId] ?? 0) + 1;
		}
		return counts;
	}, [data, pages]);

	const availableIndexes = useMemo(() => collectExistingIndexes(data ?? []), [data]);

	if (isLoading) {
		return <LoadingPage />;
	}

	if (isError) {
		return <Alert variant="danger">{error?.message || "Unknown error"}</Alert>;
	}

	const handleDelete = async (id: number) => {
		await deleteStream(id);
		showObjectSuccess("stream", "deleted");
	};

	const handleDisableToggle = async (id: number, enabled: boolean) => {
		await toggleStream(id, enabled);
		queryClient.invalidateQueries({ queryKey: ["streams"] });
		queryClient.invalidateQueries({ queryKey: ["stream", id] });
		showObjectSuccess("stream", enabled ? "enabled" : "disabled");
	};

	// [3TECH-CUSTOM] Cross-page search/index filter when active; single-page filter otherwise
	const normalizedSearch = search.toLowerCase().trim();
	const isCrossPageSearch = normalizedSearch.length > 0 || selectedIndexes.length > 0;
	let displayedHosts = data ?? [];
	if (isCrossPageSearch && data) {
		displayedHosts = data.filter(
			(item) =>
				matchesStreamSearch(item, normalizedSearch, pages) &&
				matchesIndexFilter(item, selectedIndexes, indexMatchMode),
		);
	} else if (data && activePage) {
		displayedHosts = data.filter((item) => getHostPageId(item, pages) === activePage.id);
	}

	return (
		<div className="card mt-4">
			<div className="card-status-top bg-blue" />
			<div className="card-table">
				<div className="card-header">
					<div className="row w-full">
						<div className="col">
							<h2 className="mt-1 mb-0">
								<T id="streams" />
							</h2>
						</div>
						<div className="col-md-auto col-sm-12">
							<div className="ms-auto d-flex flex-wrap btn-list">
								{data?.length ? (
									<div className="input-group input-group-flat w-auto">
										<span className="input-group-text input-group-text-sm">
											<IconSearch size={16} />
										</span>
										<input
											id="advanced-table-search"
											type="text"
											className="form-control form-control-sm"
											autoComplete="off"
											value={search}
											onChange={(e: any) => setSearch(e.target.value)}
										/>
									</div>
								) : null}
								<Button size="sm" onClick={() => showHelpModal("Streams", "blue")}>
									<IconHelp size={20} />
								</Button>
								<HasPermission section={STREAMS} permission={MANAGE} hideError>
									{data?.length ? (
										<Button
											size="sm"
											className="btn-blue"
											onClick={() => showStreamModal("new", { defaultPageId: activePage?.id })}
										>
											<T id="object.add" tData={{ object: "stream" }} />
										</Button>
									) : null}
								</HasPermission>
							</div>
						</div>
					</div>
				</div>
				{/* [3TECH-CUSTOM] Page tabs and colored index filter chips */}
				{pages.length > 0 ? (
					<ProxyPageTabs
						pages={pages}
						activePage={activePage}
						pageCounts={pageCounts}
						onSelectPage={selectPage}
						searchQuery={search}
						selectedIndexes={selectedIndexes}
						indexMatchMode={indexMatchMode}
						onToggleMatchMode={setIndexMatchMode}
						resultCount={displayedHosts.length}
						onClearSearch={clearFilters}
						availableIndexes={availableIndexes}
						onIndexClick={toggleIndexFilter}
					/>
				) : null}
				<Table
					data={displayedHosts}
					isFetching={isFetching}
					isFiltered={isCrossPageSearch}
					pages={pages}
					showPageBadge={isCrossPageSearch}
					onIndexClick={toggleIndexFilter}
					onEdit={(id: number) => showStreamModal(id)}
					onDelete={(id: number) =>
						showDeleteConfirmModal({
							title: <T id="object.delete" tData={{ object: "stream" }} />,
							onConfirm: () => handleDelete(id),
							invalidations: [["streams"], ["stream", id]],
							children: <T id="object.delete.content" tData={{ object: "stream" }} />,
						})
					}
					onDisableToggle={handleDisableToggle}
					onNew={() => showStreamModal("new", { defaultPageId: activePage?.id })}
				/>
			</div>
		</div>
	);
}
