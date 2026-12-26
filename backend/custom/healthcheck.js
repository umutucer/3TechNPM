import net from "node:net";
import { performance } from "node:perf_hooks";

const DEFAULT_CACHE_TTL_MS = 30 * 1000;
const DEFAULT_TIMEOUT_MS = 2500;
const MAX_CONCURRENCY = 6;

const extractHostname = (rawHost) => {
	if (typeof rawHost !== "string") {
		return "";
	}
	const trimmed = rawHost.trim();
	if (!trimmed) {
		return "";
	}
	const withoutPath = trimmed.split("/")[0];
	if (withoutPath.startsWith("[") && withoutPath.endsWith("]")) {
		return withoutPath.slice(1, -1);
	}
	return withoutPath;
};

const defaultProbeTarget = ({ forward_host, forward_port, timeoutMs = DEFAULT_TIMEOUT_MS }) => {
	const host = extractHostname(forward_host);
	const port = Number.parseInt(forward_port, 10);
	const checked_at = new Date().toISOString();

	if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
		return Promise.resolve({
			reachable: false,
			latency_ms: null,
			error: "Invalid target host or port",
			checked_at,
		});
	}

	return new Promise((resolve) => {
		const start = performance.now();
		let settled = false;
		const socket = net.createConnection({ host, port });

		const finish = (result) => {
			if (settled) {
				return;
			}
			settled = true;
			socket.destroy();
			resolve({ ...result, checked_at: new Date().toISOString() });
		};

		socket.setTimeout(timeoutMs);
		socket.once("connect", () => {
			finish({
				reachable: true,
				latency_ms: Math.max(1, Math.round(performance.now() - start)),
				error: null,
			});
		});
		socket.once("timeout", () => {
			finish({
				reachable: false,
				latency_ms: null,
				error: `Timeout after ${timeoutMs}ms`,
			});
		});
		socket.once("error", (err) => {
			finish({
				reachable: false,
				latency_ms: null,
				error: err?.code || err?.message || "Connection failed",
			});
		});
	});
};

const createHealthcheckService = ({
	getProxyHostInternal,
	probeTarget = defaultProbeTarget,
	cacheTtlMs = DEFAULT_CACHE_TTL_MS,
} = {}) => {
	const cache = new Map();

	const getCached = (hostId) => {
		const entry = cache.get(hostId);
		if (!entry) {
			return null;
		}
		if (Date.now() - entry.ts > cacheTtlMs) {
			cache.delete(hostId);
			return null;
		}
		return entry.result;
	};

	const setCached = (hostId, result) => {
		cache.set(hostId, { ts: Date.now(), result });
	};

	const probeHost = async (host, forceRefresh = false) => {
		if (!host.enabled) {
			return {
				reachable: null,
				disabled: true,
				latency_ms: null,
				error: null,
				checked_at: new Date().toISOString(),
			};
		}
		if (!forceRefresh) {
			const cached = getCached(host.id);
			if (cached) {
				return cached;
			}
		}
		const result = await probeTarget({
			forward_scheme: host.forward_scheme,
			forward_host: host.forward_host,
			forward_port: host.forward_port,
		});
		setCached(host.id, result);
		return result;
	};

	const checkAll = async (access, { refresh = false } = {}) => {
		const internalProxyHost = await getProxyHostInternal();
		const hosts = await internalProxyHost.getAll(access);
		const results = {};

		for (let i = 0; i < hosts.length; i += MAX_CONCURRENCY) {
			const chunk = hosts.slice(i, i + MAX_CONCURRENCY);
			const entries = await Promise.all(
				chunk.map(async (host) => [host.id, await probeHost(host, refresh)]),
			);
			for (const [id, result] of entries) {
				results[id] = result;
			}
		}

		return results;
	};

	const checkOne = async (access, hostId) => {
		const parsedId = Number.parseInt(hostId, 10);
		const internalProxyHost = await getProxyHostInternal();
		const host = await internalProxyHost.get(access, { id: parsedId });
		return probeHost(host, true);
	};

	return {
		checkAll,
		checkOne,
		probeHost,
		clearCache: () => cache.clear(),
	};
};

const healthcheckService = createHealthcheckService({
	getProxyHostInternal: async () => (await import("../internal/proxy-host.js")).default,
});

export { createHealthcheckService, defaultProbeTarget, extractHostname };
export default healthcheckService;
