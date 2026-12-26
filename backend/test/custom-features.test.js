import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import knex from "knex";
import { createAlertsService } from "../custom/alerts.js";
import { BACKUP_FORMAT, createBackupService } from "../custom/backup.js";
import { normalizeContainers } from "../custom/docker-discovery.js";
import { createHealthcheckService, extractHostname } from "../custom/healthcheck.js";
import { createProxyOpsService } from "../custom/proxy-ops.js";
import { parseAccessLogText } from "../custom/traffic.js";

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

describe("proxy-ops service", () => {
	it("handles bulk move, index add/remove, enable/disable, clone, and global index rename/delete", async () => {
		const hosts = new Map([
			[
				1,
				{
					id: 1,
					domain_names: ["a.example.com"],
					forward_scheme: "http",
					forward_host: "10.0.0.1",
					forward_port: 80,
					enabled: true,
					locations: [],
					meta: { proxy_page_id: "default", proxy_indexes: [{ text: "PROD", color: "#d63939" }] },
				},
			],
			[
				2,
				{
					id: 2,
					domain_names: ["b.example.com"],
					forward_scheme: "http",
					forward_host: "10.0.0.2",
					forward_port: 8080,
					enabled: false,
					locations: [],
					meta: { proxy_page_id: "default", proxy_indexes: [] },
				},
			],
		]);
		let nextId = 3;

		const mockInternal = {
			get: async (_, { id }) => {
				const h = hosts.get(id);
				if (!h) throw new Error("Not found");
				return structuredClone(h);
			},
			getAll: async () => [...hosts.values()].map((h) => structuredClone(h)),
			create: async (_, payload) => {
				const created = { id: nextId++, ...structuredClone(payload) };
				hosts.set(created.id, created);
				return created;
			},
			enable: async (_, { id }) => {
				hosts.get(id).enabled = true;
			},
			disable: async (_, { id }) => {
				hosts.get(id).enabled = false;
			},
		};

		const mockModel = {
			query: () => {
				let targetId = null;
				return {
					where(cond) {
						targetId = cond.id;
						return this;
					},
					async patch(data) {
						hosts.set(targetId, { ...hosts.get(targetId), ...data });
					},
				};
			},
		};

		const mockPages = {
			list: async () => [
				{ id: "default", name: "Default", slug: "default" },
				{ id: "ops", name: "Ops", slug: "ops" },
			],
		};

		const ops = createProxyOpsService({
			getProxyHostInternal: () => mockInternal,
			getProxyHostModel: () => mockModel,
			getProxyPagesService: () => mockPages,
		});
		const admin = makeAccess(["proxy_hosts:list", "proxy_hosts:create", "settings:update"], true);

		const moveRes = await ops.bulk(admin, { action: "move_page", host_ids: [1, 2], page_id: "ops" });
		assert.deepEqual(moveRes.updated_ids, [1, 2]);
		assert.equal(hosts.get(1).meta.proxy_page_id, "ops");

		const addIdx = await ops.bulk(admin, {
			action: "add_index",
			host_ids: [1, 2],
			index: { text: "API", color: "#206bc4" },
		});
		assert.deepEqual(addIdx.updated_ids, [1, 2]);

		const list = await ops.listIndexes(admin);
		assert.equal(list.find((i) => i.text === "API").count, 2);

		const rename = await ops.renameIndex(admin, { old_text: "API", new_text: "GATEWAY", new_color: "#ae3ec9" });
		assert.equal(rename.updated_count, 2);

		const del = await ops.deleteIndex(admin, { text: "GATEWAY" });
		assert.equal(del.updated_count, 2);

		const cloned = await ops.cloneHost(admin, 1, { domain_names: ["copy.example.com"], page_id: "default" });
		assert.equal(cloned.id, 3);
		assert.deepEqual(cloned.domain_names, ["copy.example.com"]);
		assert.equal(cloned.meta.proxy_page_id, "default");
	});
});

