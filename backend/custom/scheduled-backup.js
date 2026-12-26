import fs from "node:fs";
import path from "node:path";
import errs from "../lib/error.js";
import { global as logger } from "../logger.js";
import { validateTelegramToken } from "./alerts.js";

const TABLE_NAME = "custom_backup_schedule";
const DEFAULT_ROW_ID = "default";
const DEFAULT_BACKUP_DIR = "/data/custom-backups";
const BACKUP_FILE_RE = /^3tech-backup-\d{8}-\d{6}\.json$/;
const TELEGRAM_UPLOAD_TIMEOUT_MS = 20000;

const DEFAULT_SCHEDULE = {
	enabled: false,
	interval_hours: 24,
	keep_last: 7,
	send_to_telegram: false,
	last_run_at: "",
	last_status: "",
	last_file: "",
};

const INTERNAL_ADMIN_ACCESS = {
	isAdmin: true,
	can: async () => ({}),
	token: {
		hasScope: () => true,
		getUserId: () => 1,
	},
};

const formatBackupFileName = (date = new Date()) => {
	const pad = (n) => String(n).padStart(2, "0");
	const stamp =
		`${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
		`-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
	return `3tech-backup-${stamp}.json`;
};

const sanitizeSchedule = (raw = {}, existing = DEFAULT_SCHEDULE) => {
	const next = { ...DEFAULT_SCHEDULE, ...existing };
	if (typeof raw.enabled === "boolean") {
		next.enabled = raw.enabled;
	}
	if (typeof raw.interval_hours !== "undefined") {
		const hours = Number.parseInt(raw.interval_hours, 10);
		if (Number.isInteger(hours) && hours >= 1 && hours <= 168) {
			next.interval_hours = hours;
		}
	}
	if (typeof raw.keep_last !== "undefined") {
		const keep = Number.parseInt(raw.keep_last, 10);
		if (Number.isInteger(keep) && keep >= 1 && keep <= 100) {
			next.keep_last = keep;
		}
	}
	if (typeof raw.send_to_telegram === "boolean") {
		next.send_to_telegram = raw.send_to_telegram;
	}
	return next;
};

const validateBackupFileName = (name) => {
	const safe = typeof name === "string" ? path.basename(name) : "";
	if (!safe || safe !== name || !BACKUP_FILE_RE.test(safe)) {
		throw new errs.ValidationError("Invalid backup file name");
	}
	return safe;
};

