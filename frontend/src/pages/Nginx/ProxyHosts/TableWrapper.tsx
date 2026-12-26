import { IconHelp, IconSearch } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import Alert from "react-bootstrap/Alert";
import { deleteProxyHost, toggleProxyHost } from "src/api/backend";
import { Button, HasPermission, LoadingPage } from "src/components";
import { useProxyHosts } from "src/hooks";
// [3TECH-CUSTOM] Proxy host page tabs and colored index helpers
import { ProxyPageTabs } from "src/custom/ProxyPageTabs";
import { collectExistingIndexes, getHostPageId, matchesProxyHostSearch } from "src/custom/types";
import { useProxyPageNavigation, useProxyPages } from "src/custom/useProxyPages";
import { T } from "src/locale";
import { showDeleteConfirmModal, showHelpModal, showHostLogsModal, showProxyHostModal } from "src/modals";
import { MANAGE, PROXY_HOSTS } from "src/modules/Permissions";
import { showObjectSuccess } from "src/notifications";
import Table from "./Table";

export default function TableWrapper() {
	const queryClient = useQueryClient();
	const [search, setSearch] = useState("");
	const { isFetching, isLoading, isError, error, data } = useProxyHosts(["owner", "access_list", "certificate"]);
	// [3TECH-CUSTOM] Page management state & URL synchronization
	const { data: pages = [] } = useProxyPages();
	const { activePage, selectPage } = useProxyPageNavigation(pages);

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

	// [3TECH-CUSTOM] Cross-page search when query is active; single-page filter otherwise
	const normalizedSearch = search.toLowerCase().trim();
	const isCrossPageSearch = normalizedSearch.length > 0;
	let displayedHosts = data ?? [];
	if (isCrossPageSearch && data) {
		displayedHosts = data.filter((item) => matchesProxyHostSearch(item, normalizedSearch, pages));
	} else if (data && activePage) {
		displayedHosts = data.filter((item) => getHostPageId(item, pages) === activePage.id);
	} else if (search !== "") {
		// this can happen if someone deletes the last item while searching
		setSearch("");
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
						resultCount={displayedHosts.length}
						onClearSearch={() => setSearch("")}
						availableIndexes={availableIndexes}
						onIndexClick={(text) => setSearch(text)}
					/>
				) : null}
				<Table
					data={displayedHosts}
					isFiltered={isCrossPageSearch}
					isFetching={isFetching}
					pages={pages}
					showPageBadge={isCrossPageSearch}
					onIndexClick={(text) => setSearch(text)}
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
