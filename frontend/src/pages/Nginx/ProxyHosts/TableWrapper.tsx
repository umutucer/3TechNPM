import { IconHelp, IconRefresh, IconSearch } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import Alert from "react-bootstrap/Alert";
import { deleteProxyHost, toggleProxyHost } from "src/api/backend";
import { Button, HasPermission, LoadingPage } from "src/components";
import { useProxyHosts } from "src/hooks";
// [3TECH-CUSTOM] Proxy host page tabs, bulk ops, health/traffic, clone, and colored index helpers
import { BulkActionsBar } from "src/custom/BulkActionsBar";
import { showCloneHostModal } from "src/custom/CloneHostModal";
import { showHostConfigModal } from "src/custom/HostConfigModal";
import { showHostTrafficModal } from "src/custom/HostTrafficModal";
import { showLiveLogsModal } from "src/custom/LiveLogsModal";
import { ProxyPageTabs } from "src/custom/ProxyPageTabs";
import { getProxyHostsHealth, runBulkProxyHostAction, setHostMaintenanceMode } from "src/custom/api";
import { ct } from "src/custom/i18n";
import { collectExistingIndexes, getHostPageId, matchesIndexFilter, matchesProxyHostSearch } from "src/custom/types";
import {
	PROXY_HEALTH_QUERY_KEY,
	useProxyHostsHealth,
	useProxyHostsTraffic,
	useProxyPageNavigation,
	useProxyPages,
} from "src/custom/useProxyPages";
import { T } from "src/locale";
import { showDeleteConfirmModal, showHelpModal, showHostLogsModal, showProxyHostModal } from "src/modals";
import { MANAGE, PROXY_HOSTS } from "src/modules/Permissions";
import { showObjectSuccess } from "src/notifications";
import Table from "./Table";

