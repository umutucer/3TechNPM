import errs from "../lib/error.js";
import { global as logger } from "../logger.js";
import { parseWebhookUrl } from "./updater.js";

const TABLE_NAME = "custom_alert_config";
const DEFAULT_ROW_ID = "default";
const ALERT_TIMEOUT_MS = 10000;
const ALERT_COOLDOWN_MS = 6 * 60 * 60 * 1000;

const DEFAULT_CONFIG = {
	enabled: false,
	telegram_bot_token: "",
	telegram_chat_id: "",
	discord_webhook_url: "",
	generic_webhook_url: "",
	notify_ssl_expiring_days: 14,
	notify_host_down: true,
	notify_nginx_error: true,
	notify_new_version: true,
	check_interval_minutes: 30,
};

const sanitizeConfig = (raw = {}, existing = DEFAULT_CONFIG) => {
	const next = { ...DEFAULT_CONFIG, ...existing };

	if (typeof raw.enabled === "boolean") {
		next.enabled = raw.enabled;
	}
	if (typeof raw.telegram_bot_token === "string") {
		next.telegram_bot_token = raw.telegram_bot_token.trim().slice(0, 200);
	}
	if (typeof raw.telegram_chat_id === "string") {
		next.telegram_chat_id = raw.telegram_chat_id.trim().slice(0, 100);
	}
	if (typeof raw.discord_webhook_url === "string") {
		const trimmed = raw.discord_webhook_url.trim();
		if (!trimmed) {
			next.discord_webhook_url = "";
		} else {
			const valid = parseWebhookUrl(trimmed);
			if (!valid) {
				throw new errs.ValidationError("Invalid Discord webhook URL");
			}
			next.discord_webhook_url = valid;
		}
	}
	if (typeof raw.generic_webhook_url === "string") {
		const trimmed = raw.generic_webhook_url.trim();
		if (!trimmed) {
			next.generic_webhook_url = "";
		} else {
			const valid = parseWebhookUrl(trimmed);
			if (!valid) {
				throw new errs.ValidationError("Invalid generic webhook URL");
			}
			next.generic_webhook_url = valid;
		}
	}
	if (typeof raw.notify_ssl_expiring_days !== "undefined") {
		const days = Number.parseInt(raw.notify_ssl_expiring_days, 10);
		if (Number.isInteger(days) && days >= 0 && days <= 90) {
			next.notify_ssl_expiring_days = days;
		}
	}
	if (typeof raw.notify_host_down === "boolean") {
		next.notify_host_down = raw.notify_host_down;
	}
	if (typeof raw.notify_nginx_error === "boolean") {
		next.notify_nginx_error = raw.notify_nginx_error;
	}
	if (typeof raw.notify_new_version === "boolean") {
		next.notify_new_version = raw.notify_new_version;
	}
	if (typeof raw.check_interval_minutes !== "undefined") {
		const mins = Number.parseInt(raw.check_interval_minutes, 10);
		if (Number.isInteger(mins) && mins >= 5 && mins <= 1440) {
			next.check_interval_minutes = mins;
		}
	}

	return next;
};

