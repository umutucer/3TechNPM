import { IconDownload, IconUpload } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useState } from "react";
import { Alert } from "react-bootstrap";
import { Button } from "src/components";
import { downloadSnapshotZip, exportBackupJson, importBackupJson } from "./api";
import { ct } from "./i18n";
import { PROXY_PAGES_QUERY_KEY } from "./useProxyPages";

export function BackupSettingsPanel() {
	const queryClient = useQueryClient();
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState<{ type: "success" | "danger"; text: string } | null>(null);
	const [selectedJson, setSelectedJson] = useState<Record<string, any> | null>(null);
	const [fileName, setFileName] = useState("");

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
		</div>
	);
}
