import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import knex from "knex";
import { createAlertsService } from "../custom/alerts.js";
import { createHostOpsService, MAINT_END, MAINT_START, stripMaintenanceBlock } from "../custom/host-ops.js";
import { createScheduledBackupService } from "../custom/scheduled-backup.js";

const makeAccess = (allowed = [], isAdmin = false) => ({
	isAdmin,
	can: async (perm) => {
		if (!allowed.includes(perm)) {
			const err = new Error(`Permission Denied: ${perm}`);
			err.status = 403;
			throw err;
		}
		return {};
	},
	token: { hasScope: () => isAdmin, getUserId: () => 1 },
});

describe("alerts recovery, history, and telegram commands", () => {
	let db;

	beforeEach(() => {
		db = knex({
			client: "better-sqlite3",
			connection: { filename: ":memory:" },
			useNullAsDefault: true,
		});
	});

	afterEach(async () => {
		await db.destroy();
	});

	it("sends recovery alerts when a down target recovers and persists history", async () => {
		let reachable = false;
		const sentMessages = [];
		const svc = createAlertsService({
			getDb: () => db,
			getProxyHostModel: () => ({
				query: () => ({
					where: async () => [
						{ id: 1, enabled: true, domain_names: ["pos.3teknoloji.tr"], forward_host: "pos", forward_port: 80, meta: {} },
					],
				}),
			}),
			getCertificateModel: () => ({ query: () => ({ where: async () => [] }) }),
			getHealthcheckService: () => ({
				probeHost: async () => ({ reachable, error: reachable ? null : "ECONNREFUSED" }),
			}),
			getRemoteVersion: () => ({ get: async () => ({ update_available: false }) }),
			fetchImpl: async (url, init) => {
				if (url.endsWith("/sendMessage")) {
					sentMessages.push(JSON.parse(init.body));
				}
				return { ok: true, status: 200, json: async () => ({ ok: true }) };
			},
		});

		const admin = makeAccess(["settings:update"], true);
		await svc.updateConfig(admin, {
			enabled: true,
			telegram_bot_token: "123:abcDEF_9",
			telegram_chat_id: "-100555",
			notify_host_down: true,
			notify_nginx_error: false,
			notify_new_version: false,
			notify_ssl_expiring_days: 0,
		});

		// Run 1: target is down -> critical alert
		const run1 = await svc.runCheck(admin, { force: true });
		assert.equal(run1.sent.length, 1);
		assert.equal(run1.recovered.length, 0);

		// Run 2: target recovers -> recovery alert
		reachable = true;
		const run2 = await svc.runCheck(admin, { force: true });
		assert.equal(run2.sent.length, 0);
		assert.equal(run2.recovered.length, 1);
		assert.match(sentMessages[1].text, /RECOVERY/i);

		const history = await svc.getHistory(admin);
		assert.equal(history.length, 2);
		assert.equal(history[0].severity, "recovery");
		assert.equal(history[1].severity, "critical");

		await svc.clearHistory(admin);
		assert.equal((await svc.getHistory(admin)).length, 0);
	});

	it("responds to authorized Telegram commands and ignores unauthorized chat IDs", async () => {
		const replies = [];
		const svc = createAlertsService({
			getDb: () => db,
			getProxyHostModel: () => ({
				query: () => ({
					where: async () => [
						{ id: 1, enabled: true, domain_names: ["pos.3teknoloji.tr"], forward_host: "pos", forward_port: 80, meta: {} },
						{ id: 2, enabled: false, domain_names: ["old.3teknoloji.tr"], forward_host: "old", forward_port: 80, meta: {} },
					],
				}),
			}),
			getCertificateModel: () => ({
				query: () => ({
					where: async () => [
						{ id: 1, nice_name: "3teknoloji.tr", expires_on: new Date(Date.now() + 5 * 86400_000).toISOString() },
					],
				}),
			}),
			getHealthcheckService: () => ({ probeHost: async () => ({ reachable: false }) }),
			getRemoteVersion: () => ({ get: async () => ({ update_available: false }) }),
			fetchImpl: async (url, init) => {
				if (url.includes("/getUpdates")) {
					return {
						ok: true,
						status: 200,
						json: async () => ({
							ok: true,
							result: [
								{ update_id: 1, message: { chat: { id: 999999 }, text: "/status" } }, // unauthorized
								{ update_id: 2, message: { chat: { id: -100555 }, text: "/status" } }, // authorized
								{ update_id: 3, message: { chat: { id: -100555 }, text: "/down" } }, // authorized
								{ update_id: 4, message: { chat: { id: -100555 }, text: "/ssl" } }, // authorized
							],
						}),
					};
				}
				if (url.endsWith("/sendMessage")) {
					replies.push(JSON.parse(init.body));
				}
				return { ok: true, status: 200, json: async () => ({ ok: true }) };
			},
		});

		const admin = makeAccess(["settings:update"], true);
		await svc.updateConfig(admin, {
			enabled: true,
			telegram_commands_enabled: true,
			telegram_bot_token: "123:abcDEF_9",
			telegram_chat_id: "-100555",
		});

		const polled = await svc.pollTelegramCommands();
		assert.equal(polled.replied, 3);
		assert.match(replies[0].text, /Proxy Hosts: 2 total/);
		assert.match(replies[1].text, /pos\.3teknoloji\.tr/);
		assert.match(replies[2].text, /3teknoloji\.tr/);
	});
});

