import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createUpdaterService, parseWebhookUrl } from "../custom/updater.js";

const makeAccess = (allowed = []) => ({
	can: async (permission) => {
		if (!allowed.includes(permission)) {
			const err = new Error(`Permission Denied: ${permission}`);
			err.status = 403;
			throw err;
		}
		return {};
	},
});

describe("custom updater helpers", () => {
	it("accepts http/https webhook URLs and rejects invalid ones", () => {
		assert.equal(parseWebhookUrl("http://watchtower:8080/v1/update"), "http://watchtower:8080/v1/update");
		assert.equal(parseWebhookUrl(" https://example.com/hook "), "https://example.com/hook");
		assert.equal(parseWebhookUrl(""), null);
		assert.equal(parseWebhookUrl("ftp://example.com/hook"), null);
		assert.equal(parseWebhookUrl("javascript:alert(1)"), null);
		assert.equal(parseWebhookUrl("not-a-url"), null);
	});
});

describe("custom updater service", () => {
	const adminAccess = makeAccess(["settings:update"]);
	const userAccess = makeAccess(["proxy_hosts:list"]);

	it("enforces settings:update RBAC permission", async () => {
		const service = createUpdaterService({
			getEnv: () => ({ UPDATE_WEBHOOK_URL: "http://watchtower:8080/v1/update" }),
			fetchImpl: async () => ({ ok: true, status: 200 }),
		});

		await assert.rejects(() => service.getStatus(userAccess), /Permission Denied/);
		await assert.rejects(() => service.trigger(userAccess, {}), /Permission Denied/);
	});

	it("reports enabled status based on valid UPDATE_WEBHOOK_URL", async () => {
		const disabled = createUpdaterService({ getEnv: () => ({}) });
		const invalid = createUpdaterService({ getEnv: () => ({ UPDATE_WEBHOOK_URL: "ftp://bad" }) });
		const enabled = createUpdaterService({
			getEnv: () => ({ UPDATE_WEBHOOK_URL: "http://watchtower:8080/v1/update" }),
		});

		assert.deepEqual(await disabled.getStatus(adminAccess), { enabled: false });
		assert.deepEqual(await invalid.getStatus(adminAccess), { enabled: false });
		assert.deepEqual(await enabled.getStatus(adminAccess), { enabled: true });
	});

	it("triggers webhook POST with optional Bearer token and payload", async () => {
		let captured = null;
		const service = createUpdaterService({
			getEnv: () => ({
				UPDATE_WEBHOOK_URL: "http://watchtower:8080/v1/update",
				UPDATE_WEBHOOK_TOKEN: "secret-token",
			}),
			fetchImpl: async (url, init) => {
				captured = { url, init };
				return { ok: true, status: 202 };
			},
		});

		const result = await service.trigger(adminAccess, { requested_version: "v2.18.0" });
		assert.deepEqual(result, { triggered: true, status: 202 });
		assert.equal(captured.url, "http://watchtower:8080/v1/update");
		assert.equal(captured.init.method, "POST");
		assert.equal(captured.init.headers.Authorization, "Bearer secret-token");
		assert.equal(captured.init.headers["Content-Type"], "application/json");
		assert.deepEqual(JSON.parse(captured.init.body), {
			source: "3tech-npm",
			requested_version: "v2.18.0",
		});
	});

	it("rejects when webhook is unconfigured, returns non-2xx, or throws", async () => {
		const unconfigured = createUpdaterService({ getEnv: () => ({}) });
		await assert.rejects(() => unconfigured.trigger(adminAccess), /not configured/);

		const failingHttp = createUpdaterService({
			getEnv: () => ({ UPDATE_WEBHOOK_URL: "http://watchtower:8080/v1/update" }),
			fetchImpl: async () => ({ ok: false, status: 401 }),
		});
		await assert.rejects(() => failingHttp.trigger(adminAccess), /HTTP 401/);

		const networkError = createUpdaterService({
			getEnv: () => ({ UPDATE_WEBHOOK_URL: "http://watchtower:8080/v1/update" }),
			fetchImpl: async () => {
				throw new Error("ECONNREFUSED");
			},
		});
		await assert.rejects(() => networkError.trigger(adminAccess), /ECONNREFUSED/);
	});
});
