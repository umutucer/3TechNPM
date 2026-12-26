import errs from "../lib/error.js";
import { sanitizeColor } from "./proxy-pages.js";

const MAX_BULK_IDS = 200;
const MAX_INDEX_TEXT_LENGTH = 40;

const sanitizeIndex = (raw) => {
	if (!raw || typeof raw !== "object") {
		return null;
	}
	const text = typeof raw.text === "string" ? raw.text.trim().slice(0, MAX_INDEX_TEXT_LENGTH) : "";
	if (!text) {
		return null;
	}
	return {
		text,
		color: sanitizeColor(raw.color),
	};
};

const getHostIndexes = (meta) => {
	if (!meta || !Array.isArray(meta.proxy_indexes)) {
		return [];
	}
	const seen = new Set();
	const result = [];
	for (const item of meta.proxy_indexes) {
		const sanitized = sanitizeIndex(item);
		if (!sanitized) {
			continue;
		}
		const key = sanitized.text.toLowerCase();
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		result.push(sanitized);
	}
	return result;
};

const isAdminAccess = async (access) => {
	if (access?.isAdmin === true || access?.token?.hasScope?.("admin")) {
		return true;
	}
	try {
		await access.can("settings:update");
		return true;
	} catch {
		return false;
	}
};

const createProxyOpsService = ({ getProxyHostInternal, getProxyHostModel, getProxyPagesService }) => {
	const bulk = async (access, data = {}) => {
		const action = typeof data.action === "string" ? data.action.trim() : "";
		const validActions = ["move_page", "add_index", "remove_index", "enable", "disable"];
		if (!validActions.includes(action)) {
			throw new errs.ValidationError(`Invalid bulk action: ${action}`);
		}

		if (!Array.isArray(data.host_ids) || data.host_ids.length === 0) {
			throw new errs.ValidationError("host_ids must be a non-empty array");
		}
		if (data.host_ids.length > MAX_BULK_IDS) {
			throw new errs.ValidationError(`Maximum ${MAX_BULK_IDS} hosts per bulk operation`);
		}

		const hostIds = [...new Set(data.host_ids.map((id) => Number.parseInt(id, 10)).filter((id) => id > 0))];
		if (hostIds.length === 0) {
			throw new errs.ValidationError("No valid host IDs provided");
		}

		const internalProxyHost = await getProxyHostInternal();
		const ProxyHostModel = await getProxyHostModel();

		let targetPageId = null;
		let targetIndex = null;
		let targetIndexText = null;

		if (action === "move_page") {
			targetPageId = typeof data.page_id === "string" ? data.page_id.trim() : "";
			if (!targetPageId) {
				throw new errs.ValidationError("page_id is required for move_page");
			}
			const proxyPages = await getProxyPagesService();
			const pages = await proxyPages.list(access);
			if (!pages.some((p) => p.id === targetPageId)) {
				throw new errs.ItemNotFoundError(targetPageId);
			}
		} else if (action === "add_index") {
			targetIndex = sanitizeIndex(data.index);
			if (!targetIndex) {
				throw new errs.ValidationError("Valid index text is required for add_index");
			}
		} else if (action === "remove_index") {
			targetIndexText = typeof data.text === "string" ? data.text.trim().toLowerCase() : "";
			if (!targetIndexText) {
				throw new errs.ValidationError("Index text is required for remove_index");
			}
		}

		const updated_ids = [];
		const skipped_ids = [];
		const errors = [];

		for (const id of hostIds) {
			try {
				const host = await internalProxyHost.get(access, { id });
				const meta = host.meta && typeof host.meta === "object" ? { ...host.meta } : {};

				if (action === "move_page") {
					if (meta.proxy_page_id === targetPageId) {
						skipped_ids.push(id);
						continue;
					}
					meta.proxy_page_id = targetPageId;
					await ProxyHostModel.query().where({ id }).patch({ meta });
					updated_ids.push(id);
				} else if (action === "add_index") {
					const indexes = getHostIndexes(meta);
					const exists = indexes.some((idx) => idx.text.toLowerCase() === targetIndex.text.toLowerCase());
					if (exists) {
						skipped_ids.push(id);
						continue;
					}
					meta.proxy_indexes = [...indexes, targetIndex];
					await ProxyHostModel.query().where({ id }).patch({ meta });
					updated_ids.push(id);
				} else if (action === "remove_index") {
					const indexes = getHostIndexes(meta);
					const next = indexes.filter((idx) => idx.text.toLowerCase() !== targetIndexText);
					if (next.length === indexes.length) {
						skipped_ids.push(id);
						continue;
					}
					meta.proxy_indexes = next;
					await ProxyHostModel.query().where({ id }).patch({ meta });
					updated_ids.push(id);
				} else if (action === "enable") {
					if (host.enabled) {
						skipped_ids.push(id);
						continue;
					}
					await internalProxyHost.enable(access, { id });
					updated_ids.push(id);
				} else if (action === "disable") {
					if (!host.enabled) {
						skipped_ids.push(id);
						continue;
					}
					await internalProxyHost.disable(access, { id });
					updated_ids.push(id);
				}
			} catch (err) {
				errors.push({ id, message: err?.message || "Operation failed" });
			}
		}

		return { action, updated_ids, skipped_ids, errors };
	};

	const cloneHost = async (access, sourceId, data = {}) => {
		await access.can("proxy_hosts:create");
		const parsedId = Number.parseInt(sourceId, 10);
		if (!Number.isInteger(parsedId) || parsedId <= 0) {
			throw new errs.ValidationError("Invalid source host ID");
		}

		const domainNames = Array.isArray(data.domain_names)
			? [...new Set(data.domain_names.map((d) => String(d ?? "").trim().toLowerCase()).filter(Boolean))]
			: [];
		if (domainNames.length === 0) {
			throw new errs.ValidationError("At least one domain name is required");
		}

		const internalProxyHost = await getProxyHostInternal();
		const source = await internalProxyHost.get(access, { id: parsedId });
		const isAdmin = await isAdminAccess(access);

		const sourceMeta = source.meta && typeof source.meta === "object" ? source.meta : {};
		const nextMeta = {
			proxy_page_id:
				typeof data.page_id === "string" && data.page_id.trim()
					? data.page_id.trim()
					: sourceMeta.proxy_page_id || "default",
			proxy_indexes: getHostIndexes(sourceMeta),
		};
		if (typeof sourceMeta.notes === "string" && sourceMeta.notes.trim()) {
			nextMeta.notes = sourceMeta.notes.trim();
		}

		const locations = Array.isArray(source.locations)
			? source.locations.map((loc) => {
					const copy = {
						path: loc.path,
						forward_scheme: loc.forward_scheme,
						forward_host: loc.forward_host,
						forward_port: loc.forward_port,
						access_list_id: loc.access_list_id || 0,
					};
					if (loc.forward_path) {
						copy.forward_path = loc.forward_path;
					}
					if (isAdmin && loc.advanced_config) {
						copy.advanced_config = loc.advanced_config;
					}
					return copy;
				})
			: [];

		const payload = {
			domain_names: domainNames,
			forward_scheme: source.forward_scheme || "http",
			forward_host: source.forward_host,
			forward_port: source.forward_port,
			access_list_id: source.access_list_id || 0,
			certificate_id: source.certificate_id || 0,
			ssl_forced: Boolean(source.ssl_forced),
			caching_enabled: Boolean(source.caching_enabled),
			block_exploits: Boolean(source.block_exploits),
			allow_websocket_upgrade: Boolean(source.allow_websocket_upgrade),
			http2_support: Boolean(source.http2_support),
			hsts_enabled: Boolean(source.hsts_enabled),
			hsts_subdomains: Boolean(source.hsts_subdomains),
			trust_forwarded_proto: Boolean(source.trust_forwarded_proto),
			enabled: true,
			advanced_config: isAdmin ? source.advanced_config || "" : "",
			locations,
			meta: nextMeta,
		};

		return internalProxyHost.create(access, payload);
	};

	const listIndexes = async (access) => {
		const internalProxyHost = await getProxyHostInternal();
		const hosts = await internalProxyHost.getAll(access);
		const map = new Map();

		for (const host of hosts) {
			for (const idx of getHostIndexes(host.meta)) {
				const key = idx.text.toLowerCase();
				const existing = map.get(key);
				if (existing) {
					existing.count += 1;
				} else {
					map.set(key, {
						text: idx.text,
						color: idx.color,
						count: 1,
					});
				}
			}
		}

		return [...map.values()].sort((a, b) => a.text.localeCompare(b.text));
	};

	const renameIndex = async (access, data = {}) => {
		await access.can("proxy_hosts:create");
		const oldText = typeof data.old_text === "string" ? data.old_text.trim() : "";
		const newText = typeof data.new_text === "string" ? data.new_text.trim().slice(0, MAX_INDEX_TEXT_LENGTH) : "";
		if (!oldText || !newText) {
			throw new errs.ValidationError("old_text and new_text are required");
		}
		const newColor = typeof data.new_color === "string" ? sanitizeColor(data.new_color) : null;
		const oldKey = oldText.toLowerCase();
		const newKey = newText.toLowerCase();

		const internalProxyHost = await getProxyHostInternal();
		const ProxyHostModel = await getProxyHostModel();
		const hosts = await internalProxyHost.getAll(access);

		let updated_count = 0;
		for (const host of hosts) {
			const meta = host.meta && typeof host.meta === "object" ? { ...host.meta } : {};
			const indexes = getHostIndexes(meta);
			let changed = false;
			const next = [];
			const seen = new Set();

			for (const idx of indexes) {
				let item = idx;
				if (idx.text.toLowerCase() === oldKey) {
					changed = true;
					item = { text: newText, color: newColor ?? idx.color };
				}
				const key = item.text.toLowerCase();
				if (!seen.has(key)) {
					seen.add(key);
					next.push(item);
				} else if (key === newKey) {
					changed = true;
				}
			}

			if (changed) {
				meta.proxy_indexes = next;
				await ProxyHostModel.query().where({ id: host.id }).patch({ meta });
				updated_count += 1;
			}
		}

		return { updated_count };
	};

	const deleteIndex = async (access, data = {}) => {
		await access.can("proxy_hosts:create");
		const targetText = typeof data.text === "string" ? data.text.trim().toLowerCase() : "";
		if (!targetText) {
			throw new errs.ValidationError("text is required");
		}

		const internalProxyHost = await getProxyHostInternal();
		const ProxyHostModel = await getProxyHostModel();
		const hosts = await internalProxyHost.getAll(access);

		let updated_count = 0;
		for (const host of hosts) {
			const meta = host.meta && typeof host.meta === "object" ? { ...host.meta } : {};
			const indexes = getHostIndexes(meta);
			const next = indexes.filter((idx) => idx.text.toLowerCase() !== targetText);
			if (next.length !== indexes.length) {
				meta.proxy_indexes = next;
				await ProxyHostModel.query().where({ id: host.id }).patch({ meta });
				updated_count += 1;
			}
		}

		return { updated_count };
	};

	return {
		bulk,
		cloneHost,
		listIndexes,
		renameIndex,
		deleteIndex,
	};
};

const proxyOpsService = createProxyOpsService({
	getProxyHostInternal: async () => (await import("../internal/proxy-host.js")).default,
	getProxyHostModel: async () => (await import("../models/proxy_host.js")).default,
	getProxyPagesService: async () => (await import("./proxy-pages.js")).default,
});

export { createProxyOpsService, getHostIndexes, sanitizeIndex };
export default proxyOpsService;
