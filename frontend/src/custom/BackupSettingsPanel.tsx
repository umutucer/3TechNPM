import { IconClock, IconDownload, IconPlayerPlay, IconTrash, IconUpload } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useCallback, useEffect, useState } from "react";
import { Alert } from "react-bootstrap";
import { Button } from "src/components";
import {
	deleteScheduledBackupFile,
	downloadScheduledBackupFile,
	downloadSnapshotZip,
	exportBackupJson,
	getBackupFiles,
	getBackupSchedule,
	importBackupJson,
	runScheduledBackupNow,
	updateBackupSchedule,
} from "./api";
import { ct } from "./i18n";
import type { BackupFileItem, BackupScheduleConfig } from "./types";
import { PROXY_PAGES_QUERY_KEY } from "./useProxyPages";

const DEFAULT_SCHEDULE: BackupScheduleConfig = {
	enabled: false,
	intervalHours: 24,
	keepLast: 7,
	sendToTelegram: false,
	lastRunAt: "",
	lastStatus: "",
	lastFile: "",
};

export function BackupSettingsPanel() {
	const queryClient = useQueryClient();
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState<{ type: "success" | "danger"; text: string } | null>(null);
	const [selectedJson, setSelectedJson] = useState<Record<string, any> | null>(null);
	const [fileName, setFileName] = useState("");
	const [schedule, setSchedule] = useState<BackupScheduleConfig>(DEFAULT_SCHEDULE);
	const [files, setFiles] = useState<BackupFileItem[]>([]);

	const loadScheduledData = useCallback(async () => {
		try {
			const [sched, list] = await Promise.all([getBackupSchedule(), getBackupFiles()]);
			setSchedule({ ...DEFAULT_SCHEDULE, ...sched });
			setFiles(Array.isArray(list) ? list : []);
		} catch {
			// Ignore transient error
		}
	}, []);

	useEffect(() => {
		loadScheduledData();
	}, [loadScheduledData]);

	const handleExportJson = async () => {
		setBusy(true);
		setStatus(null);
		try {
			const data = await exportBackupJson();
			const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
			const url = window.URL.createObjectURL(blob);
			const a = document.createElement("a");
			const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
			a.href = url;
			a.download = `3tech-npm-backup-${stamp}.json`;
			a.click();
			window.URL.revokeObjectURL(url);
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Export failed" });
		} finally {
			setBusy(false);
		}
	};

	const handleSnapshot = async () => {
		setBusy(true);
		setStatus(null);
		try {
			await downloadSnapshotZip();
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Snapshot download failed" });
		} finally {
			setBusy(false);
		}
	};

	const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		setStatus(null);
		setSelectedJson(null);
		setFileName("");
		if (!file) {
			return;
		}
		try {
			const text = await file.text();
			const parsed = JSON.parse(text);
			setSelectedJson(parsed);
			setFileName(file.name);
		} catch {
			setStatus({ type: "danger", text: "Invalid JSON file" });
		}
	};

	const handleImport = async () => {
		if (!selectedJson) {
			return;
		}
		setBusy(true);
		setStatus(null);
		try {
			const report = await importBackupJson(selectedJson);
			queryClient.invalidateQueries({ queryKey: PROXY_PAGES_QUERY_KEY });
			queryClient.invalidateQueries({ queryKey: ["proxy-hosts"] });
			setStatus({
				type: "success",
				text: ct("backup.importSuccess", {
					pages: report.pagesCreated,
					hosts: report.hostsCreated,
					skipped: report.hostsSkipped.length,
				}),
			});
			setSelectedJson(null);
			setFileName("");
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Import failed" });
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="card-body">
			<h3 className="card-title">{ct("backup.title")}</h3>
			<p className="text-muted">{ct("backup.desc")}</p>

			{status ? (
				<Alert variant={status.type} dismissible onClose={() => setStatus(null)}>
					{status.text}
				</Alert>
			) : null}

			<div className="d-flex flex-wrap gap-2 mb-4">
				<Button type="button" className="btn-teal d-inline-flex align-items-center gap-2" disabled={busy} onClick={handleExportJson}>
					<IconDownload size={16} />
					<span>{ct("backup.exportJson")}</span>
				</Button>
				<Button type="button" className="d-inline-flex align-items-center gap-2" disabled={busy} onClick={handleSnapshot}>
					<IconDownload size={16} />
					<span>{ct("backup.downloadSnapshot")}</span>
				</Button>
			</div>

			<hr />

			<h4 className="mb-2">{ct("backup.importTitle")}</h4>
			<p className="small text-muted">{ct("backup.importHint")}</p>
			<div className="d-flex flex-wrap align-items-center gap-2">
				<input type="file" accept=".json,application/json" className="form-control w-auto" onChange={handleFileChange} />
				<Button
					type="button"
					className="btn-lime d-inline-flex align-items-center gap-2"
					disabled={busy || !selectedJson}
					isLoading={busy}
					onClick={handleImport}
				>
					<IconUpload size={16} />
					<span>{ct("backup.importButton")}</span>
				</Button>
			</div>
			{fileName ? <div className="small text-muted mt-2">{fileName}</div> : null}

			<hr className="my-4" />

			<h4 className="d-flex align-items-center gap-2 mb-2">
				<IconClock size={18} />
				<span>{ct("backup.scheduleTitle")}</span>
			</h4>
			<div className="card mb-3">
				<div className="card-body">
					<label className="form-check form-switch mb-3">
						<input
							type="checkbox"
							className="form-check-input"
							checked={schedule.enabled}
							onChange={(e) => setSchedule({ ...schedule, enabled: e.target.checked })}
						/>
						<span className="form-check-label fw-semibold">{ct("backup.scheduleEnable")}</span>
					</label>
					<div className="row g-3 mb-3">
						<div className="col-sm-6">
							<label className="form-label" htmlFor="backup-interval-hours">
								{ct("backup.scheduleInterval")}
							</label>
							<input
								id="backup-interval-hours"
								type="number"
								min={1}
								max={168}
								className="form-control"
								value={schedule.intervalHours}
								onChange={(e) =>
									setSchedule({
										...schedule,
										intervalHours: Number.parseInt(e.target.value, 10) || 24,
									})
								}
							/>
						</div>
						<div className="col-sm-6">
							<label className="form-label" htmlFor="backup-keep-last">
								{ct("backup.scheduleKeep")}
							</label>
							<input
								id="backup-keep-last"
								type="number"
								min={1}
								max={100}
								className="form-control"
								value={schedule.keepLast}
								onChange={(e) =>
									setSchedule({
										...schedule,
										keepLast: Number.parseInt(e.target.value, 10) || 7,
									})
								}
							/>
						</div>
					</div>
					<label className="form-check mb-3">
						<input
							type="checkbox"
							className="form-check-input"
							checked={schedule.sendToTelegram}
							onChange={(e) => setSchedule({ ...schedule, sendToTelegram: e.target.checked })}
						/>
						<span className="form-check-label">{ct("backup.scheduleTelegram")}</span>
					</label>
					{schedule.lastRunAt ? (
						<div className="small text-muted mb-3">
							{ct("backup.scheduleLastRun", {
								time: new Date(schedule.lastRunAt).toLocaleString(),
								status: schedule.lastStatus || "ok",
							})}
						</div>
					) : null}
					<div className="d-flex flex-wrap gap-2">
						<Button
							type="button"
							className="btn-teal"
							disabled={busy}
							onClick={async () => {
								setBusy(true);
								setStatus(null);
								try {
									const saved = await updateBackupSchedule({
										enabled: schedule.enabled,
										intervalHours: schedule.intervalHours,
										keepLast: schedule.keepLast,
										sendToTelegram: schedule.sendToTelegram,
									});
									setSchedule({ ...DEFAULT_SCHEDULE, ...saved });
									setStatus({ type: "success", text: ct("backup.scheduleSaved") });
								} catch (err: any) {
									setStatus({ type: "danger", text: err?.message || "Save failed" });
								} finally {
									setBusy(false);
								}
							}}
						>
							{ct("backup.scheduleSave")}
						</Button>
						<Button
							type="button"
							className="btn-outline-primary d-inline-flex align-items-center gap-1"
							disabled={busy}
							onClick={async () => {
								setBusy(true);
								setStatus(null);
								try {
									const res = await runScheduledBackupNow();
									setSchedule({ ...DEFAULT_SCHEDULE, ...res.schedule });
									setStatus({
										type: "success",
										text: ct("backup.scheduleRunDone", { file: res.file }),
									});
									loadScheduledData();
								} catch (err: any) {
									setStatus({ type: "danger", text: err?.message || "Backup failed" });
								} finally {
									setBusy(false);
								}
							}}
						>
							<IconPlayerPlay size={14} />
							<span>{ct("backup.scheduleRunNow")}</span>
						</Button>
					</div>
				</div>
			</div>

			<div className="card">
				<div className="card-header py-2">
					<h4 className="card-title mb-0">{ct("backup.scheduleFilesTitle")}</h4>
				</div>
				{files.length === 0 ? (
					<div className="card-body small text-muted py-3">{ct("backup.scheduleFilesEmpty")}</div>
				) : (
					<div className="table-responsive">
						<table className="table table-sm table-vcenter card-table mb-0">
							<tbody>
								{files.map((f) => (
									<tr key={f.name}>
										<td className="font-monospace small">{f.name}</td>
										<td className="small text-muted text-nowrap">
											{Math.max(1, Math.round(f.size / 1024))} KB
										</td>
										<td className="small text-muted text-nowrap">
											{new Date(f.createdOn).toLocaleString()}
										</td>
										<td className="text-end text-nowrap">
											<button
												type="button"
												className="btn btn-sm btn-outline-secondary me-1"
												onClick={() => downloadScheduledBackupFile(f.name)}
											>
												<IconDownload size={14} />
											</button>
											<button
												type="button"
												className="btn btn-sm btn-outline-danger"
												onClick={async () => {
													await deleteScheduledBackupFile(f.name);
													setFiles((prev) => prev.filter((item) => item.name !== f.name));
												}}
											>
												<IconTrash size={14} />
											</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</div>
		</div>
	);
}
