import * as api from "src/api/backend/base";
import type {
	AlertConfig,
	BackupExportData,
	BackupImportReport,
	ColoredIndex,
	DockerDiscoveryResponse,
	HostHealthResult,
	HostTrafficDetails,
	HostTrafficSummary,
	IndexSummary,
	ProxyPage,
} from "./types";

export interface ProxyPagePayload {
	name: string;
	slug?: string;
	color: string;
	allowedUserIds?: number[];
}

export interface DeleteProxyPageResult {
	deleted: boolean;
	fallbackPageId: string;
	pages: ProxyPage[];
}

export async function getProxyPages(): Promise<ProxyPage[]> {
	return await api.get({ url: "/custom/proxy-pages" });
}

export async function createProxyPage(payload: ProxyPagePayload): Promise<ProxyPage> {
	return await api.post({ url: "/custom/proxy-pages", data: payload });
}

export async function updateProxyPage(id: string, payload: Partial<ProxyPagePayload>): Promise<ProxyPage> {
	return await api.put({ url: `/custom/proxy-pages/${encodeURIComponent(id)}`, data: payload });
}

export async function reorderProxyPages(orderedIds: string[]): Promise<ProxyPage[]> {
	return await api.put({ url: "/custom/proxy-pages/reorder", data: { orderedIds } });
}

export async function deleteProxyPage(id: string): Promise<DeleteProxyPageResult> {
	return await api.del({ url: `/custom/proxy-pages/${encodeURIComponent(id)}` });
}

export interface BulkOperationPayload {
	action: "move_page" | "add_index" | "remove_index" | "enable" | "disable";
	hostIds: number[];
	pageId?: string;
	index?: ColoredIndex;
	text?: string;
}

export interface BulkOperationResult {
	action: string;
	updatedIds: number[];
	skippedIds: number[];
	errors: Array<{ id: number; message: string }>;
}

export async function runBulkProxyHostAction(payload: BulkOperationPayload): Promise<BulkOperationResult> {
	return await api.post({ url: "/custom/proxy-hosts/bulk", data: payload });
}

export async function cloneProxyHost(
	hostId: number,
	payload: { domainNames: string[]; pageId?: string },
): Promise<Record<string, any>> {
	return await api.post({ url: `/custom/proxy-hosts/${hostId}/clone`, data: payload });
}

export async function getIndexesSummary(): Promise<IndexSummary[]> {
	return await api.get({ url: "/custom/indexes" });
}

export async function renameGlobalIndex(payload: {
	oldText: string;
	newText: string;
	newColor?: string;
}): Promise<{ updatedCount: number }> {
	return await api.put({ url: "/custom/indexes/rename", data: payload });
}

export async function deleteGlobalIndex(text: string): Promise<{ updatedCount: number }> {
	return await api.del({ url: "/custom/indexes", params: { text } });
}

export async function getProxyHostsHealth(refresh = false): Promise<Record<string, HostHealthResult>> {
	return await api.get({
		url: "/custom/health",
		params: refresh ? { refresh: "1" } : undefined,
	});
}

export async function getProxyHostsTraffic(): Promise<Record<string, HostTrafficSummary>> {
	return await api.get({ url: "/custom/traffic" });
}

export async function getProxyHostTrafficDetails(hostId: number): Promise<HostTrafficDetails> {
	return await api.get({ url: `/custom/traffic/${hostId}` });
}

export async function exportBackupJson(): Promise<BackupExportData> {
	return await api.get({ url: "/custom/backup/export" });
}

export async function importBackupJson(payload: Record<string, any>): Promise<BackupImportReport> {
	return await api.post({ url: "/custom/backup/import", data: payload });
}

export async function downloadSnapshotZip(): Promise<void> {
	const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
	await api.download({ url: "/custom/backup/snapshot" }, `3tech-npm-snapshot-${stamp}.zip`);
}

export async function getDockerContainers(): Promise<DockerDiscoveryResponse> {
	return await api.get({ url: "/custom/docker/containers" });
}

export async function getAlertConfig(): Promise<AlertConfig> {
	return await api.get({ url: "/custom/alerts/config" });
}

export async function updateAlertConfig(payload: Partial<AlertConfig>): Promise<AlertConfig> {
	return await api.put({ url: "/custom/alerts/config", data: payload });
}

export async function sendTestAlert(): Promise<{ results: Array<{ channel: string; ok: boolean; error?: string }> }> {
	return await api.post({ url: "/custom/alerts/test", data: {} });
}

export async function runAlertCheckNow(): Promise<{
	findings: Array<{ key: string; severity: string; title: string; message: string }>;
	sent: Array<{ key: string; results: Array<{ channel: string; ok: boolean; error?: string }> }>;
}> {
	return await api.post({ url: "/custom/alerts/run-check", data: {} });
}

export interface UpdateStatusResponse {
	enabled: boolean;
}

export interface TriggerUpdateResponse {
	triggered: boolean;
	status: number;
}

export async function getUpdateStatus(): Promise<UpdateStatusResponse> {
	return await api.get({ url: "/custom/update/status" });
}

export async function triggerRemoteUpdate(requestedVersion?: string): Promise<TriggerUpdateResponse> {
	return await api.post({
		url: "/custom/update/trigger",
		data: requestedVersion ? { requestedVersion } : {},
	});
}
