export interface NginxPreset {
	id: string;
	label: string;
	description: string;
	snippet: string;
}

export const NGINX_PRESETS: NginxPreset[] = [
	{
		id: "upload-100m",
		label: "100MB Upload",
		description: "client_max_body_size 100m",
		snippet: "client_max_body_size 100m;",
	},
	{
		id: "security-headers",
		label: "Security Headers",
		description: "X-Content-Type-Options, X-Frame-Options, Referrer-Policy",
		snippet: [
			"add_header X-Content-Type-Options nosniff always;",
			"add_header X-Frame-Options SAMEORIGIN always;",
			'add_header Referrer-Policy "strict-origin-when-cross-origin" always;',
		].join("\n"),
	},
	{
		id: "cors-open",
		label: "CORS",
		description: "Allow cross-origin API requests",
		snippet: [
			"add_header Access-Control-Allow-Origin * always;",
			'add_header Access-Control-Allow-Methods "GET, POST, PUT, PATCH, DELETE, OPTIONS" always;',
			'add_header Access-Control-Allow-Headers "Authorization, Content-Type, Accept" always;',
		].join("\n"),
	},
	{
		id: "sse-no-buffer",
		label: "SSE / Streaming",
		description: "Disable proxy buffering for streaming APIs",
		snippet: [
			"proxy_buffering off;",
			"proxy_cache off;",
			"chunked_transfer_encoding off;",
			"proxy_read_timeout 3600s;",
		].join("\n"),
	},
	{
		id: "long-timeouts",
		label: "Extended Timeouts",
		description: "300s connect/send/read timeouts",
		snippet: ["proxy_connect_timeout 300s;", "proxy_send_timeout 300s;", "proxy_read_timeout 300s;"].join("\n"),
	},
	{
		id: "maintenance-503",
		label: "Maintenance 503",
		description: "Temporarily return HTTP 503",
		snippet: "return 503;",
	},
];

function markersFor(id: string) {
	return {
		start: `# [3TECH-PRESET:${id}:START]`,
		end: `# [3TECH-PRESET:${id}:END]`,
	};
}

export function isPresetEnabled(config: string, presetId: string): boolean {
	const { start, end } = markersFor(presetId);
	return config.includes(start) && config.includes(end);
}

export function togglePresetInConfig(config: string, preset: NginxPreset): string {
	const { start, end } = markersFor(preset.id);
	const current = config ?? "";

	if (isPresetEnabled(current, preset.id)) {
		const escapedStart = start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const escapedEnd = end.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const re = new RegExp(`\\n?${escapedStart}[\\s\\S]*?${escapedEnd}\\n?`, "g");
		return current.replace(re, "\n").replace(/\n{3,}/g, "\n\n").trim();
	}

	const block = `${start}\n${preset.snippet}\n${end}`;
	const trimmed = current.trim();
	return trimmed ? `${trimmed}\n\n${block}` : block;
}