describe("scheduled backup service", () => {
	let db;
	let tmpDir;

	beforeEach(() => {
		db = knex({
			client: "better-sqlite3",
			connection: { filename: ":memory:" },
			useNullAsDefault: true,
		});
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "3tech-backup-test-"));
	});

	afterEach(async () => {
		await db.destroy();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it("writes backups, prunes retention, sends Telegram document, and blocks path traversal", async () => {
		let telegramUploaded = false;
		const svc = createScheduledBackupService({
			getDb: () => db,
			backupDir: tmpDir,
			getBackupService: async () => ({
				exportJson: async () => ({ format: "3tech-npm-backup-v1", pages: [{ id: "default" }], proxy_hosts: [] }),
			}),
			getAlertsService: async () => ({
				getConfig: async () => ({ telegram_bot_token: "123:abcDEF_9", telegram_chat_id: "-100555" }),
			}),
			fetchImpl: async (url) => {
				if (url.endsWith("/sendDocument")) {
					telegramUploaded = true;
				}
				return { ok: true, status: 200, json: async () => ({ ok: true }) };
			},
		});

		const admin = makeAccess(["settings:update"], true);
		await svc.updateSchedule(admin, { enabled: false, keep_last: 1, send_to_telegram: true });

		// Seed an older backup to verify pruning
		fs.writeFileSync(path.join(tmpDir, "3tech-backup-20200101-000000.json"), "{}");

		const run = await svc.runBackupNow(admin);
		assert.equal(run.telegram_sent, true);
		assert.equal(telegramUploaded, true);
		const files = await svc.listFiles(admin);
		assert.equal(files.length, 1);
		assert.equal(files[0].name, run.file);

		await assert.rejects(() => svc.getFilePath(admin, "../database.sqlite"), /Invalid backup file name/);
		await assert.rejects(() => svc.deleteFile(admin, "../database.sqlite"), /Invalid backup file name/);

		await svc.deleteFile(admin, run.file);
		assert.equal((await svc.listFiles(admin)).length, 0);
	});
});