describe("healthcheck service", () => {
	it("extracts hostnames safely and caches probes", async () => {
		assert.equal(extractHostname("10.0.0.5/api"), "10.0.0.5");
		assert.equal(extractHostname("[::1]/x"), "::1");

		let calls = 0;
		const svc = createHealthcheckService({
			getProxyHostInternal: () => ({
				getAll: async () => [
					{ id: 1, enabled: true, forward_host: "10.0.0.1", forward_port: 80 },
					{ id: 2, enabled: false, forward_host: "10.0.0.2", forward_port: 80 },
				],
				get: async (_, { id }) => ({ id, enabled: true, forward_host: "10.0.0.1", forward_port: 80 }),
			}),
			probeTarget: async () => {
				calls += 1;
				return { reachable: true, latency_ms: 12, error: null, checked_at: new Date().toISOString() };
			},
			cacheTtlMs: 60000,
		});

		const access = makeAccess(["proxy_hosts:list"]);
		const first = await svc.checkAll(access);
		const second = await svc.checkAll(access);
		assert.equal(first[1].reachable, true);
		assert.equal(first[1].latency_ms, 12);
		assert.equal(first[2].disabled, true);
		assert.equal(second[1].reachable, true);
		assert.equal(calls, 1);
	});
});

describe("traffic access log parser", () => {
	it("parses NPM proxy access log status codes within cutoff", () => {
		const now = new Date();
		const fmt = (d) => {
			const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][
				d.getUTCMonth()
			];
			const p = (n) => String(n).padStart(2, "0");
			return `${p(d.getUTCDate())}/${mon}/${d.getUTCFullYear()}:${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
		};
		const text = [
			`[${fmt(now)}] 200 - GET https app.example.com "/" [Client 1.2.3.4]`,
			`[${fmt(now)}] 301 - GET http app.example.com "/" [Client 1.2.3.4]`,
			`[${fmt(now)}] 404 - GET https app.example.com "/missing" [Client 1.2.3.4]`,
			`[${fmt(now)}] 502 - GET https app.example.com "/err" [Client 1.2.3.4]`,
			`[01/Jan/2020:00:00:00 +0000] 200 - GET http old.example.com "/" [Client 1.2.3.4]`,
		].join("\n");

		const res = parseAccessLogText(text, Date.now() - 24 * 60 * 60 * 1000);
		assert.deepEqual(res, { total: 4, s2xx: 1, s3xx: 1, s4xx: 1, s5xx: 1 });
	});
});

describe("backup service", () => {
	it("exports JSON and imports non-conflicting hosts while skipping duplicates", async () => {
		const pages = [{ id: "default", name: "Default", slug: "default", color: "#74b816", sort_order: 0 }];
		const hosts = [
			{
				domain_names: ["existing.example.com"],
				forward_scheme: "http",
				forward_host: "10.0.0.1",
				forward_port: 80,
				meta: { proxy_page_id: "default", proxy_indexes: [{ text: "PROD", color: "#d63939" }], notes: "Main" },
			},
		];

		const svc = createBackupService({
			getProxyPagesService: () => ({
				list: async () => pages,
				create: async (_, p) => {
					const created = { id: `p-${pages.length}`, ...p };
					pages.push(created);
					return created;
				},
			}),
			getProxyHostInternal: () => ({
				getAll: async () => hosts,
				create: async (_, h) => {
					hosts.push(h);
					return h;
				},
			}),
		});

		const admin = makeAccess(["settings:update"], true);
		const exported = await svc.exportJson(admin);
		assert.equal(exported.format, BACKUP_FORMAT);
		assert.equal(exported.proxy_hosts.length, 1);

		const report = await svc.importJson(admin, {
			format: BACKUP_FORMAT,
			pages: [{ id: "old-p", name: "Staging", slug: "staging", color: "#f59f00" }],
			proxy_hosts: [
				{ domain_names: ["existing.example.com"], forward_host: "10.0.0.9", forward_port: 80 },
				{
					domain_names: ["new.example.com"],
					forward_host: "10.0.0.5",
					forward_port: 3000,
					meta: { proxy_page_id: "old-p", proxy_indexes: [{ text: "NEW", color: "#0ca678" }] },
				},
			],
		});

		assert.equal(report.pages_created, 1);
		assert.equal(report.hosts_created, 1);
		assert.equal(report.hosts_skipped.length, 1);
	});
});

describe("docker discovery normalizer", () => {
	it("normalizes running Docker container targets", () => {
		const targets = normalizeContainers([
			{
				Id: "abcdef1234567890",
				Names: ["/my-app"],
				Image: "node:22",
				NetworkSettings: { Networks: { bridge: { IPAddress: "172.17.0.5" } } },
				Ports: [
					{ Type: "tcp", PrivatePort: 3000 },
					{ Type: "udp", PrivatePort: 53 },
				],
			},
		]);
		assert.deepEqual(targets, [
			{ id: "abcdef123456", name: "my-app", image: "node:22", ip_address: "172.17.0.5", ports: [3000] },
		]);
	});
});

describe("alerts service", () => {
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

	it("persists config, rejects invalid URLs, and dispatches test alerts to all channels", async () => {
		const calls = [];
		const svc = createAlertsService({
			getDb: () => db,
			getProxyHostModel: () => ({ query: () => ({ where: async () => [] }) }),
			getCertificateModel: () => ({ query: () => ({ where: async () => [] }) }),
			getHealthcheckService: () => ({ probeHost: async () => ({ reachable: true }) }),
			getRemoteVersion: () => ({ get: async () => ({ update_available: false }) }),
			fetchImpl: async (url, init) => {
				calls.push({ url, init });
				return { ok: true, status: 200 };
			},
		});

		const admin = makeAccess(["settings:update"], true);
		await assert.rejects(
			() => svc.updateConfig(admin, { discord_webhook_url: "ftp://bad" }),
			/Invalid Discord webhook/,
		);

		await svc.updateConfig(admin, {
			enabled: false,
			telegram_bot_token: "123:abc",
			telegram_chat_id: "-100123",
			discord_webhook_url: "https://discord.com/api/webhooks/1/2",
			generic_webhook_url: "https://hooks.example.com/alert",
		});

		const testRes = await svc.sendTest(admin);
		assert.equal(testRes.results.length, 3);
		assert.ok(testRes.results.every((r) => r.ok));
		assert.equal(calls.length, 3);
	});

	it("discovers unique Telegram chats, validates token format, and surfaces API error descriptions", async () => {
		const svc = createAlertsService({
			getDb: () => db,
			getProxyHostModel: () => ({ query: () => ({ where: async () => [] }) }),
			getCertificateModel: () => ({ query: () => ({ where: async () => [] }) }),
			getHealthcheckService: () => ({ probeHost: async () => ({ reachable: true }) }),
			getRemoteVersion: () => ({ get: async () => ({ update_available: false }) }),
			fetchImpl: async (url) => {
				if (url.endsWith("/getMe")) {
					return {
						ok: true,
						status: 200,
						json: async () => ({ ok: true, result: { id: 999, username: "my3tech_bot", first_name: "3Tech" } }),
					};
				}
				if (url.includes("/getUpdates")) {
					return {
						ok: true,
						status: 200,
						json: async () => ({
							ok: true,
							result: [
								{ message: { chat: { id: 12345, type: "private", first_name: "Ada", username: "ada" } } },
								{ message: { chat: { id: 12345, type: "private", first_name: "Ada", username: "ada" } } },
								{ my_chat_member: { chat: { id: -100777, type: "supergroup", title: "Ops Alerts" } } },
							],
						}),
					};
				}
				return {
					ok: false,
					status: 400,
					json: async () => ({ ok: false, description: "Bad Request: chat not found" }),
				};
			},
		});

		const admin = makeAccess(["settings:update"], true);
		const user = makeAccess([], false);

		await assert.rejects(
			() => svc.discoverTelegramChats(user, { telegram_bot_token: "123:abc" }),
			/Permission Denied/,
		);
		await assert.rejects(
			() => svc.discoverTelegramChats(admin, { telegram_bot_token: "../evil" }),
			/Invalid Telegram bot token format/,
		);

		const discovered = await svc.discoverTelegramChats(admin, { telegram_bot_token: "123:abcDEF_9" });
		assert.equal(discovered.bot.username, "my3tech_bot");
		assert.equal(discovered.chats.length, 2);
		assert.equal(discovered.chats[0].id, "12345");
		assert.equal(discovered.chats[1].id, "-100777");
		assert.equal(discovered.chats[1].title, "Ops Alerts");

		const failedTest = await svc.sendTest(admin, {
			telegram_bot_token: "123:abcDEF_9",
			telegram_chat_id: "999999",
		});
		assert.equal(failedTest.results[0].channel, "telegram");
		assert.equal(failedTest.results[0].ok, false);
		assert.equal(failedTest.results[0].error, "Bad Request: chat not found");
	});
});
