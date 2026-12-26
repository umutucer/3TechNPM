import {
	IconChartBar,
	IconCode,
	IconCopy,
	IconDotsVertical,
	IconEdit,
	IconFileText,
	IconPower,
	IconTerminal2,
	IconTool,
	IconTrash,
} from "@tabler/icons-react";
import { createColumnHelper, type SortingState, useTable } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import type { ProxyHost } from "src/api/backend";
import {
	AccessListFormatter,
	CertificateFormatter,
	DomainsFormatter,
	EmptyData,
	GravatarFormatter,
	HasPermission,
	TrueFalseFormatter,
} from "src/components";
import { type Features, features } from "src/components/Table/features";
import { TableLayout } from "src/components/Table/TableLayout";
import { intl, T } from "src/locale";
import { MANAGE, PROXY_HOSTS } from "src/modules/Permissions";
// [3TECH-CUSTOM] Colored string indexes and page badge helpers
import { ColoredIndexBadge } from "src/custom/ColoredIndexBadge";
import { ct } from "src/custom/i18n";
import {
	getHostIndexes,
	getHostNotes,
	getHostPage,
	type HostHealthResult,
	type HostTrafficSummary,
	type ProxyPage,
} from "src/custom/types";

interface Props {
	data: ProxyHost[];
	isFiltered?: boolean;
	isFetching?: boolean;
	pages?: ProxyPage[];
	showPageBadge?: boolean;
	healthMap?: Record<string, HostHealthResult>;
	trafficMap?: Record<string, HostTrafficSummary>;
	selectedIds?: number[];
	onToggleSelect?: (id: number) => void;
	onToggleSelectAll?: () => void;
	onIndexClick?: (indexText: string) => void;
	onMoveToPage?: (hostId: number, pageId: string) => void;
	onClone?: (host: ProxyHost) => void;
	onTraffic?: (host: ProxyHost) => void;
	onToggleMaintenance?: (host: ProxyHost, enabled: boolean) => void;
	onLiveLogs?: (host: ProxyHost) => void;
	onNginxConfig?: (host: ProxyHost) => void;
	onEdit?: (id: number) => void;
	onDelete?: (id: number) => void;
	onDisableToggle?: (id: number, enabled: boolean) => void;
	onLogs?: (id: number) => void;
	onNew?: () => void;
}
export default function Table({
	data,
	isFetching,
	pages = [],
	showPageBadge = false,
	healthMap = {},
	trafficMap = {},
	selectedIds = [],
	onToggleSelect,
	onToggleSelectAll,
	onIndexClick,
	onMoveToPage,
	onClone,
	onTraffic,
	onToggleMaintenance,
	onLiveLogs,
	onNginxConfig,
	onEdit,
	onDelete,
	onDisableToggle,
	onLogs,
	onNew,
	isFiltered,
}: Props) {
	const columnHelper = createColumnHelper<Features, ProxyHost>();
	const allVisibleSelected = data.length > 0 && data.every((row) => selectedIds.includes(row.id));
	const columns = useMemo(
		() => [
			// [3TECH-CUSTOM] Bulk selection checkbox column
			...(onToggleSelect
				? [
						columnHelper.display({
							id: "select",
							enableSorting: false,
							header: () => (
								<input
									type="checkbox"
									className="form-check-input m-0 align-middle"
									checked={allVisibleSelected}
									onChange={() => onToggleSelectAll?.()}
								/>
							),
							cell: (info: any) => (
								<input
									type="checkbox"
									className="form-check-input m-0 align-middle"
									checked={selectedIds.includes(info.row.original.id)}
									onChange={() => onToggleSelect(info.row.original.id)}
								/>
							),
							meta: { className: "w-1" },
						}),
					]
				: []),
			columnHelper.accessor((row: any) => row.owner, {
				id: "owner",
				enableSorting: false,
				cell: (info: any) => {
					const value = info.getValue();
					return <GravatarFormatter url={value ? value.avatar : ""} name={value ? value.name : ""} />;
				},
				meta: {
					className: "w-1",
				},
			}),
			columnHelper.accessor((row: any) => row, {
				id: "domainNames",
				header: intl.formatMessage({ id: "column.source" }),
				sortFn: (a, b) => {
					const aVal = a.original.domainNames?.[0] ?? "";
					const bVal = b.original.domainNames?.[0] ?? "";
					return aVal.localeCompare(bVal);
				},
				cell: (info: any) => {
					const value = info.getValue();
					const notes = getHostNotes(value);
					const inMaintenance = Boolean(value.meta?.maintenanceMode || value.meta?.maintenance_mode);
					return (
						<div>
							<div className="d-flex flex-wrap align-items-center gap-1">
								<DomainsFormatter domains={value.domainNames} createdOn={value.createdOn} />
								{inMaintenance ? (
									<span className="badge bg-amber-lt text-amber">{ct("ops.maintenanceBadge")}</span>
								) : null}
							</div>
							{notes ? <div className="small text-muted text-truncate">{notes}</div> : null}
						</div>
					);
				},
			}),
			// [3TECH-CUSTOM] Show owning page badge when searching across all pages
			...(showPageBadge && pages.length > 0
				? [
						columnHelper.accessor((row: any): any => getHostPage(row, pages)?.name ?? "", {
							id: "page",
							header: ct("pages.column"),
							cell: (info: any) => {
								const page = getHostPage(info.row.original, pages);
								if (!page) {
									return null;
								}
								return <ColoredIndexBadge text={page.name} color={page.color} />;
							},
						}),
					]
				: []),
			// [3TECH-CUSTOM] Colored string indexes column
			columnHelper.accessor((row: any): any => getHostIndexes(row)[0]?.text ?? "", {
				id: "indexes",
				header: ct("indexes.column"),
				cell: (info: any) => {
					const indexes = getHostIndexes(info.row.original);
					if (!indexes.length) {
						return null;
					}
					return (
						<div className="d-flex flex-wrap gap-1">
							{indexes.map((idx) => (
								<ColoredIndexBadge
									key={idx.text}
									text={idx.text}
									color={idx.color}
									onClick={onIndexClick ? () => onIndexClick(idx.text) : undefined}
								/>
							))}
						</div>
					);
				},
			}),
			columnHelper.accessor((row: any) => row, {
				id: "forwardHost",
				header: intl.formatMessage({ id: "column.destination" }),
				sortFn: (a, b) => {
					const aVal = `${a.original.forwardHost}:${a.original.forwardPort}`;
					const bVal = `${b.original.forwardHost}:${b.original.forwardPort}`;
					return aVal.localeCompare(bVal);
				},
				cell: (info: any) => {
					const value = info.getValue();
					return `${value.forwardScheme}://${value.forwardHost}:${value.forwardPort}`;
				},
			}),
			columnHelper.accessor((row: any) => row.certificate, {
				id: "certificate",
				enableSorting: false,
				header: intl.formatMessage({ id: "column.ssl" }),
				cell: (info: any) => {
					return <CertificateFormatter certificate={info.getValue()} />;
				},
			}),
			columnHelper.accessor((row: any) => row.accessList, {
				id: "accessList",
				enableSorting: false,
				header: intl.formatMessage({ id: "column.access" }),
				cell: (info: any) => {
					return <AccessListFormatter access={info.getValue()} />;
				},
			}),
			columnHelper.accessor((row: any) => row.enabled, {
				id: "enabled",
				header: intl.formatMessage({ id: "column.status" }),
				cell: (info: any) => {
					return <TrueFalseFormatter value={info.getValue()} trueLabel="online" falseLabel="offline" />;
				},
			}),
			// [3TECH-CUSTOM] Live upstream reachability + latency badge
			columnHelper.display({
				id: "targetHealth",
				enableSorting: false,
				header: ct("host.health"),
				cell: (info: any) => {
					const host = info.row.original;
					if (!host.enabled) {
						return <span className="badge bg-secondary-lt">{ct("host.healthDisabled")}</span>;
					}
					const h = healthMap[String(host.id)];
					if (!h) {
						return <span className="text-muted small">—</span>;
					}
					if (h.reachable) {
						return (
							<span className="badge bg-success-lt" title={h.checkedAt}>
								{ct("host.healthUp")} {h.latencyMs ?? ""}ms
							</span>
						);
					}
					return (
						<span className="badge bg-danger-lt" title={h.error || "unreachable"}>
							{ct("host.healthDown")}
						</span>
					);
				},
			}),
			// [3TECH-CUSTOM] Compact 24h access log status breakdown
			columnHelper.display({
				id: "traffic",
				enableSorting: false,
				header: ct("host.traffic"),
				cell: (info: any) => {
					const host = info.row.original;
					const stats = trafficMap[String(host.id)];
					if (!stats || stats.total === 0) {
						return <span className="text-muted small">0</span>;
					}
					return (
						<button
							type="button"
							className="btn btn-sm btn-ghost-secondary p-0 px-1 d-inline-flex gap-1 align-items-center"
							onClick={() => onTraffic?.(host)}
						>
							<span className="text-success small">{stats.s2xx}</span>
							<span className="text-muted small">/</span>
							<span className="text-warning small">{stats.s4xx}</span>
							<span className="text-muted small">/</span>
							<span className="text-danger small">{stats.s5xx}</span>
						</button>
					);
				},
			}),
			columnHelper.display({
				id: "id",
				cell: (info: any) => {
					return (
						<span className="dropdown">
							<button
								type="button"
								className="btn dropdown-toggle btn-action btn-sm px-1"
								data-bs-boundary="viewport"
								data-bs-toggle="dropdown"
							>
								<IconDotsVertical />
							</button>
							<div className="dropdown-menu dropdown-menu-end">
								<span className="dropdown-header">
									<T
										id="object.actions-title"
										tData={{ object: "proxy-host" }}
										data={{ id: info.row.original.id }}
									/>
								</span>
								<a
									className="dropdown-item"
									href="#"
									onClick={(e) => {
										e.preventDefault();
										onEdit?.(info.row.original.id);
									}}
								>
									<IconEdit size={16} />
									<T id="action.edit" />
								</a>
								<HasPermission section={PROXY_HOSTS} permission={MANAGE} hideError>
									{onTraffic ? (
										<a
											className="dropdown-item"
											href="#"
											onClick={(e) => {
												e.preventDefault();
												onTraffic(info.row.original);
											}}
										>
											<IconChartBar size={16} />
											<span>{ct("host.traffic")}</span>
										</a>
									) : null}
									{onClone ? (
										<a
											className="dropdown-item"
											href="#"
											onClick={(e) => {
												e.preventDefault();
												onClone(info.row.original);
											}}
										>
											<IconCopy size={16} />
											<span>{ct("host.clone")}</span>
										</a>
									) : null}
									{onMoveToPage && pages.length > 1 ? (
										<>
											<div className="dropdown-divider" />
											<span className="dropdown-header">{ct("host.moveToPage")}</span>
											{pages.map((p) => (
												<a
													key={p.id}
													className="dropdown-item"
													href="#"
													onClick={(e) => {
														e.preventDefault();
														onMoveToPage(info.row.original.id, p.id);
													}}
												>
													<span
														className="rounded-circle d-inline-block me-2"
														style={{
															width: "8px",
															height: "8px",
															backgroundColor: p.color,
														}}
													/>
													<span>{p.name}</span>
												</a>
											))}
											<div className="dropdown-divider" />
										</>
									) : null}
									<a
										className="dropdown-item"
										href="#"
										onClick={(e) => {
											e.preventDefault();
											onLogs?.(info.row.original.id);
										}}
									>
										<IconFileText size={16} />
										<T id="action.logs" />
									</a>
									{onLiveLogs ? (
										<a
											className="dropdown-item"
											href="#"
											onClick={(e) => {
												e.preventDefault();
												onLiveLogs(info.row.original);
											}}
										>
											<IconTerminal2 size={16} />
											<span>{ct("ops.liveLogs")}</span>
										</a>
									) : null}
									{onNginxConfig ? (
										<a
											className="dropdown-item"
											href="#"
											onClick={(e) => {
												e.preventDefault();
												onNginxConfig(info.row.original);
											}}
										>
											<IconCode size={16} />
											<span>{ct("ops.nginxConfig")}</span>
										</a>
									) : null}
									{onToggleMaintenance ? (
										<a
											className="dropdown-item"
											href="#"
											onClick={(e) => {
												e.preventDefault();
												const inMaint = Boolean(
													info.row.original.meta?.maintenanceMode ||
														info.row.original.meta?.maintenance_mode,
												);
												onToggleMaintenance(info.row.original, !inMaint);
											}}
										>
											<IconTool size={16} />
											<span>
												{info.row.original.meta?.maintenanceMode ||
												info.row.original.meta?.maintenance_mode
													? ct("ops.maintenanceDisable")
													: ct("ops.maintenanceEnable")}
											</span>
										</a>
									) : null}
									<a
										className="dropdown-item"
										href="#"
										onClick={(e) => {
											e.preventDefault();
											onDisableToggle?.(info.row.original.id, !info.row.original.enabled);
										}}
									>
										<IconPower size={16} />
										<T id={info.row.original.enabled ? "action.disable" : "action.enable"} />
									</a>
									<div className="dropdown-divider" />
									<a
										className="dropdown-item"
										href="#"
										onClick={(e) => {
											e.preventDefault();
											onDelete?.(info.row.original.id);
										}}
									>
										<IconTrash size={16} />
										<T id="action.delete" />
									</a>
								</HasPermission>
							</div>
						</span>
					);
				},
				meta: {
					className: "text-end w-1",
				},
			}),
		],
		[
			columnHelper,
			allVisibleSelected,
			selectedIds,
			onToggleSelect,
			onToggleSelectAll,
			pages,
			showPageBadge,
			healthMap,
			trafficMap,
			onIndexClick,
			onMoveToPage,
			onClone,
			onTraffic,
			onToggleMaintenance,
			onLiveLogs,
			onNginxConfig,
			onEdit,
			onDisableToggle,
			onDelete,
			onLogs,
		],
	);

	const [sorting, setSorting] = useState<SortingState>([]);

	const tableInstance = useTable({
		features,
		columns,
		data,
		state: { sorting },
		onSortingChange: setSorting,
		meta: {
			isFetching,
		},
		enableSortingRemoval: false,
	});

	return (
		<TableLayout
			tableInstance={tableInstance}
			emptyState={
				<EmptyData
					object="proxy-host"
					objects="proxy-hosts"
					tableInstance={tableInstance}
					onNew={onNew}
					isFiltered={isFiltered}
					color="lime"
					permissionSection={PROXY_HOSTS}
				/>
			}
		/>
	);
}
