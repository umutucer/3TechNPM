import { IconRefresh } from "@tabler/icons-react";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { useCallback, useEffect, useState } from "react";
import Modal from "react-bootstrap/Modal";
import type { ProxyHost } from "src/api/backend";
import { Button } from "src/components";
import { getHostLiveLogs } from "./api";
import { ct } from "./i18n";

interface Props extends InnerModalProps {
	host: ProxyHost;
}

const getLineColor = (line: string) => {
	if (/\]\s+(?:-\s+)?5\d{2}\b/.test(line)) return "#ff8787";
	if (/\]\s+(?:-\s+)?4\d{2}\b/.test(line)) return "#ffd43b";
	return "#cbd5e1";
};

export const LiveLogsModal = EasyModal.create(({ host, visible, remove }: Props) => {
	const [type, setType] = useState<"access" | "error">("access");
	const [filter, setFilter] = useState<"all" | "4xx" | "5xx" | "errors">("all");
	const [query, setQuery] = useState("");
	const [liveTail, setLiveTail] = useState(true);
	const [lines, setLines] = useState<string[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");

	const fetchLogs = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const res = await getHostLiveLogs(host.id, { type, filter, lines: 200, q: query });
			setLines(Array.isArray(res.lines) ? res.lines : []);
		} catch (err: any) {
			setError(err?.message || "Failed to load logs");
		} finally {
			setLoading(false);
		}
	}, [host.id, type, filter, query]);

	useEffect(() => {
		if (!visible) return;
		fetchLogs();
	}, [visible, fetchLogs]);

	useEffect(() => {
		if (!visible || !liveTail) return;
		const id = window.setInterval(fetchLogs, 3000);
		return () => window.clearInterval(id);
	}, [visible, liveTail, fetchLogs]);

	return (
		<Modal show={visible} onHide={remove} size="xl" scrollable>
			<Modal.Header closeButton>
				<Modal.Title className="d-flex align-items-center gap-2">
					<span>{ct("ops.liveLogsTitle")}</span>
					<span className="badge bg-lime-lt text-lime font-monospace fw-normal">
						{host.domainNames?.[0] || `#${host.id}`}
					</span>
				</Modal.Title>
			</Modal.Header>
			<Modal.Body>
				<div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
					<div className="btn-group btn-group-sm" role="group">
						<button
							type="button"
							className={`btn ${type === "access" ? "btn-primary" : "btn-outline-secondary"}`}
							onClick={() => setType("access")}
						>
							Access
						</button>
						<button
							type="button"
							className={`btn ${type === "error" ? "btn-primary" : "btn-outline-secondary"}`}
							onClick={() => setType("error")}
						>
							Error
						</button>
					</div>

					{type === "access" ? (
						<div className="btn-group btn-group-sm" role="group">
							{(
								[
									["all", ct("ops.filterAll")],
									["4xx", "4xx"],
									["5xx", "5xx"],
									["errors", ct("ops.filterErrors")],
								] as const
							).map(([val, label]) => (
								<button
									key={val}
									type="button"
									className={`btn ${filter === val ? "btn-lime" : "btn-outline-secondary"}`}
									onClick={() => setFilter(val)}
								>
									{label}
								</button>
							))}
						</div>
					) : null}

					<input
						type="search"
						className="form-control form-control-sm"
						style={{ maxWidth: "220px" }}
						placeholder={ct("ops.searchPlaceholder")}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>

					<label className="form-check form-switch mb-0 small d-inline-flex align-items-center gap-2">
						<input
							type="checkbox"
							className="form-check-input m-0"
							checked={liveTail}
							onChange={(e) => setLiveTail(e.target.checked)}
						/>
						<span>{ct("ops.liveTailToggle")}</span>
					</label>

					<Button
						type="button"
						className="btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
						disabled={loading}
						onClick={fetchLogs}
					>
						<IconRefresh size={14} />
						<span>{ct("alerts.historyRefresh")}</span>
					</Button>
				</div>

				{error ? <div className="alert alert-danger py-2 small">{error}</div> : null}

				<pre
					className="p-3 rounded mb-0"
					style={{
						background: "#0f172a",
						color: "#cbd5e1",
						fontSize: "12px",
						lineHeight: 1.5,
						minHeight: "340px",
						maxHeight: "60vh",
						overflow: "auto",
						whiteSpace: "pre-wrap",
						wordBreak: "break-all",
					}}
				>
					{lines.length === 0 ? (
						<span className="text-muted">{ct("ops.noLogs")}</span>
					) : (
						lines.map((line, idx) => (
							<div key={`${idx}-${line.slice(0, 24)}`} style={{ color: getLineColor(line) }}>
								{line}
							</div>
						))
					)}
				</pre>
			</Modal.Body>
		</Modal>
	);
});

export const showLiveLogsModal = (host: ProxyHost) => {
	EasyModal.show(LiveLogsModal, { host });
};
