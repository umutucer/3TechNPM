import * as api from "src/api/backend/base";
import type {
	AlertConfig,
	AlertHistoryItem,
	BackupExportData,
	BackupFileItem,
	BackupImportReport,
	BackupScheduleConfig,
	BrandingConfig,
	ColoredIndex,
	DockerDiscoveryResponse,
	HostHealthResult,
	HostLiveLogsResponse,
	HostNginxConfigResponse,
	HostTrafficDetails,
	HostTrafficSummary,
	IndexSummary,
	NginxTestResponse,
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

export interface TelegramDiscoveredChat {
	id: string;
	type: string;
	title: string;
	username: string;
}

export interface TelegramDiscoveryResponse {
	bot: {
		id: number;
		username: string;
		firstName: string;
	};
	chats: TelegramDiscoveredChat[];
}

export async function discoverTelegramChats(telegramBotToken?: string): Promise<TelegramDiscoveryResponse> {
	return await api.post({
		url: "/custom/alerts/telegram/discover",
		data: telegramBotToken?.trim() ? { telegramBotToken: telegramBotToken.trim() } : {},
	});
}

export async function sendTestAlert(
	overrides?: Partial<AlertConfig>,
): Promise<{ results: Array<{ channel: string; ok: boolean; error?: string }> }> {
	return await api.post({ url: "/custom/alerts/test", data: overrides ?? {} });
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

export type BrandingAssetSlot = "logo" | "login-logo";

export async function getBrandingConfig(): Promise<BrandingConfig> {
	return await api.get({ url: "/custom/branding" });
}

export async function updateBrandingConfig(payload: {
	appTitle?: string;
	footerText?: string;
	defaultLocale?: string;
}): Promise<BrandingConfig> {
	return await api.put({ url: "/custom/branding", data: payload });
}

export async function uploadBrandingAsset(slot: BrandingAssetSlot, file: File): Promise<BrandingConfig> {
	const formData = new FormData();
	formData.append("file", file);
	return await api.post({ url: `/custom/branding/asset/${slot}`, data: formData });
}

export async function deleteBrandingAsset(slot: BrandingAssetSlot): Promise<BrandingConfig> {
	return await api.del({ url: `/custom/branding/asset/${slot}` });
}

export async function resetBrandingConfig(): Promise<BrandingConfig> {
	return await api.post({ url: "/custom/branding/reset", data: {} });
}

export async function getAlertHistory(limit = 50): Promise<AlertHistoryItem[]> {
	return await api.get({ url: "/custom/alerts/history", params: { limit } });
}

export async function clearAlertHistory(): Promise<{ cleared: boolean }> {
	return await api.del({ url: "/custom/alerts/history" });
}

export async function getBackupSchedule(): Promise<BackupScheduleConfig> {
	return await api.get({ url: "/custom/backup/schedule" });
}

export async function updateBackupSchedule(payload: Partial<BackupScheduleConfig>): Promise<BackupScheduleConfig> {
	return await api.put({ url: "/custom/backup/schedule", data: payload });
}

export async function runScheduledBackupNow(): Promise<{
	file: string;
	size: number;
	telegramSent: boolean;
	telegramError: string;
	schedule: BackupScheduleConfig;
}> {
	return await api.post({ url: "/custom/backup/schedule/run", data: {} });
}

export async function getBackupFiles(): Promise<BackupFileItem[]> {
	return await api.get({ url: "/custom/backup/files" });
}

export async function downloadScheduledBackupFile(name: string): Promise<void> {
	await api.download({ url: `/custom/backup/files/${encodeURIComponent(name)}` }, name);
}

export async function deleteScheduledBackupFile(name: string): Promise<{ deleted: boolean; name: string }> {
	return await api.del({ url: `/custom/backup/files/${encodeURIComponent(name)}` });
}

export async function setHostMaintenanceMode(
	hostId: number,
	payload: { enabled: boolean; message?: string },
): Promise<Record<string, any>> {
	return await api.post({ url: `/custom/proxy-hosts/${hostId}/maintenance`, data: payload });
}

export async function getHostLiveLogs(
	hostId: number,
	params: { type?: "access" | "error"; filter?: "all" | "4xx" | "5xx" | "errors"; lines?: number; q?: string },
): Promise<HostLiveLogsResponse> {
	return await api.get({ url: `/custom/proxy-hosts/${hostId}/live-logs`, params });
}

export async function getHostNginxConfig(hostId: number): Promise<HostNginxConfigResponse> {
	return await api.get({ url: `/custom/proxy-hosts/${hostId}/nginx-config` });
}

export async function testNginxConfig(): Promise<NginxTestResponse> {
	return await api.post({ url: "/custom/nginx/test", data: {} });
}