const createAlertsService = ({
	getDb,
	getProxyHostModel,
	getCertificateModel,
	getHealthcheckService,
	getRemoteVersion,
	fetchImpl = globalThis.fetch,
} = {}) => {
	const initPromises = new WeakMap();
	const cooldowns = new Map();
	let timerHandle = null;

	const ensureTable = async () => {
		const knex = await getDb();
		let promise = initPromises.get(knex);
		if (!promise) {
			promise = (async () => {
				const exists = await knex.schema.hasTable(TABLE_NAME);
				if (!exists) {
					await knex.schema.createTable(TABLE_NAME, (table) => {
						table.string("id", 64).notNull().primary();
						table.text("config").notNull();
						table.string("modified_on", 64).notNull();
					});
					logger.info(`[3tech-custom] Created table ${TABLE_NAME}`);
				}
			})().catch((err) => {
				initPromises.delete(knex);
				throw err;
			});
			initPromises.set(knex, promise);
		}
		await promise;
		return knex;
	};

	const loadConfig = async () => {
		const knex = await ensureTable();
		const row = await knex(TABLE_NAME).where({ id: DEFAULT_ROW_ID }).first();
		if (!row) {
			return { ...DEFAULT_CONFIG };
		}
		try {
			const parsed = typeof row.config === "string" ? JSON.parse(row.config) : row.config;
			return { ...DEFAULT_CONFIG, ...parsed };
		} catch {
			return { ...DEFAULT_CONFIG };
		}
	};

	const getConfig = async (access) => {
		await access.can("settings:update");
		return loadConfig();
	};

	const updateConfig = async (access, data = {}) => {
		await access.can("settings:update");
		const knex = await ensureTable();
		const current = await loadConfig();
		const next = sanitizeConfig(data, current);
		const nowIso = new Date().toISOString();

		const existing = await knex(TABLE_NAME).where({ id: DEFAULT_ROW_ID }).first();
		if (existing) {
			await knex(TABLE_NAME)
				.where({ id: DEFAULT_ROW_ID })
				.update({ config: JSON.stringify(next), modified_on: nowIso });
		} else {
			await knex(TABLE_NAME).insert({
				id: DEFAULT_ROW_ID,
				config: JSON.stringify(next),
				modified_on: nowIso,
			});
		}

		await initTimer();
		return next;
	};

	const sendNotification = async (config, { title, message, severity = "warning" }) => {
		const results = [];
		const formattedText = `[3TechNginx - ${severity.toUpperCase()}] ${title}\n${message}`;

		if (config.telegram_bot_token && config.telegram_chat_id) {
			try {
				const url = `https://api.telegram.org/bot${encodeURIComponent(config.telegram_bot_token)}/sendMessage`;
				const res = await fetchImpl(url, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						chat_id: config.telegram_chat_id,
						text: formattedText,
					}),
					signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
				});
				results.push({
					channel: "telegram",
					ok: Boolean(res?.ok),
					...(res?.ok ? {} : { error: `HTTP ${res?.status ?? "error"}` }),
				});
			} catch (err) {
				results.push({ channel: "telegram", ok: false, error: err?.message || "network error" });
			}
		}

		if (config.discord_webhook_url) {
			try {
				const res = await fetchImpl(config.discord_webhook_url, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ content: formattedText }),
					signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
				});
				results.push({
					channel: "discord",
					ok: Boolean(res?.ok),
					...(res?.ok ? {} : { error: `HTTP ${res?.status ?? "error"}` }),
				});
			} catch (err) {
				results.push({ channel: "discord", ok: false, error: err?.message || "network error" });
			}
		}

		if (config.generic_webhook_url) {
			try {
				const res = await fetchImpl(config.generic_webhook_url, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						source: "3tech-npm",
						severity,
						title,
						message,
						timestamp: new Date().toISOString(),
					}),
					signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
				});
				results.push({
					channel: "webhook",
					ok: Boolean(res?.ok),
					...(res?.ok ? {} : { error: `HTTP ${res?.status ?? "error"}` }),
				});
			} catch (err) {
				results.push({ channel: "webhook", ok: false, error: err?.message || "network error" });
			}
		}

		return results;
	};

	const sendTest = async (access) => {
		await access.can("settings:update");
		const config = await loadConfig();
		const results = await sendNotification(config, {
			title: "Test Notification",
			message: "3TechNginx alert channel is working.",
			severity: "info",
		});
		if (results.length === 0) {
			throw new errs.ValidationError("No notification channel is configured");
		}
		return { results };
	};

	const runCheck = async (access, { force = false } = {}) => {
		if (access) {
			await access.can("settings:update");
		}
		const config = await loadConfig();
		const findings = [];
		const sent = [];

		const now = Date.now();
		if (config.notify_ssl_expiring_days > 0) {
			const CertificateModel = await getCertificateModel();
			const certs = await CertificateModel.query().where("is_deleted", 0);
			const thresholdMs = config.notify_ssl_expiring_days * 24 * 60 * 60 * 1000;
			for (const cert of certs) {
				const expiresMs = Date.parse(cert.expires_on);
				if (!Number.isNaN(expiresMs) && expiresMs - now <= thresholdMs) {
					const daysLeft = Math.ceil((expiresMs - now) / (24 * 60 * 60 * 1000));
					findings.push({
						key: `ssl:${cert.id}:${daysLeft <= 0 ? "expired" : "expiring"}`,
						severity: daysLeft <= 0 ? "critical" : "warning",
						title: `SSL Certificate ${daysLeft <= 0 ? "Expired" : "Expiring Soon"}`,
						message: `${cert.nice_name || cert.domain_names?.join(", ")} (${daysLeft} day(s))`,
					});
				}
			}
		}

		const ProxyHostModel = await getProxyHostModel();
		const hosts = await ProxyHostModel.query().where("is_deleted", 0);

		if (config.notify_nginx_error) {
			for (const host of hosts) {
				if (host.enabled && host.meta?.nginx_online === false) {
					findings.push({
						key: `nginx:${host.id}`,
						severity: "critical",
						title: "Nginx Config Error",
						message: `${(host.domain_names || []).join(", ")}: ${host.meta?.nginx_err || "Offline"}`,
					});
				}
			}
		}

		if (config.notify_host_down) {
			const healthcheck = await getHealthcheckService();
			for (const host of hosts) {
				if (!host.enabled) {
					continue;
				}
				const health = await healthcheck.probeHost(host, force);
				if (health.reachable === false) {
					findings.push({
						key: `down:${host.id}`,
						severity: "critical",
						title: "Upstream Target Unreachable",
						message: `${(host.domain_names || []).join(", ")} -> ${host.forward_host}:${host.forward_port} (${health.error || "unreachable"})`,
					});
				}
			}
		}

		if (config.notify_new_version) {
			try {
				const remoteVersion = await getRemoteVersion();
				const ver = await remoteVersion.get();
				if (ver?.update_available && ver?.latest) {
					findings.push({
						key: `version:${ver.latest}`,
						severity: "info",
						title: "New NPM Version Available",
						message: `${ver.current} -> ${ver.latest}`,
					});
				}
			} catch {
				// Ignore transient GitHub API errors
			}
		}

		if (config.enabled || force) {
			for (const finding of findings) {
				const lastSent = cooldowns.get(finding.key) || 0;
				if (!force && now - lastSent < ALERT_COOLDOWN_MS) {
					continue;
				}
				const results = await sendNotification(config, finding);
				if (results.some((r) => r.ok)) {
					cooldowns.set(finding.key, now);
					sent.push({ key: finding.key, results });
				}
			}
		}

		return { findings, sent };
	};

	const initTimer = async () => {
		if (timerHandle) {
			clearInterval(timerHandle);
			timerHandle = null;
		}
		try {
			const config = await loadConfig();
			if (!config.enabled) {
				return;
			}
			const intervalMs = Math.max(5, config.check_interval_minutes || 30) * 60 * 1000;
			timerHandle = setInterval(() => {
				runCheck(null, { force: false }).catch((err) => {
					logger.warn(`[3tech-custom] Alert check failed: ${err?.message}`);
				});
			}, intervalMs);
			if (typeof timerHandle.unref === "function") {
				timerHandle.unref();
			}
		} catch (err) {
			logger.warn(`[3tech-custom] Alert timer initialization skipped: ${err?.message}`);
		}
	};

	return {
		ensureTable,
		getConfig,
		updateConfig,
		sendNotification,
		sendTest,
		runCheck,
		initTimer,
	};
};

const alertsService = createAlertsService({
	getDb: async () => (await import("../db.js")).default(),
	getProxyHostModel: async () => (await import("../models/proxy_host.js")).default,
	getCertificateModel: async () => (await import("../models/certificate.js")).default,
	getHealthcheckService: async () => (await import("./healthcheck.js")).default,
	getRemoteVersion: async () => (await import("../internal/remote-version.js")).default,
});

export { DEFAULT_CONFIG, TABLE_NAME, createAlertsService, sanitizeConfig };
export default alertsService;