export default function TableWrapper() {
	const queryClient = useQueryClient();
	const { isFetching, isLoading, isError, error, data } = useProxyHosts(["owner", "access_list", "certificate"]);
	// [3TECH-CUSTOM] Page management, URL filters, bulk selection, health & traffic state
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
	const { data: healthMap = {}, isFetching: isHealthFetching } = useProxyHostsHealth();
	const { data: trafficMap = {} } = useProxyHostsTraffic();
	const [selectedHostIds, setSelectedHostIds] = useState<number[]>([]);
	const [isRefreshingHealth, setIsRefreshingHealth] = useState(false);

	const handleRefreshHealth = async () => {
		setIsRefreshingHealth(true);
		try {
			const fresh = await getProxyHostsHealth(true);
			queryClient.setQueryData(PROXY_HEALTH_QUERY_KEY, fresh);
		} finally {
			setIsRefreshingHealth(false);
		}
	};

	const handleMoveSingleToPage = async (hostId: number, pageId: string) => {
		await runBulkProxyHostAction({ action: "move_page", hostIds: [hostId], pageId });
		queryClient.invalidateQueries({ queryKey: ["proxy-hosts"] });
		showObjectSuccess("proxy-host", "saved");
	};

	const handleToggleMaintenance = async (host: any, enabled: boolean) => {
		await setHostMaintenanceMode(host.id, { enabled });
		queryClient.invalidateQueries({ queryKey: ["proxy-hosts"] });
		queryClient.invalidateQueries({ queryKey: ["proxy-host", host.id] });
		showObjectSuccess("proxy-host", "saved");
	};

	const handleToggleSelectHost = (id: number) => {
		setSelectedHostIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
	};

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
		await deleteProxyHost(id);
		showObjectSuccess("proxy-host", "deleted");
	};

	const handleDisableToggle = async (id: number, enabled: boolean) => {
		await toggleProxyHost(id, enabled);
		queryClient.invalidateQueries({ queryKey: ["proxy-hosts"] });
		queryClient.invalidateQueries({ queryKey: ["proxy-host", id] });
		showObjectSuccess("proxy-host", enabled ? "enabled" : "disabled");
	};

	// [3TECH-CUSTOM] Cross-page search/index filter when active; single-page filter otherwise
	const normalizedSearch = search.toLowerCase().trim();
	const isCrossPageSearch = normalizedSearch.length > 0 || selectedIndexes.length > 0;
	let displayedHosts = data ?? [];
	if (isCrossPageSearch && data) {
		displayedHosts = data.filter(
			(item) =>
				matchesProxyHostSearch(item, normalizedSearch, pages) &&
				matchesIndexFilter(item, selectedIndexes, indexMatchMode),
		);
	} else if (data && activePage) {
		displayedHosts = data.filter((item) => getHostPageId(item, pages) === activePage.id);
	}

	return (
		<div className="card mt-4">
			<div className="card-status-top bg-lime" />
			<div className="card-table">
				<div className="card-header">
					<div className="row w-full">
						<div className="col">
							<h2 className="mt-1 mb-0">
								<T id="proxy-hosts" />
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
								<button
									type="button"
									className="btn btn-sm"
									title={ct("host.healthRefresh")}
									disabled={isRefreshingHealth || isHealthFetching}
									onClick={handleRefreshHealth}
								>
									<IconRefresh size={18} />
								</button>
								<Button size="sm" onClick={() => showHelpModal("ProxyHosts", "lime")}>
									<IconHelp size={20} />
								</Button>
								<HasPermission section={PROXY_HOSTS} permission={MANAGE} hideError>
									{data?.length ? (
										<Button
											size="sm"
											className="btn-lime"
											onClick={() => showProxyHostModal("new", { defaultPageId: activePage?.id })}
										>
											<T id="object.add" tData={{ object: "proxy-host" }} />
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
				<BulkActionsBar
					selectedIds={selectedHostIds}
					pages={pages}
					onClearSelection={() => setSelectedHostIds([])}
					onCompleted={() => {
						queryClient.invalidateQueries({ queryKey: ["proxy-hosts"] });
						queryClient.invalidateQueries({ queryKey: ["custom-indexes"] });
						setSelectedHostIds([]);
					}}
				/>
				<Table
					data={displayedHosts}
					isFiltered={isCrossPageSearch}
					isFetching={isFetching}
					pages={pages}
					showPageBadge={isCrossPageSearch}
					healthMap={healthMap}
					trafficMap={trafficMap}
					selectedIds={selectedHostIds}
					onToggleSelect={handleToggleSelectHost}
					onToggleSelectAll={() => {
						const visibleIds = displayedHosts.map((h) => h.id);
						const allSelected =
							visibleIds.length > 0 && visibleIds.every((id) => selectedHostIds.includes(id));
						setSelectedHostIds(allSelected ? [] : visibleIds);
					}}
					onIndexClick={toggleIndexFilter}
					onMoveToPage={handleMoveSingleToPage}
					onClone={(host) => showCloneHostModal(host, pages)}
					onTraffic={(host) => showHostTrafficModal(host)}
					onToggleMaintenance={handleToggleMaintenance}
					onLiveLogs={(host) => showLiveLogsModal(host)}
					onNginxConfig={(host) => showHostConfigModal(host)}
					onEdit={(id: number) => showProxyHostModal(id)}
					onLogs={(id: number) => showHostLogsModal(id)}
					onDelete={(id: number) => {
						const host = data?.find((h) => h.id === id);
						showDeleteConfirmModal({
							title: <T id="object.delete" tData={{ object: "proxy-host" }} />,
							onConfirm: () => handleDelete(id),
							invalidations: [["proxy-hosts"], ["proxy-host", id]],
							children: (
								<>
									<T id="object.delete.content" tData={{ object: "proxy-host" }} />
									{host?.domainNames?.length ? (
										<div className="mt-2 fw-bold text-break">{host.domainNames.join(", ")}</div>
									) : null}
									{host?.forwardHost ? (
										<div className="mt-1 text-muted small">
											({host.forwardScheme}://{host.forwardHost}:{host.forwardPort})
										</div>
									) : null}
								</>
							),
						});
					}}
					onDisableToggle={handleDisableToggle}
					onNew={() => showProxyHostModal("new", { defaultPageId: activePage?.id })}
				/>
			</div>
		</div>
	);
}
