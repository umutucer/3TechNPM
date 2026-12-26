import { IconHelp, IconSearch } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import Alert from "react-bootstrap/Alert";
import { deleteRedirectionHost, toggleRedirectionHost } from "src/api/backend";
import { Button, HasPermission, LoadingPage } from "src/components";
import { useRedirectionHosts } from "src/hooks";
// [3TECH-CUSTOM] Page tabs, URL filters, and colored string indexes
import { ProxyPageTabs } from "src/custom/ProxyPageTabs";
import {
	collectExistingIndexes,
	getHostPageId,
	matchesIndexFilter,
	matchesRedirectionHostSearch,
} from "src/custom/types";
import { useProxyPageNavigation, useProxyPages } from "src/custom/useProxyPages";
import { T } from "src/locale";
import { showDeleteConfirmModal, showHelpModal, showRedirectionHostModal } from "src/modals";
import { MANAGE, REDIRECTION_HOSTS } from "src/modules/Permissions";
import { showObjectSuccess } from "src/notifications";
import Table from "./Table";

export default function TableWrapper() {
	const queryClient = useQueryClient();
	const { isFetching, isLoading, isError, error, data } = useRedirectionHosts(["owner", "certificate"]);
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
		await deleteRedirectionHost(id);
		showObjectSuccess("redirection-host", "deleted");
	};

	const handleDisableToggle = async (id: number, enabled: boolean) => {
		await toggleRedirectionHost(id, enabled);
		queryClient.invalidateQueries({ queryKey: ["redirection-hosts"] });
		queryClient.invalidateQueries({ queryKey: ["redirection-host", id] });
		showObjectSuccess("redirection-host", enabled ? "enabled" : "disabled");
	};

	// [3TECH-CUSTOM] Cross-page search/index filter when active; single-page filter otherwise
	const normalizedSearch = search.toLowerCase().trim();
	const isCrossPageSearch = normalizedSearch.length > 0 || selectedIndexes.length > 0;
	let displayedHosts = data ?? [];
	if (isCrossPageSearch && data) {
		displayedHosts = data.filter(
			(item) =>
				matchesRedirectionHostSearch(item, normalizedSearch, pages) &&
				matchesIndexFilter(item, selectedIndexes, indexMatchMode),
		);
	} else if (data && activePage) {
		displayedHosts = data.filter((item) => getHostPageId(item, pages) === activePage.id);
	}

	return (
		<div className="card mt-4">
			<div className="card-status-top bg-yellow" />
			<div className="card-table">
				<div className="card-header">
					<div className="row w-full">
						<div className="col">
							<h2 className="mt-1 mb-0">
								<T id="redirection-hosts" />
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
								<Button size="sm" onClick={() => showHelpModal("RedirectionHosts", "yellow")}>
									<IconHelp size={20} />
								</Button>
								<HasPermission section={REDIRECTION_HOSTS} permission={MANAGE} hideError>
									{data?.length ? (
										<Button
											size="sm"
											className="btn-yellow"
											onClick={() => showRedirectionHostModal("new", { defaultPageId: activePage?.id })}
										>
											<T id="object.add" tData={{ object: "redirection-host" }} />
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
					isFiltered={isCrossPageSearch}
					isFetching={isFetching}
					pages={pages}
					showPageBadge={isCrossPageSearch}
					onIndexClick={toggleIndexFilter}
					onEdit={(id: number) => showRedirectionHostModal(id)}
					onDelete={(id: number) =>
						showDeleteConfirmModal({
							title: <T id="object.delete" tData={{ object: "redirection-host" }} />,
							onConfirm: () => handleDelete(id),
							invalidations: [["redirection-hosts"], ["redirection-host", id]],
							children: <T id="object.delete.content" tData={{ object: "redirection-host" }} />,
						})
					}
					onDisableToggle={handleDisableToggle}
					onNew={() => showRedirectionHostModal("new", { defaultPageId: activePage?.id })}
				/>
			</div>
		</div>
	);
}