const createScheduledBackupService = ({
	getDb,
	getBackupService,
	getAlertsService,
	backupDir = DEFAULT_BACKUP_DIR,
	fetchImpl = globalThis.fetch,
} = {}) => {
	const initPromises = new WeakMap();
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

	const loadSchedule = async () => {
		const knex = await ensureTable();
		const row = await knex(TABLE_NAME).where({ id: DEFAULT_ROW_ID }).first();
		if (!row) {
			return { ...DEFAULT_SCHEDULE };
		}
		try {
			const parsed = typeof row.config === "string" ? JSON.parse(row.config) : row.config;
			return { ...DEFAULT_SCHEDULE, ...parsed };
		} catch {
			return { ...DEFAULT_SCHEDULE };
		}
	};

	const saveSchedule = async (next) => {
		const knex = await ensureTable();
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
	};

	const listMatchingFiles = () => {
		if (!fs.existsSync(backupDir)) {
			return [];
		}
		return fs
			.readdirSync(backupDir)
			.filter((name) => BACKUP_FILE_RE.test(name))
			.map((name) => {
				const fullPath = path.join(backupDir, name);
				const stat = fs.statSync(fullPath);
				return {
					name,
					size: stat.size,
					created_on: stat.mtime.toISOString(),
					mtimeMs: stat.mtimeMs,
				};
			})
			.sort((a, b) => b.name.localeCompare(a.name));
	};

	const pruneOldBackups = (keepLast) => {
		const files = listMatchingFiles();
		for (const item of files.slice(Math.max(1, keepLast))) {
			try {
				fs.unlinkSync(path.join(backupDir, item.name));
			} catch {
				// Ignore cleanup errors
			}
		}
	};

	const sendDocumentToTelegram = async (alertConfig, fileName, jsonString, payload) => {
		const token = validateTelegramToken(alertConfig.telegram_bot_token);
		const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendDocument`;
		const formData = new FormData();
		formData.append("chat_id", String(alertConfig.telegram_chat_id));
		formData.append(
			"caption",
			`3TechNginx Scheduled Backup\nFile: ${fileName}\nPages: ${payload.pages?.length ?? 0} | Proxy Hosts: ${payload.proxy_hosts?.length ?? 0}`,
		);
		formData.append("document", new Blob([jsonString], { type: "application/json" }), fileName);

		const res = await fetchImpl(url, {
			method: "POST",
			body: formData,
			signal: AbortSignal.timeout(TELEGRAM_UPLOAD_TIMEOUT_MS),
		});
		const body = typeof res?.json === "function" ? await res.json().catch(() => null) : null;
		if (!res?.ok || (body !== null && body.ok === false)) {
			throw new Error(body?.description || `HTTP ${res?.status ?? "error"}`);
		}
	};

	const getSchedule = async (access) => {
		await access.can("settings:update");
		return loadSchedule();
	};

	const updateSchedule = async (access, data = {}) => {
		await access.can("settings:update");
		const current = await loadSchedule();
		const next = sanitizeSchedule(data, current);
		await saveSchedule(next);
		await initTimer();
		return next;
	};

	const runBackupNow = async (access) => {
		const effectiveAccess = access || INTERNAL_ADMIN_ACCESS;
		if (access) {
			await access.can("settings:update");
		}
		const schedule = await loadSchedule();
		const backupService = await getBackupService();
		const payload = await backupService.exportJson(effectiveAccess);
		const jsonString = JSON.stringify(payload, null, 2);

		fs.mkdirSync(backupDir, { recursive: true });
		const fileName = formatBackupFileName(new Date());
		const filePath = path.join(backupDir, fileName);
		fs.writeFileSync(filePath, jsonString, "utf8");
		pruneOldBackups(schedule.keep_last);

		let telegram_sent = false;
		let telegram_error = "";
		if (schedule.send_to_telegram && getAlertsService) {
			try {
				const alertsService = await getAlertsService();
				const alertConfig = await alertsService.getConfig(INTERNAL_ADMIN_ACCESS);
				if (alertConfig?.telegram_bot_token && alertConfig?.telegram_chat_id) {
					await sendDocumentToTelegram(alertConfig, fileName, jsonString, payload);
					telegram_sent = true;
				} else {
					telegram_error = "Telegram bot token or chat ID not configured";
				}
			} catch (err) {
				telegram_error = err?.message || "Telegram upload failed";
			}
		}

		const nextSchedule = {
			...schedule,
			last_run_at: new Date().toISOString(),
			last_status: telegram_error ? `saved (telegram: ${telegram_error})` : "ok",
			last_file: fileName,
		};
		await saveSchedule(nextSchedule);

		return {
			file: fileName,
			size: Buffer.byteLength(jsonString, "utf8"),
			telegram_sent,
			telegram_error,
			schedule: nextSchedule,
		};
	};

	const listFiles = async (access) => {
		await access.can("settings:update");
		return listMatchingFiles().map(({ name, size, created_on }) => ({ name, size, created_on }));
	};

	const getFilePath = async (access, rawName) => {
		await access.can("settings:update");
		const safeName = validateBackupFileName(rawName);
		const fullPath = path.join(backupDir, safeName);
		if (!fs.existsSync(fullPath)) {
			return null;
		}
		return { name: safeName, filePath: fullPath };
	};

	const deleteFile = async (access, rawName) => {
		await access.can("settings:update");
		const safeName = validateBackupFileName(rawName);
		const fullPath = path.join(backupDir, safeName);
		if (fs.existsSync(fullPath)) {
			fs.unlinkSync(fullPath);
		}
		return { deleted: true, name: safeName };
	};

	const initTimer = async () => {
		if (timerHandle) {
			clearInterval(timerHandle);
			timerHandle = null;
		}
		try {
			const schedule = await loadSchedule();
			if (!schedule.enabled) {
				return;
			}
			const intervalMs = Math.max(1, schedule.interval_hours || 24) * 60 * 60 * 1000;
			timerHandle = setInterval(() => {
				runBackupNow(null).catch((err) => {
					logger.warn(`[3tech-custom] Scheduled backup failed: ${err?.message}`);
				});
			}, intervalMs);
			if (typeof timerHandle.unref === "function") {
				timerHandle.unref();
			}
		} catch (err) {
			logger.warn(`[3tech-custom] Backup timer initialization skipped: ${err?.message}`);
		}
	};

	return {
		ensureTable,
		getSchedule,
		updateSchedule,
		runBackupNow,
		listFiles,
		getFilePath,
		deleteFile,
		initTimer,
	};
};

const scheduledBackupService = createScheduledBackupService({
	getDb: async () => (await import("../db.js")).default(),
	getBackupService: async () => (await import("./backup.js")).default,
	getAlertsService: async () => (await import("./alerts.js")).default,
});

export {
	BACKUP_FILE_RE,
	DEFAULT_BACKUP_DIR,
	DEFAULT_SCHEDULE,
	TABLE_NAME,
	createScheduledBackupService,
	formatBackupFileName,
	sanitizeSchedule,
	validateBackupFileName,
};
export default scheduledBackupService;
