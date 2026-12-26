import fs from "node:fs";
import { ZipArchive } from "archiver";
import errs from "../lib/error.js";
import { sanitizeColor, slugify } from "./proxy-pages.js";
import { getHostIndexes } from "./proxy-ops.js";

const BACKUP_FORMAT = "3tech-npm-backup-v1";

const createBackupService = ({ getProxyHostInternal, getProxyPagesService } = {}) => {
	const exportJson = async (access) => {
		await access.can("settings:update");
		const proxyPages = await getProxyPagesService();
		const internalProxyHost = await getProxyHostInternal();

		const pages = await proxyPages.list(access);
		const hosts = await internalProxyHost.getAll(access);

		return {
			format: BACKUP_FORMAT,
			exported_at: new Date().toISOString(),
			pages: pages.map((p) => ({
				id: p.id,
				name: p.name,
				slug: p.slug,
				color: p.color,
				sort_order: p.sort_order,
				allowed_user_ids: Array.isArray(p.allowed_user_ids) ? p.allowed_user_ids : [],
			})),
			proxy_hosts: hosts.map((h) => ({
				domain_names: h.domain_names,
				forward_scheme: h.forward_scheme || "http",
				forward_host: h.forward_host,
				forward_port: h.forward_port,
				caching_enabled: Boolean(h.caching_enabled),
				block_exploits: Boolean(h.block_exploits),
				allow_websocket_upgrade: Boolean(h.allow_websocket_upgrade),
				http2_support: Boolean(h.http2_support),
				ssl_forced: Boolean(h.ssl_forced),
				hsts_enabled: Boolean(h.hsts_enabled),
				hsts_subdomains: Boolean(h.hsts_subdomains),
				trust_forwarded_proto: Boolean(h.trust_forwarded_proto),
				enabled: Boolean(h.enabled),
				advanced_config: h.advanced_config || "",
				locations: Array.isArray(h.locations) ? h.locations : [],
				meta: {
					proxy_page_id: h.meta?.proxy_page_id || "default",
					proxy_indexes: getHostIndexes(h.meta),
					notes: typeof h.meta?.notes === "string" ? h.meta.notes : "",
				},
			})),
		};
	};

	const importJson = async (access, payload = {}) => {
		await access.can("settings:update");
		if (!payload || typeof payload !== "object" || payload.format !== BACKUP_FORMAT) {
			throw new errs.ValidationError(`Invalid backup format. Expected "${BACKUP_FORMAT}".`);
		}
		if (!Array.isArray(payload.pages) || !Array.isArray(payload.proxy_hosts)) {
			throw new errs.ValidationError("Backup must include pages and proxy_hosts arrays.");
		}

		const proxyPages = await getProxyPagesService();
		const internalProxyHost = await getProxyHostInternal();

		const existingPages = await proxyPages.list(access);
		const pagesBySlug = new Map(existingPages.map((p) => [p.slug.toLowerCase(), p]));
		const pageIdMap = new Map();

		let pages_created = 0;
		let pages_existing = 0;

		for (const rawPage of payload.pages) {
			if (!rawPage || typeof rawPage.name !== "string" || !rawPage.name.trim()) {
				continue;
			}
			const nextSlug = slugify(rawPage.slug || rawPage.name);
			const existing = pagesBySlug.get(nextSlug);
			if (existing) {
				if (rawPage.id) {
					pageIdMap.set(rawPage.id, existing.id);
				}
				pages_existing += 1;
			} else {
				const created = await proxyPages.create(access, {
					name: rawPage.name.trim(),
					slug: nextSlug,
					color: sanitizeColor(rawPage.color),
					allowed_user_ids: Array.isArray(rawPage.allowed_user_ids) ? rawPage.allowed_user_ids : [],
				});
				pagesBySlug.set(created.slug.toLowerCase(), created);
				if (rawPage.id) {
					pageIdMap.set(rawPage.id, created.id);
				}
				pages_created += 1;
			}
		}

		const allPagesAfter = await proxyPages.list(access);
		const fallbackPageId = allPagesAfter[0]?.id || "default";

		const existingHosts = await internalProxyHost.getAll(access);
		const existingDomains = new Set();
		for (const host of existingHosts) {
			for (const d of host.domain_names || []) {
				existingDomains.add(String(d).toLowerCase());
			}
		}

		let hosts_created = 0;
		const hosts_skipped = [];
		const errors = [];

		for (const rawHost of payload.proxy_hosts) {
			const domains = Array.isArray(rawHost?.domain_names)
				? rawHost.domain_names.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
				: [];
			if (domains.length === 0) {
				hosts_skipped.push({ domains: [], reason: "Missing domain_names" });
				continue;
			}
			const conflicting = domains.find((d) => existingDomains.has(d));
			if (conflicting) {
				hosts_skipped.push({ domains, reason: `Domain already exists: ${conflicting}` });
				continue;
			}

			const rawPageId = rawHost.meta?.proxy_page_id;
			const mappedPageId =
				(rawPageId && pageIdMap.get(rawPageId)) ||
				(rawPageId && allPagesAfter.some((p) => p.id === rawPageId) ? rawPageId : fallbackPageId);

			const hostPayload = {
				domain_names: domains,
				forward_scheme: rawHost.forward_scheme === "https" ? "https" : "http",
				forward_host: String(rawHost.forward_host || "").trim(),
				forward_port: Number.parseInt(rawHost.forward_port, 10) || 80,
				access_list_id: 0,
				certificate_id: 0,
				ssl_forced: false,
				hsts_enabled: false,
				hsts_subdomains: false,
				http2_support: false,
				caching_enabled: Boolean(rawHost.caching_enabled),
				block_exploits: Boolean(rawHost.block_exploits),
				allow_websocket_upgrade: Boolean(rawHost.allow_websocket_upgrade),
				trust_forwarded_proto: Boolean(rawHost.trust_forwarded_proto),
				enabled: rawHost.enabled !== false,
				advanced_config: typeof rawHost.advanced_config === "string" ? rawHost.advanced_config : "",
				locations: Array.isArray(rawHost.locations)
					? rawHost.locations.map((loc) => ({
							...loc,
							access_list_id: 0,
						}))
					: [],
				meta: {
					proxy_page_id: mappedPageId,
					proxy_indexes: getHostIndexes(rawHost.meta),
					...(typeof rawHost.meta?.notes === "string" && rawHost.meta.notes.trim()
						? { notes: rawHost.meta.notes.trim() }
						: {}),
				},
			};

			try {
				await internalProxyHost.create(access, hostPayload);
				for (const d of domains) {
					existingDomains.add(d);
				}
				hosts_created += 1;
			} catch (err) {
				errors.push({ domains, message: err?.message || "Import failed" });
			}
		}

		return {
			pages_created,
			pages_existing,
			hosts_created,
			hosts_skipped,
			errors,
		};
	};

	const streamSnapshotZip = async (access, res) => {
		await access.can("settings:update");
		const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
		const filename = `3tech-npm-snapshot-${dateStamp}.zip`;

		res.setHeader("Content-Type", "application/zip");
		res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

		const archive = new ZipArchive({ zlib: { level: 6 } });
		archive.on("error", (err) => {
			if (!res.headersSent) {
				res.status(500).send({ error: { code: 500, message: err.message } });
			} else {
				res.end();
			}
		});
		archive.pipe(res);

		if (fs.existsSync("/data/database.sqlite")) {
			archive.file("/data/database.sqlite", { name: "data/database.sqlite" });
		}
		if (fs.existsSync("/data/keys.json")) {
			archive.file("/data/keys.json", { name: "data/keys.json" });
		}
		if (fs.existsSync("/data/nginx")) {
			archive.directory("/data/nginx", "data/nginx");
		}
		if (fs.existsSync("/etc/letsencrypt")) {
			archive.directory("/etc/letsencrypt", "letsencrypt");
		}

		await archive.finalize();
	};

	return {
		exportJson,
		importJson,
		streamSnapshotZip,
	};
};

const backupService = createBackupService({
	getProxyHostInternal: async () => (await import("../internal/proxy-host.js")).default,
	getProxyPagesService: async () => (await import("./proxy-pages.js")).default,
});

export { BACKUP_FORMAT, createBackupService };
export default backupService;
