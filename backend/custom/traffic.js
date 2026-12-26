import fs from "node:fs";
import path from "node:path";

const DEFAULT_LOGS_DIR = "/data/logs";
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const NPM_LOG_RE = /^\[([^\]]+)\]\s+(?:-\s+)?(\d{3})\b/;
const COMMON_LOG_RE = /\[([^\]]+)\]\s+"[^"]*"\s+(\d{3})\b/;
const MONTHS = {
	Jan: 0,
	Feb: 1,
	Mar: 2,
	Apr: 3,
	May: 4,
	Jun: 5,
	Jul: 6,
	Aug: 7,
	Sep: 8,
	Oct: 9,
	Nov: 10,
	Dec: 11,
};

const parseNginxDate = (raw) => {
	const match = /^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})\s+([+-]\d{4})$/.exec(raw);
	if (!match) {
		return null;
	}
	const [, dd, mon, yyyy, hh, mm, ss, tz] = match;
	const monthIndex = MONTHS[mon];
	if (typeof monthIndex === "undefined") {
		return null;
	}
	const iso = `${yyyy}-${String(monthIndex + 1).padStart(2, "0")}-${dd}T${hh}:${mm}:${ss}${tz.slice(0, 3)}:${tz.slice(3)}`;
	const ts = Date.parse(iso);
	return Number.isNaN(ts) ? null : ts;
};

const parseAccessLogText = (text, cutoffMs = Date.now() - ONE_DAY_MS) => {
	const stats = {
		total: 0,
		s2xx: 0,
		s3xx: 0,
		s4xx: 0,
		s5xx: 0,
	};
	if (!text) {
		return stats;
	}

	const lines = text.split("\n");
	for (const line of lines) {
		if (!line) {
			continue;
		}
		const match = NPM_LOG_RE.exec(line) || COMMON_LOG_RE.exec(line);
		if (!match) {
			continue;
		}
		const ts = parseNginxDate(match[1]);
		if (ts !== null && ts < cutoffMs) {
			continue;
		}
		const code = Number.parseInt(match[2], 10);
		if (code < 100 || code >= 600) {
			continue;
		}
		stats.total += 1;
		if (code >= 200 && code < 300) stats.s2xx += 1;
		else if (code >= 300 && code < 400) stats.s3xx += 1;
		else if (code >= 400 && code < 500) stats.s4xx += 1;
		else if (code >= 500) stats.s5xx += 1;
	}

	return stats;
};

const readTail = (filePath, maxBytes = DEFAULT_MAX_BYTES) => {
	try {
		if (!fs.existsSync(filePath)) {
			return "";
		}
		const stat = fs.statSync(filePath);
		if (stat.size === 0) {
			return "";
		}
		const length = Math.min(stat.size, maxBytes);
		const start = stat.size - length;
		const fd = fs.openSync(filePath, "r");
		try {
			const buffer = Buffer.alloc(length);
			fs.readSync(fd, buffer, 0, length, start);
			const raw = buffer.toString("utf8");
			if (start > 0) {
				const firstNl = raw.indexOf("\n");
				return firstNl >= 0 ? raw.slice(firstNl + 1) : raw;
			}
			return raw;
		} finally {
			fs.closeSync(fd);
		}
	} catch {
		return "";
	}
};

const createTrafficService = ({ getProxyHostInternal, logsDir = DEFAULT_LOGS_DIR } = {}) => {
	const getSummaryAll = async (access) => {
		const internalProxyHost = await getProxyHostInternal();
		const hosts = await internalProxyHost.getAll(access);
		const cutoffMs = Date.now() - ONE_DAY_MS;
		const summary = {};

		for (const host of hosts) {
			const accessLog = path.join(logsDir, `proxy-host-${host.id}_access.log`);
			summary[host.id] = parseAccessLogText(readTail(accessLog), cutoffMs);
		}

		return summary;
	};

	const getHostDetails = async (access, hostId) => {
		const parsedId = Number.parseInt(hostId, 10);
		const internalProxyHost = await getProxyHostInternal();
		await internalProxyHost.get(access, { id: parsedId });

		const accessLog = path.join(logsDir, `proxy-host-${parsedId}_access.log`);
		const errorLog = path.join(logsDir, `proxy-host-${parsedId}_error.log`);
		const stats = parseAccessLogText(readTail(accessLog), Date.now() - ONE_DAY_MS);
		const errorLines = readTail(errorLog, 128 * 1024)
			.split("\n")
			.filter(Boolean)
			.slice(-20);

		return {
			host_id: parsedId,
			...stats,
			recent_errors: errorLines,
			updated_at: new Date().toISOString(),
		};
	};

	return {
		getSummaryAll,
		getHostDetails,
	};
};

const trafficService = createTrafficService({
	getProxyHostInternal: async () => (await import("../internal/proxy-host.js")).default,
});

export { createTrafficService, parseAccessLogText, parseNginxDate, readTail };
export default trafficService;
