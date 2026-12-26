import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import errs from "../lib/error.js";

const MAINT_START = "# [3TECH-MAINTENANCE-START]";
const MAINT_END = "# [3TECH-MAINTENANCE-END]";
const DEFAULT_MAINTENANCE_DIR = "/data/custom-maintenance";
const DEFAULT_LOGS_DIR = "/data/logs";
const DEFAULT_NGINX_DIR = "/data/nginx";
const MAX_LOG_READ_BYTES = 256 * 1024;
const ALLOWED_LOG_TYPES = new Set(["access", "error"]);
const STATUS_4XX_RE = /(?:\b4\d{2}\b(?:\s+\d{3})?)/;
const ACCESS_STATUS_RE = /^\[[^\]]+\]\s+(?:-\s+)?(\d{3})\b/;
const COMMON_STATUS_RE = /\]\s+"[^"]*"\s+(\d{3})\b/;

const escapeHtml = (value) =>
	String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

const parseHostId = (raw) => {
	const id = Number.parseInt(raw, 10);
	if (!Number.isInteger(id) || id <= 0 || String(id) !== String(raw).trim()) {
		throw new errs.ValidationError("Invalid proxy host ID");
	}
	return id;
};

const stripMaintenanceBlock = (advancedConfig = "") => {
	const text = String(advancedConfig ?? "");
	const startIdx = text.indexOf(MAINT_START);
	if (startIdx === -1) {
		return text.trim();
	}
	const endIdx = text.indexOf(MAINT_END, startIdx);
	if (endIdx === -1) {
		return text.slice(0, startIdx).trim();
	}
	const before = text.slice(0, startIdx).trimEnd();
	const after = text.slice(endIdx + MAINT_END.length).trimStart();
	return [before, after].filter(Boolean).join("\n\n").trim();
};

const buildMaintenanceBlock = (hostId, maintenanceDir = DEFAULT_MAINTENANCE_DIR) => {
	return [
		MAINT_START,
		"error_page 503 @3tech_maintenance;",
		"location @3tech_maintenance {",
		"  internal;",
		`  root ${maintenanceDir};`,
		`  rewrite ^ /host-${hostId}.html break;`,
		"  add_header Retry-After 300 always;",
		"}",
		"if ($uri !~ ^/\\.well-known/acme-challenge/) {",
		"  return 503;",
		"}",
		MAINT_END,
	].join("\n");
};

