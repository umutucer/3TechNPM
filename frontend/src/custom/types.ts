import type { ProxyHost, RedirectionHost, Stream } from "src/api/backend";

export interface HostWithMeta {
	meta?: Record<string, any>;
}

export interface ProxyPage {
	id: string;
	name: string;
	slug: string;
	color: string;
	sortOrder: number;
	allowedUserIds?: number[];
	createdOn: string;
	modifiedOn: string;
}

export interface ColoredIndex {
	text: string;
	color: string;
}

export interface IndexSummary extends ColoredIndex {
	count: number;
}

export interface ProxyHostCustomMeta {
	proxyPageId?: string;
	proxy_page_id?: string;
	proxyIndexes?: ColoredIndex[];
	proxy_indexes?: ColoredIndex[];
	notes?: string;
}

export interface HostHealthResult {
	reachable: boolean | null;
	disabled?: boolean;
	latencyMs: number | null;
	error: string | null;
	checkedAt: string;
}

export interface HostTrafficSummary {
	total: number;
	s2xx: number;
	s3xx: number;
	s4xx: number;
	s5xx: number;
}

export interface HostTrafficDetails extends HostTrafficSummary {
	hostId: number;
	recentErrors: string[];
	updatedAt: string;
}

export interface DockerContainerTarget {
	id: string;
	name: string;
	image: string;
	ipAddress: string;
	ports: number[];
}

export interface DockerDiscoveryResponse {
	available: boolean;
	targets: DockerContainerTarget[];
}

export interface AlertConfig {
	enabled: boolean;
	telegramBotToken: string;
	telegramChatId: string;
	discordWebhookUrl: string;
	genericWebhookUrl: string;
	notifySslExpiringDays: number;
	notifyHostDown: boolean;
	notifyNginxError: boolean;
	notifyNewVersion: boolean;
	checkIntervalMinutes: number;
	telegramCommandsEnabled?: boolean;
}

export interface AlertHistoryItem {
	id: string;
	alertKey: string;
	severity: string;
	title: string;
	message: string;
	channels: Array<{ channel: string; ok: boolean; error?: string }>;
	ok: boolean;
	createdOn: string;
}

export interface BackupScheduleConfig {
	enabled: boolean;
	intervalHours: number;
	keepLast: number;
	sendToTelegram: boolean;
	lastRunAt: string;
	lastStatus: string;
	lastFile: string;
}

export interface BackupFileItem {
	name: string;
	size: number;
	createdOn: string;
}

export interface HostLiveLogsResponse {
	type: "access" | "error";
	filter: string;
	total: number;
	lines: string[];
	exists: boolean;
}

export interface HostNginxConfigResponse {
	exists: boolean;
	path: string;
	content: string;
}

export interface NginxTestResponse {
	ok: boolean;
	output: string;
}

export interface BackupExportData {
	format: string;
	exportedAt: string;
	pages: Array<{
		id: string;
		name: string;
		slug: string;
		color: string;
		sortOrder: number;
		allowedUserIds: number[];
	}>;
	proxyHosts: Array<Record<string, any>>;
}

export interface BackupImportReport {
	pagesCreated: number;
	pagesExisting: number;
	hostsCreated: number;
	hostsSkipped: Array<{ domains: string[]; reason: string }>;
	errors: Array<{ domains: string[]; message: string }>;
}

export type IndexMatchMode = "any" | "all";

export const DEFAULT_PAGE_COLOR = "#74b816";

export const PRESET_COLORS = [
	"#74b816",
	"#206bc4",
	"#4299e1",
	"#4263eb",
	"#ae3ec9",
	"#d6336c",
	"#d63939",
	"#f76707",
	"#f59f00",
	"#0ca678",
	"#17a2b8",
	"#64748b",
] as const;

const TURKISH_CHAR_MAP: Record<string, string> = {
	ğ: "g",
	Ğ: "g",
	ü: "u",
	Ü: "u",
	ş: "s",
	Ş: "s",
	ı: "i",
	İ: "i",
	ö: "o",
	Ö: "o",
	ç: "c",
	Ç: "c",
};

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function slugifyPageName(input: string): string {
	const transliterated = String(input ?? "").replace(/[ğĞüÜşŞıİöÖçÇ]/g, (ch) => TURKISH_CHAR_MAP[ch] || ch);
	const normalized = transliterated
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 80)
		.replace(/-+$/g, "");
	return normalized || "page";
}

export function isValidHexColor(color: string): boolean {
	return typeof color === "string" && HEX_COLOR_RE.test(color.trim());
}

export function sanitizeHexColor(color?: string | null): string {
	if (typeof color === "string" && isValidHexColor(color)) {
		return color.trim().toLowerCase();
	}
	return DEFAULT_PAGE_COLOR;
}

/**
 * Computes an accessible foreground text color (#ffffff or #1e293b) for a hex background using WCAG luminance.
 */
export function getContrastTextColor(hex: string): "#ffffff" | "#1e293b" {
	const clean = sanitizeHexColor(hex).slice(1);
	const full =
		clean.length === 3
			? clean
					.split("")
					.map((ch) => ch + ch)
					.join("")
			: clean;

	const toLinear = (val: number) => {
		const s = val / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};

	const r = Number.parseInt(full.slice(0, 2), 16);
	const g = Number.parseInt(full.slice(2, 4), 16);
	const b = Number.parseInt(full.slice(4, 6), 16);

	const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
	return luminance > 0.4 ? "#1e293b" : "#ffffff";
}

