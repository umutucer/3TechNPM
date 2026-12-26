import { IconAlertTriangle, IconCheck, IconShieldLock } from "@tabler/icons-react";
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useCertificates, useProxyHosts } from "src/hooks";
import { ct } from "./i18n";
import { getHostPageId, sanitizeHexColor } from "./types";
import { useProxyHostsHealth, useProxyPages } from "./useProxyPages";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function DashboardWidgets() {
	const navigate = useNavigate();
	const { data: pages = [] } = useProxyPages();
	const { data: hosts = [] } = useProxyHosts(["owner", "access_list", "certificate"]);
	const { data: certs = [] } = useCertificates();
	const { data: healthMap = {} } = useProxyHostsHealth();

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

	const expiringCerts = useMemo(() => {
		const now = Date.now();
		return certs
			.map((cert) => {
				const expiresMs = Date.parse(cert.expiresOn);
				if (Number.isNaN(expiresMs)) {
					return null;
				}
				const diffMs = expiresMs - now;
				if (diffMs > THIRTY_DAYS_MS) {
					return null;
				}
				return {
					id: cert.id,
					name: cert.niceName || cert.domainNames?.join(", "),
					daysLeft: Math.ceil(diffMs / (24 * 60 * 60 * 1000)),
				};
			})
			.filter((item): item is { id: number; name: string; daysLeft: number } => item !== null)
			.sort((a, b) => a.daysLeft - b.daysLeft);
	}, [certs]);

	const hostIssues = useMemo(() => {
		const issues: Array<{ id: number; domain: string; reason: string; severity: "danger" | "warning" }> = [];
		for (const host of hosts) {
			if (!host.enabled) {
				continue;
			}
			const domain = host.domainNames?.[0] || `#${host.id}`;
			if (host.meta?.nginxOnline === false) {
				issues.push({
					id: host.id,
					domain,
					reason: String(host.meta?.nginxErr || "Nginx offline"),
					severity: "danger",
				});
			}
			const h = healthMap[String(host.id)];
			if (h && h.reachable === false) {
				issues.push({
					id: host.id,
					domain,
					reason: `${host.forwardHost}:${host.forwardPort} — ${h.error || "unreachable"}`,
					severity: "warning",
				});
			}
		}
		return issues;
	}, [hosts, healthMap]);

	return (
		<div className="mt-2">
			{pages.length > 0 ? (
				<div className="mb-4">
					<h3 className="mb-3">{ct("dashboard.pages")}</h3>
					<div className="row row-cards">
						{pages.map((page) => {
							const color = sanitizeHexColor(page.color);
							return (
								<div key={page.id} className="col-sm-6 col-md-4 col-lg-3">
									<a
										href={`/nginx/proxy?page=${encodeURIComponent(page.slug)}`}
										className="card card-sm card-link card-link-pop"
										style={{ borderTop: `3px solid ${color}` }}
										onClick={(e) => {
											e.preventDefault();
											navigate(`/nginx/proxy?page=${encodeURIComponent(page.slug)}`);
										}}
									>
										<div className="card-body d-flex align-items-center justify-content-between">
											<div className="d-flex align-items-center gap-2 min-w-0">
												<span
													className="rounded-circle flex-shrink-0"
													style={{ width: "12px", height: "12px", backgroundColor: color }}
												/>
												<span className="fw-semibold text-truncate">{page.name}</span>
											</div>
											<span className="badge bg-secondary-lt">
												{ct("pages.hostsCount", { count: pageCounts[page.id] ?? 0 })}
											</span>
										</div>
									</a>
								</div>
							);
						})}
					</div>
				</div>
			) : null}

			<div className="row row-cards">
				<div className="col-lg-6">
					<div className="card">
						<div className="card-header">
							<h3 className="card-title d-flex align-items-center gap-2 mb-0">
								<IconShieldLock size={18} />
								<span>{ct("dashboard.sslExpiring")}</span>
							</h3>
						</div>
						<div className="card-body">
							{expiringCerts.length === 0 ? (
								<div className="text-success d-flex align-items-center gap-2 small">
									<IconCheck size={16} />
									<span>{ct("dashboard.sslAllGood")}</span>
								</div>
							) : (
								<div className="list-group list-group-flush">
									{expiringCerts.map((cert) => (
										<div
											key={cert.id}
											className="list-group-item px-0 d-flex align-items-center justify-content-between"
										>
											<span className="text-truncate me-2">{cert.name}</span>
											<span
												className={`badge ${cert.daysLeft <= 0 ? "bg-danger text-white" : "bg-warning text-dark"}`}
											>
												{cert.daysLeft <= 0
													? ct("dashboard.expired")
													: ct("dashboard.expiresIn", { days: cert.daysLeft })}
											</span>
										</div>
									))}
								</div>
							)}
						</div>
					</div>
				</div>

				<div className="col-lg-6">
					<div className="card">
						<div className="card-header">
							<h3 className="card-title d-flex align-items-center gap-2 mb-0">
								<IconAlertTriangle size={18} />
								<span>{ct("dashboard.issues")}</span>
							</h3>
						</div>
						<div className="card-body">
							{hostIssues.length === 0 ? (
								<div className="text-success d-flex align-items-center gap-2 small">
									<IconCheck size={16} />
									<span>{ct("dashboard.noIssues")}</span>
								</div>
							) : (
								<div className="list-group list-group-flush">
									{hostIssues.map((issue, idx) => (
										<div key={`${issue.id}-${idx}`} className="list-group-item px-0">
											<div className="d-flex align-items-center justify-content-between gap-2">
												<strong className="text-truncate">{issue.domain}</strong>
												<span
													className={`badge ${issue.severity === "danger" ? "bg-danger text-white" : "bg-warning text-dark"}`}
												>
													{issue.severity === "danger" ? "Nginx" : ct("host.healthDown")}
												</span>
											</div>
											<div className="small text-muted text-truncate">{issue.reason}</div>
										</div>
									))}
								</div>
							)}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