const renderMaintenanceHtml = (domainLabel, message) => {
	const safeDomain = escapeHtml(domainLabel);
	const safeMsg = escapeHtml(message || "This service is temporarily undergoing maintenance. Please try again shortly.");
	return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>503 — ${safeDomain}</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; display: flex; min-height: 100vh; align-items: center; justify-content: center; }
  .card { max-width: 520px; padding: 2.5rem; border-radius: 16px; background: #1e293b; border: 1px solid #334155; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,.35); }
  .code { display: inline-block; padding: .25rem .75rem; border-radius: 999px; background: rgba(245,158,11,.15); color: #fbbf24; font-weight: 700; font-size: .85rem; margin-bottom: 1rem; }
  h1 { margin: 0 0 .75rem; font-size: 1.5rem; color: #f8fafc; }
  p { margin: 0; line-height: 1.6; color: #cbd5e1; }
  .domain { margin-top: 1.25rem; font-family: ui-monospace, monospace; font-size: .85rem; color: #94a3b8; }
</style>
</head>
<body>
  <div class="card">
    <div class="code">HTTP 503 · BAKIM MODU</div>
    <h1>Kısa Bir Bakımdayız</h1>
    <p>${safeMsg}</p>
    <div class="domain">${safeDomain}</div>
  </div>
</body>
</html>
`;
};

const readTailText = (filePath, maxBytes = MAX_LOG_READ_BYTES) => {
	if (!fs.existsSync(filePath)) {
		return "";
	}
	const stat = fs.statSync(filePath);
	if (stat.size === 0) {
		return "";
	}
	const start = Math.max(0, stat.size - maxBytes);
	const length = stat.size - start;
	const fd = fs.openSync(filePath, "r");
	try {
		const buf = Buffer.alloc(length);
		fs.readSync(fd, buf, 0, length, start);
		return buf.toString("utf8");
	} finally {
		fs.closeSync(fd);
	}
};

const getAccessLogStatusCode = (line) => {
	const match = ACCESS_STATUS_RE.exec(line) || COMMON_STATUS_RE.exec(line);
	return match ? Number.parseInt(match[1], 10) : null;
};

const defaultExecFile = (cmd, args, options) =>
	new Promise((resolve) => {
		execFile(cmd, args, options, (error, stdout, stderr) => {
			resolve({
				ok: !error,
				output: [stdout, stderr, error && !stderr ? error.message : ""].filter(Boolean).join("\n").trim(),
			});
		});
	});

const createHostOpsService = ({
	getProxyHostInternal,
	maintenanceDir = DEFAULT_MAINTENANCE_DIR,
	logsDir = DEFAULT_LOGS_DIR,
	nginxDir = DEFAULT_NGINX_DIR,
	execFileImpl = defaultExecFile,
} = {}) => {
	const setMaintenanceMode = async (access, rawHostId, data = {}) => {
		await access.can("settings:update");
		const hostId = parseHostId(rawHostId);
		const enabled = Boolean(data?.enabled);
		const cleanMessage = typeof data?.message === "string" ? data.message.trim().slice(0, 400) : "";

		const internalProxyHost = await getProxyHostInternal();
		const host = await internalProxyHost.get(access, { id: hostId });
		const stripped = stripMaintenanceBlock(host.advanced_config || "");
		const htmlPath = path.join(maintenanceDir, `host-${hostId}.html`);

		let nextAdvancedConfig = stripped;
		if (enabled) {
			fs.mkdirSync(maintenanceDir, { recursive: true });
			const domainLabel = Array.isArray(host.domain_names) && host.domain_names[0] ? host.domain_names[0] : `host-${hostId}`;
			fs.writeFileSync(htmlPath, renderMaintenanceHtml(domainLabel, cleanMessage), "utf8");
			const block = buildMaintenanceBlock(hostId, maintenanceDir);
			nextAdvancedConfig = stripped ? `${stripped}\n\n${block}` : block;
		} else if (fs.existsSync(htmlPath)) {
			fs.unlinkSync(htmlPath);
		}

		const nextMeta = {
			...(host.meta || {}),
			maintenance_mode: enabled,
			...(cleanMessage ? { maintenance_message: cleanMessage } : {}),
		};
		if (!enabled && !cleanMessage) {
			delete nextMeta.maintenance_message;
		}

		return internalProxyHost.update(access, {
			id: hostId,
			advanced_config: nextAdvancedConfig,
			meta: nextMeta,
		});
	};

	const getHostLogs = async (access, rawHostId, query = {}) => {
		const hostId = parseHostId(rawHostId);
		const internalProxyHost = await getProxyHostInternal();
		// Enforces host visibility/ownership permissions
		await internalProxyHost.get(access, { id: hostId });

		const type = ALLOWED_LOG_TYPES.has(query?.type) ? query.type : "access";
		const filter = ["all", "4xx", "5xx", "errors"].includes(query?.filter) ? query.filter : "all";
		const maxLines = Math.min(500, Math.max(10, Number.parseInt(query?.lines, 10) || 150));
		const q = typeof query?.q === "string" ? query.q.trim().toLowerCase() : "";

		const filePath = path.join(logsDir, `proxy-host-${hostId}_${type}.log`);
		const rawText = readTailText(filePath);
		const allLines = rawText ? rawText.split("\n").filter(Boolean) : [];

		const filtered = allLines.filter((line) => {
			if (q && !line.toLowerCase().includes(q)) {
				return false;
			}
			if (type === "access" && filter !== "all") {
				const code = getAccessLogStatusCode(line);
				if (code === null) {
					return STATUS_4XX_RE.test(line) && (filter === "4xx" || filter === "errors");
				}
				if (filter === "4xx") return code >= 400 && code < 500;
				if (filter === "5xx") return code >= 500 && code < 600;
				if (filter === "errors") return code >= 400;
			}
			return true;
		});

		return {
			type,
			filter,
			total: filtered.length,
			lines: filtered.slice(-maxLines),
			exists: fs.existsSync(filePath),
		};
	};

	const getHostConfig = async (access, rawHostId) => {
		await access.can("settings:update");
		const hostId = parseHostId(rawHostId);
		const filePath = path.join(nginxDir, "proxy_host", `${hostId}.conf`);
		if (!fs.existsSync(filePath)) {
			return { exists: false, path: filePath, content: "" };
		}
		return {
			exists: true,
			path: filePath,
			content: fs.readFileSync(filePath, "utf8"),
		};
	};

	const testNginxConfig = async (access) => {
		await access.can("settings:update");
		return execFileImpl("/usr/sbin/nginx", ["-t"], { timeout: 5000 });
	};

	return {
		setMaintenanceMode,
		getHostLogs,
		getHostConfig,
		testNginxConfig,
	};
};

const hostOpsService = createHostOpsService({
	getProxyHostInternal: async () => (await import("../internal/proxy-host.js")).default,
});

export {
	MAINT_END,
	MAINT_START,
	buildMaintenanceBlock,
	createHostOpsService,
	escapeHtml,
	renderMaintenanceHtml,
	stripMaintenanceBlock,
};
export default hostOpsService;