export function getHostPageId(host: HostWithMeta, pages: ProxyPage[]): string {
	const fallbackId = pages[0]?.id ?? "default";
	const meta = (host?.meta ?? {}) as ProxyHostCustomMeta;
	const rawPageId = meta.proxyPageId ?? meta.proxy_page_id;
	if (typeof rawPageId === "string" && rawPageId.trim() !== "") {
		if (pages.length === 0 || pages.some((p) => p.id === rawPageId)) {
			return rawPageId;
		}
	}
	return fallbackId;
}

export function getHostPage(host: HostWithMeta, pages: ProxyPage[]): ProxyPage | undefined {
	const pageId = getHostPageId(host, pages);
	return pages.find((p) => p.id === pageId) ?? pages[0];
}

export function getHostNotes(host?: HostWithMeta | null): string {
	const meta = (host?.meta ?? {}) as ProxyHostCustomMeta;
	return typeof meta.notes === "string" ? meta.notes.trim() : "";
}

export function getHostIndexes(host?: HostWithMeta | null): ColoredIndex[] {
	const meta = (host?.meta ?? {}) as ProxyHostCustomMeta;
	const raw = meta.proxyIndexes ?? meta.proxy_indexes;
	if (!Array.isArray(raw)) {
		return [];
	}
	const result: ColoredIndex[] = [];
	const seen = new Set<string>();
	for (const item of raw) {
		if (!item || typeof item !== "object") {
			continue;
		}
		const text = typeof item.text === "string" ? item.text.trim() : "";
		if (!text) {
			continue;
		}
		const key = text.toLowerCase();
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		result.push({
			text,
			color: sanitizeHexColor(item.color),
		});
	}
	return result;
}

export function collectExistingIndexes(hosts: HostWithMeta[] = []): ColoredIndex[] {
	const seen = new Set<string>();
	const result: ColoredIndex[] = [];
	for (const host of hosts) {
		for (const idx of getHostIndexes(host)) {
			const key = `${idx.text.toLowerCase()}::${idx.color.toLowerCase()}`;
			if (!seen.has(key)) {
				seen.add(key);
				result.push(idx);
			}
		}
	}
	return result.sort((a, b) => a.text.localeCompare(b.text));
}

export function matchesIndexFilter(
	host: HostWithMeta,
	selectedIndexes: string[],
	matchMode: IndexMatchMode = "any",
): boolean {
	if (!selectedIndexes.length) {
		return true;
	}
	const hostKeys = new Set(getHostIndexes(host).map((idx) => idx.text.toLowerCase()));
	const selectedKeys = selectedIndexes.map((s) => s.toLowerCase().trim()).filter(Boolean);
	if (!selectedKeys.length) {
		return true;
	}
	return matchMode === "all"
		? selectedKeys.every((key) => hostKeys.has(key))
		: selectedKeys.some((key) => hostKeys.has(key));
}

function matchesCommonMetaSearch(host: HostWithMeta, query: string, pages: ProxyPage[] = []): boolean {
	if (getHostNotes(host).toLowerCase().includes(query)) {
		return true;
	}
	if (getHostIndexes(host).some((idx) => idx.text.toLowerCase().includes(query))) {
		return true;
	}
	const page = getHostPage(host, pages);
	if (page && (page.name.toLowerCase().includes(query) || page.slug.toLowerCase().includes(query))) {
		return true;
	}
	return false;
}

export function matchesProxyHostSearch(host: ProxyHost, rawQuery: string, pages: ProxyPage[] = []): boolean {
	const query = rawQuery.toLowerCase().trim();
	if (!query) {
		return true;
	}
	if (host.domainNames?.some((domain) => domain.toLowerCase().includes(query))) {
		return true;
	}
	if (host.forwardHost?.toLowerCase().includes(query)) {
		return true;
	}
	if (`${host.forwardPort}`.includes(query)) {
		return true;
	}
	return matchesCommonMetaSearch(host, query, pages);
}

export function matchesRedirectionHostSearch(
	host: RedirectionHost,
	rawQuery: string,
	pages: ProxyPage[] = [],
): boolean {
	const query = rawQuery.toLowerCase().trim();
	if (!query) {
		return true;
	}
	if (host.domainNames?.some((domain) => domain.toLowerCase().includes(query))) {
		return true;
	}
	if (host.forwardDomainName?.toLowerCase().includes(query)) {
		return true;
	}
	return matchesCommonMetaSearch(host, query, pages);
}

export function matchesStreamSearch(host: Stream, rawQuery: string, pages: ProxyPage[] = []): boolean {
	const query = rawQuery.toLowerCase().trim();
	if (!query) {
		return true;
	}
	if (`${host.incomingPort}`.includes(query)) {
		return true;
	}
	if (`${host.forwardingPort}`.includes(query)) {
		return true;
	}
	if (host.forwardingHost?.toLowerCase().includes(query)) {
		return true;
	}
	return matchesCommonMetaSearch(host, query, pages);
}

export interface BrandingConfig {
	appTitle: string;
	footerText: string;
	defaultLocale: string;
	hasCustomLogo: boolean;
	logoUrl: string;
	hasCustomLoginLogo: boolean;
	loginLogoUrl: string;
}

export const DEFAULT_BRANDING: BrandingConfig = {
	appTitle: "3TechNginx",
	footerText: "3TechNginx",
	defaultLocale: "tr",
	hasCustomLogo: false,
	logoUrl: "",
	hasCustomLoginLogo: false,
	loginLogoUrl: "",
};