describe("host-ops service (maintenance, live logs, nginx conf & test)", () => {
	let tmpRoot;

	beforeEach(() => {
		tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "3tech-hostops-test-"));
	});

	afterEach(() => {
		fs.rmSync(tmpRoot, { recursive: true, force: true });
	});

	it("toggles maintenance mode without clobbering existing config and escapes HTML", async () => {
		const hostState = {
			id: 7,
			domain_names: ["pos.3teknoloji.tr"],
			advanced_config: "proxy_read_timeout 120s;",
			meta: {},
		};
		const maintDir = path.join(tmpRoot, "maint");
		const svc = createHostOpsService({
			maintenanceDir: maintDir,
			logsDir: path.join(tmpRoot, "logs"),
			nginxDir: path.join(tmpRoot, "nginx"),
			getProxyHostInternal: async () => ({
				get: async () => structuredClone(hostState),
				update: async (_, data) => {
					Object.assign(hostState, data);
					return structuredClone(hostState);
				},
			}),
		});

		const admin = makeAccess(["settings:update"], true);
		const user = makeAccess([], false);

		await assert.rejects(() => svc.setMaintenanceMode(user, 7, { enabled: true }), /Permission Denied/);

		await svc.setMaintenanceMode(admin, 7, { enabled: true, message: "<script>alert(1)</script> Deploying" });
		assert.equal(hostState.meta.maintenance_mode, true);
		assert.ok(hostState.advanced_config.includes("proxy_read_timeout 120s;"));
		assert.ok(hostState.advanced_config.includes(MAINT_START));
		assert.ok(hostState.advanced_config.includes(MAINT_END));
		const html = fs.readFileSync(path.join(maintDir, "host-7.html"), "utf8");
		assert.ok(!html.includes("<script>"));
		assert.ok(html.includes("&lt;script&gt;"));

		await svc.setMaintenanceMode(admin, 7, { enabled: false });
		assert.equal(hostState.meta.maintenance_mode, false);
		assert.equal(stripMaintenanceBlock(hostState.advanced_config), "proxy_read_timeout 120s;");
		assert.equal(fs.existsSync(path.join(maintDir, "host-7.html")), false);
	});

	it("filters live access logs, previews nginx conf, and runs nginx -t safely", async () => {
		const logsDir = path.join(tmpRoot, "logs");
		const nginxProxyDir = path.join(tmpRoot, "nginx", "proxy_host");
		fs.mkdirSync(logsDir, { recursive: true });
		fs.mkdirSync(nginxProxyDir, { recursive: true });
		fs.writeFileSync(
			path.join(logsDir, "proxy-host-7_access.log"),
			[
				"[26/Dec/2026:10:00:00 +0000] - 200 200 - GET https pos.3teknoloji.tr /api/ok",
				"[26/Dec/2026:10:00:01 +0000] - 404 404 - GET https pos.3teknoloji.tr /missing",
				"[26/Dec/2026:10:00:02 +0000] - 502 502 - GET https pos.3teknoloji.tr /api/fail",
			].join("\n"),
		);
		fs.writeFileSync(path.join(nginxProxyDir, "7.conf"), "server { listen 80; }");

		const svc = createHostOpsService({
			maintenanceDir: path.join(tmpRoot, "maint"),
			logsDir,
			nginxDir: path.join(tmpRoot, "nginx"),
			getProxyHostInternal: async () => ({ get: async () => ({ id: 7 }) }),
			execFileImpl: async (cmd, args) => ({ ok: cmd === "/usr/sbin/nginx" && args[0] === "-t", output: "syntax is ok" }),
		});

		const admin = makeAccess(["settings:update"], true);
		const only5xx = await svc.getHostLogs(admin, 7, { type: "access", filter: "5xx" });
		assert.equal(only5xx.lines.length, 1);
		assert.match(only5xx.lines[0], /502/);

		const searched = await svc.getHostLogs(admin, 7, { type: "access", filter: "all", q: "missing" });
		assert.equal(searched.lines.length, 1);

		const conf = await svc.getHostConfig(admin, 7);
		assert.equal(conf.exists, true);
		assert.match(conf.content, /listen 80/);

		const testRes = await svc.testNginxConfig(admin);
		assert.equal(testRes.ok, true);
		assert.equal(testRes.output, "syntax is ok");
	});
});
