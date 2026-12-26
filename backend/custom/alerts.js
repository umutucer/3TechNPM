import crypto from "node:crypto";
import errs from "../lib/error.js";
import { global as logger } from "../logger.js";
import { parseWebhookUrl } from "./updater.js";

const TABLE_NAME = "custom_alert_config";
const HISTORY_TABLE_NAME = "custom_alert_history";
const DEFAULT_ROW_ID = "default";
const ALERT_TIMEOUT_MS = 10000;
const ALERT_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const COMMAND_POLL_INTERVAL_MS = 15000;
const MAX_HISTORY_ROWS = 200;
const TELEGRAM_TOKEN_RE = /^\d+:[A-Za-z0-9_-]+$/;

const validateTelegramToken = (rawToken) => {
	const token = typeof rawToken === "string" ? rawToken.trim() : "";
	if (!token || !TELEGRAM_TOKEN_RE.test(token)) {
		throw new errs.ValidationError("Invalid Telegram bot token format");
	}
	return token;
};

const readJsonSafe = async (res) => {
	if (typeof res?.json !== "function") {
		return null;
	}
	try {
		return await res.json();
	} catch {
		return null;
	}
};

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
	telegram_commands_enabled: false,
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
	if (typeof raw.telegram_commands_enabled === "boolean") {
		next.telegram_commands_enabled = raw.telegram_commands_enabled;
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
	const activeFindings = new Map();
	let timerHandle = null;
	let cmdTimerHandle = null;
	let lastUpdateId = 0;
	let pollingCommands = false;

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
				const historyExists = await knex.schema.hasTable(HISTORY_TABLE_NAME);
				if (!historyExists) {
					await knex.schema.createTable(HISTORY_TABLE_NAME, (table) => {
						table.string("id", 64).notNull().primary();
						table.string("alert_key", 128).notNull();
						table.string("severity", 24).notNull();
						table.string("title", 200).notNull();
						table.text("message").notNull();
						table.text("channels").notNull();
						table.boolean("ok").notNull();
						table.string("created_on", 64).notNull();
					});
					logger.info(`[3tech-custom] Created table ${HISTORY_TABLE_NAME}`);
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

	const recordHistory = async ({ alert_key, severity, title, message, results }) => {
		try {
			const knex = await ensureTable();
			const ok = Array.isArray(results) && results.some((r) => r.ok);
			await knex(HISTORY_TABLE_NAME).insert({
				id: crypto.randomUUID(),
				alert_key: String(alert_key || "alert").slice(0, 128),
				severity: String(severity || "info").slice(0, 24),
				title: String(title || "").slice(0, 200),
				message: String(message || ""),
				channels: JSON.stringify(Array.isArray(results) ? results : []),
				ok,
				created_on: new Date().toISOString(),
			});
			const extraRows = await knex(HISTORY_TABLE_NAME)
				.select("id")
				.orderBy("created_on", "desc")
				.offset(MAX_HISTORY_ROWS);
			if (extraRows.length > 0) {
				await knex(HISTORY_TABLE_NAME)
					.whereIn(
						"id",
						extraRows.map((r) => r.id),
					)
					.del();
			}
		} catch (err) {
			logger.warn(`[3tech-custom] Failed to record alert history: ${err?.message}`);
		}
	};

	const getHistory = async (access, { limit = 50 } = {}) => {
		await access.can("settings:update");
		const knex = await ensureTable();
		const safeLimit = Math.min(200, Math.max(1, Number.parseInt(limit, 10) || 50));
		const rows = await knex(HISTORY_TABLE_NAME).orderBy("created_on", "desc").limit(safeLimit);
		return rows.map((row) => {
			let channels = [];
			try {
				channels = typeof row.channels === "string" ? JSON.parse(row.channels) : row.channels;
			} catch {
				channels = [];
			}
			return {
				id: row.id,
				alert_key: row.alert_key,
				severity: row.severity,
				title: row.title,
				message: row.message,
				channels: Array.isArray(channels) ? channels : [],
				ok: Boolean(row.ok),
				created_on: row.created_on,
			};
		});
	};

	const clearHistory = async (access) => {
		await access.can("settings:update");
		const knex = await ensureTable();
		await knex(HISTORY_TABLE_NAME).del();
		return { cleared: true };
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
			if (!TELEGRAM_TOKEN_RE.test(config.telegram_bot_token)) {
				results.push({ channel: "telegram", ok: false, error: "Invalid Telegram bot token format" });
			} else {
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
					const body = await readJsonSafe(res);
					const ok = Boolean(res?.ok && (body === null || body.ok !== false));
					results.push({
						channel: "telegram",
						ok,
						...(ok ? {} : { error: body?.description || `HTTP ${res?.status ?? "error"}` }),
					});
				} catch (err) {
					results.push({ channel: "telegram", ok: false, error: err?.message || "network error" });
				}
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

	const discoverTelegramChats = async (access, data = {}) => {
		await access.can("settings:update");
		const saved = await loadConfig();
		const candidate =
			typeof data?.telegram_bot_token === "string" && data.telegram_bot_token.trim()
				? data.telegram_bot_token.trim()
				: saved.telegram_bot_token;
		const token = validateTelegramToken(candidate);
		const baseUrl = `https://api.telegram.org/bot${encodeURIComponent(token)}`;

		const meRes = await fetchImpl(`${baseUrl}/getMe`, {
			method: "GET",
			signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
		});
		const meBody = await readJsonSafe(meRes);
		if (!meRes?.ok || !meBody?.ok || !meBody?.result) {
			throw new errs.ValidationError(meBody?.description || `Telegram API error (HTTP ${meRes?.status ?? "error"})`);
		}

		const updatesRes = await fetchImpl(`${baseUrl}/getUpdates?limit=50`, {
			method: "GET",
			signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
		});
		const updatesBody = await readJsonSafe(updatesRes);
		if (!updatesRes?.ok || (updatesBody !== null && updatesBody.ok === false)) {
			throw new errs.ValidationError(
				updatesBody?.description || `Telegram API error (HTTP ${updatesRes?.status ?? "error"})`,
			);
		}

		const seen = new Set();
		const chats = [];
		const updates = Array.isArray(updatesBody?.result) ? updatesBody.result : [];
		for (const u of updates) {
			const chat =
				u?.message?.chat ||
				u?.edited_message?.chat ||
				u?.channel_post?.chat ||
				u?.edited_channel_post?.chat ||
				u?.my_chat_member?.chat ||
				u?.callback_query?.message?.chat;
			if (!chat || typeof chat.id === "undefined" || chat.id === null) {
				continue;
			}
			const id = String(chat.id);
			if (seen.has(id)) {
				continue;
			}
			seen.add(id);
			const fullName = [chat.first_name, chat.last_name].filter(Boolean).join(" ").trim();
			chats.push({
				id,
				type: chat.type || "private",
				title: chat.title || fullName || chat.username || id,
				username: chat.username || "",
			});
		}

		return {
			bot: {
				id: meBody.result.id,
				username: meBody.result.username || "",
				first_name: meBody.result.first_name || "",
			},
			chats,
		};
	};

	const sendTest = async (access, overrides = {}) => {
		await access.can("settings:update");
		const saved = await loadConfig();
		const config =
			overrides && typeof overrides === "object" && Object.keys(overrides).length > 0
				? sanitizeConfig(overrides, saved)
				: saved;
		const results = await sendNotification(config, {
			title: "Test Notification",
			message: "3TechNginx alert channel is working.",
			severity: "info",
		});
		if (results.length === 0) {
			throw new errs.ValidationError("No notification channel is configured");
		}
		await recordHistory({
			alert_key: "test",
			severity: "info",
			title: "Test Notification",
			message: "3TechNginx alert channel is working.",
			results,
		});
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

		const recovered = [];
		const currentKeys = new Set(findings.map((f) => f.key));

		if (config.enabled || force) {
			for (const finding of findings) {
				activeFindings.set(finding.key, {
					title: finding.title,
					message: finding.message,
					severity: finding.severity,
				});
				const lastSent = cooldowns.get(finding.key) || 0;
				if (!force && now - lastSent < ALERT_COOLDOWN_MS) {
					continue;
				}
				const results = await sendNotification(config, finding);
				if (results.length > 0) {
					await recordHistory({
						alert_key: finding.key,
						severity: finding.severity,
						title: finding.title,
						message: finding.message,
						results,
					});
				}
				if (results.some((r) => r.ok)) {
					cooldowns.set(finding.key, now);
					sent.push({ key: finding.key, results });
				}
			}

			for (const [key, prev] of Array.from(activeFindings.entries())) {
				if (currentKeys.has(key)) {
					continue;
				}
				if (!key.startsWith("down:") && !key.startsWith("nginx:")) {
					activeFindings.delete(key);
					continue;
				}
				const recoveryPayload = {
					title: `Recovered: ${prev.title}`,
					message: `Issue resolved: ${prev.message}`,
					severity: "recovery",
				};
				const results = await sendNotification(config, recoveryPayload);
				if (results.length > 0) {
					await recordHistory({
						alert_key: `recovered:${key}`,
						severity: "recovery",
						title: recoveryPayload.title,
						message: recoveryPayload.message,
						results,
					});
				}
				activeFindings.delete(key);
				cooldowns.delete(key);
				recovered.push({ key, results });
			}
		}

		return { findings, sent, recovered };
	};

	const handleTelegramCommand = async (rawText) => {
		const text = String(rawText || "").trim();
		if (!text.startsWith("/")) {
			return null;
		}
		const command = text.split(/\s+/)[0].split("@")[0].toLowerCase();

		if (command === "/help" || command === "/start") {
			return [
				"3TechNginx Bot Commands:",
				"/status - Overall hosts & SSL summary",
				"/down - Unreachable upstream targets",
				"/ssl - Certificates expiring within 30 days",
				"/help - Show this help message",
			].join("\n");
		}

		if (command === "/status") {
			const ProxyHostModel = await getProxyHostModel();
			const CertificateModel = await getCertificateModel();
			const healthcheck = await getHealthcheckService();
			const hosts = await ProxyHostModel.query().where("is_deleted", 0);
			const enabledHosts = hosts.filter((h) => h.enabled);
			const disabledCount = hosts.length - enabledHosts.length;
			let downCount = 0;
			for (const h of enabledHosts) {
				const probe = await healthcheck.probeHost(h, false);
				if (probe.reachable === false) {
					downCount += 1;
				}
			}
			const certs = await CertificateModel.query().where("is_deleted", 0);
			const now = Date.now();
			const expiringCount = certs.filter((c) => {
				const ms = Date.parse(c.expires_on);
				return !Number.isNaN(ms) && ms - now <= 30 * 24 * 60 * 60 * 1000;
			}).length;
			return [
				"3TechNginx Status",
				`Proxy Hosts: ${hosts.length} total (${enabledHosts.length} enabled, ${disabledCount} disabled)`,
				`Targets Down: ${downCount}`,
				`SSL Expiring (<=30d): ${expiringCount}`,
			].join("\n");
		}

		if (command === "/down") {
			const ProxyHostModel = await getProxyHostModel();
			const healthcheck = await getHealthcheckService();
			const hosts = await ProxyHostModel.query().where("is_deleted", 0);
			const down = [];
			for (const h of hosts) {
				if (!h.enabled) {
					continue;
				}
				const probe = await healthcheck.probeHost(h, false);
				if (probe.reachable === false) {
					down.push(`- ${(h.domain_names || []).join(", ")} -> ${h.forward_host}:${h.forward_port}`);
				}
			}
			return down.length === 0 ? "All enabled targets are up." : `Unreachable Targets:\n${down.join("\n")}`;
		}

		if (command === "/ssl") {
			const CertificateModel = await getCertificateModel();
			const certs = await CertificateModel.query().where("is_deleted", 0);
			const now = Date.now();
			const expiring = [];
			for (const cert of certs) {
				const ms = Date.parse(cert.expires_on);
				if (Number.isNaN(ms)) {
					continue;
				}
				const daysLeft = Math.ceil((ms - now) / (24 * 60 * 60 * 1000));
				if (daysLeft <= 30) {
					expiring.push(`- ${cert.nice_name || cert.domain_names?.join(", ")}: ${daysLeft} day(s)`);
				}
			}
			return expiring.length === 0
				? "All SSL certificates are healthy (>30 days)."
				: `Expiring SSL Certificates:\n${expiring.join("\n")}`;
		}

		return null;
	};

	const pollTelegramCommands = async () => {
		if (pollingCommands) {
			return { processed: 0, replied: 0 };
		}
		pollingCommands = true;
		let processed = 0;
		let replied = 0;
		try {
			const config = await loadConfig();
			if (
				!config.enabled ||
				!config.telegram_commands_enabled ||
				!config.telegram_chat_id ||
				!TELEGRAM_TOKEN_RE.test(config.telegram_bot_token)
			) {
				return { processed: 0, replied: 0 };
			}
			const baseUrl = `https://api.telegram.org/bot${encodeURIComponent(config.telegram_bot_token)}`;
			const offsetParam = lastUpdateId > 0 ? `&offset=${lastUpdateId + 1}` : "";
			const res = await fetchImpl(`${baseUrl}/getUpdates?limit=20${offsetParam}`, {
				method: "GET",
				signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
			});
			const body = await readJsonSafe(res);
			if (!res?.ok || !body?.ok || !Array.isArray(body?.result)) {
				return { processed: 0, replied: 0 };
			}
			for (const update of body.result) {
				if (typeof update?.update_id === "number" && update.update_id > lastUpdateId) {
					lastUpdateId = update.update_id;
				}
				const msg = update?.message || update?.channel_post;
				if (!msg?.text || !msg.chat) {
					continue;
				}
				processed += 1;
				// Strictly accept commands only from the configured chat ID
				if (String(msg.chat.id) !== String(config.telegram_chat_id)) {
					continue;
				}
				const replyText = await handleTelegramCommand(msg.text);
				if (!replyText) {
					continue;
				}
				await fetchImpl(`${baseUrl}/sendMessage`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						chat_id: config.telegram_chat_id,
						text: replyText,
					}),
					signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
				});
				replied += 1;
			}
			return { processed, replied };
		} finally {
			pollingCommands = false;
		}
	};

	const initTimer = async () => {
		if (timerHandle) {
			clearInterval(timerHandle);
			timerHandle = null;
		}
		if (cmdTimerHandle) {
			clearInterval(cmdTimerHandle);
			cmdTimerHandle = null;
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
			if (config.telegram_commands_enabled && config.telegram_chat_id && TELEGRAM_TOKEN_RE.test(config.telegram_bot_token)) {
				cmdTimerHandle = setInterval(() => {
					pollTelegramCommands().catch((err) => {
						logger.warn(`[3tech-custom] Telegram command poll failed: ${err?.message}`);
					});
				}, COMMAND_POLL_INTERVAL_MS);
				if (typeof cmdTimerHandle.unref === "function") {
					cmdTimerHandle.unref();
				}
			}
		} catch (err) {
			logger.warn(`[3tech-custom] Alert timer initialization skipped: ${err?.message}`);
		}
	};

	return {
		ensureTable,
		getConfig,
		updateConfig,
		getHistory,
		clearHistory,
		sendNotification,
		discoverTelegramChats,
		handleTelegramCommand,
		pollTelegramCommands,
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

export { DEFAULT_CONFIG, TABLE_NAME, createAlertsService, sanitizeConfig, validateTelegramToken };
export default alertsService;
