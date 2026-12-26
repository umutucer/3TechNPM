import * as api from "src/api/backend/base";
import type { ProxyPage } from "./types";

export interface ProxyPagePayload {
	name: string;
	slug?: string;
	color: string;
}

export interface DeleteProxyPageResult {
	deleted: boolean;
	fallbackPageId: string;
	pages: ProxyPage[];
}

export async function getProxyPages(): Promise<ProxyPage[]> {
	return await api.get({
		url: "/custom/proxy-pages",
	});
}

export async function createProxyPage(payload: ProxyPagePayload): Promise<ProxyPage> {
	return await api.post({
		url: "/custom/proxy-pages",
		data: payload,
	});
}

export async function updateProxyPage(id: string, payload: Partial<ProxyPagePayload>): Promise<ProxyPage> {
	return await api.put({
		url: `/custom/proxy-pages/${encodeURIComponent(id)}`,
		data: payload,
	});
}

export async function reorderProxyPages(orderedIds: string[]): Promise<ProxyPage[]> {
	return await api.put({
		url: "/custom/proxy-pages/reorder",
		data: { orderedIds },
	});
}

export async function deleteProxyPage(id: string): Promise<DeleteProxyPageResult> {
	return await api.del({
		url: `/custom/proxy-pages/${encodeURIComponent(id)}`,
	});
}

export interface UpdateStatusResponse {
	enabled: boolean;
}

export interface TriggerUpdateResponse {
	triggered: boolean;
	status: number;
}

export async function getUpdateStatus(): Promise<UpdateStatusResponse> {
	return await api.get({
		url: "/custom/update/status",
	});
}

export async function triggerRemoteUpdate(requestedVersion?: string): Promise<TriggerUpdateResponse> {
	return await api.post({
		url: "/custom/update/trigger",
		data: requestedVersion ? { requestedVersion } : {},
	});
}
