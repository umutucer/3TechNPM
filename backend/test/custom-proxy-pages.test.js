import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import knex from "knex";
import {
	createProxyPagesService,
	DEFAULT_PAGE_COLOR,
	DEFAULT_PAGE_ID,
	sanitizeColor,
	slugify,
	TABLE_NAME,
} from "../custom/proxy-pages.js";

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

const createMockProxyHostModel = (db) => ({
	query: () => {
		let deletedFilter = null;
		let idFilter = null;
		return {
			where(col, val) {
				if (typeof col === "object" && col !== null) {
					if ("id" in col) idFilter = col.id;
					return this;
				}
				if (col === "is_deleted") deletedFilter = val;
				return this;
			},
			async patch(data) {
				const update = { ...data };
				if (update.meta && typeof update.meta !== "string") {
					update.meta = JSON.stringify(update.meta);
				}
				return db("proxy_host").where({ id: idFilter }).update(update);
			},
			// biome-ignore lint/suspicious/noThenProperty: minimal query-builder mock
			async then(resolve, reject) {
				try {
					let q = db("proxy_host").select("*");
					if (deletedFilter !== null) {
						q = q.where("is_deleted", deletedFilter);
					}
					const rows = await q;
					resolve(
						rows.map((row) => ({
							...row,
							meta: typeof row.meta === "string" ? JSON.parse(row.meta) : row.meta,
						})),
					);
				} catch (err) {
					reject(err);
				}
			},
		};
	},
});

describe("custom proxy pages helpers", () => {
	it("slugifies Turkish characters and punctuation", () => {
		assert.equal(slugify("Canlı Sistemler"), "canli-sistemler");
		assert.equal(slugify("İç Ağ / Özel Öğeler"), "ic-ag-ozel-ogeler");
		assert.equal(slugify("Şirket Çağı 2026!"), "sirket-cagi-2026");
		assert.equal(slugify("   ***   "), "page");
	});

	it("sanitizes hex colors and falls back to default", () => {
		assert.equal(sanitizeColor("#206BC4"), "#206bc4");
		assert.equal(sanitizeColor(" #f0a "), "#f0a");
		assert.equal(sanitizeColor("not-a-color"), DEFAULT_PAGE_COLOR);
		assert.equal(sanitizeColor("red; background:url(x)"), DEFAULT_PAGE_COLOR);
		assert.equal(sanitizeColor(undefined), DEFAULT_PAGE_COLOR);
	});
});

describe("custom proxy pages service", () => {
	let db;
	let service;
	const adminAccess = makeAccess(["proxy_hosts:list", "proxy_hosts:create"]);
	const viewerAccess = makeAccess(["proxy_hosts:list"]);
	const noAccess = makeAccess([]);

	beforeEach(async () => {
		db = knex({
			client: "better-sqlite3",
			connection: { filename: ":memory:" },
			useNullAsDefault: true,
		});
		await db.schema.createTable("proxy_host", (table) => {
			table.increments("id").primary();
			table.integer("is_deleted").notNull().defaultTo(0);
			table.text("meta").notNull().defaultTo("{}");
		});
		service = createProxyPagesService({
			getDb: () => db,
			getProxyHostModel: () => createMockProxyHostModel(db),
		});
	});

	afterEach(async () => {
		await db.destroy();
	});

	it("lazily creates the table and seeds the default page", async () => {
		assert.equal(await db.schema.hasTable(TABLE_NAME), false);
		const pages = await service.list(viewerAccess);
		assert.equal(await db.schema.hasTable(TABLE_NAME), true);
		assert.equal(pages.length, 1);
		assert.equal(pages[0].id, DEFAULT_PAGE_ID);
		assert.equal(pages[0].slug, "default");
		assert.equal(pages[0].color, DEFAULT_PAGE_COLOR);
	});

	it("enforces proxy_hosts:list and proxy_hosts:create permissions", async () => {
		await assert.rejects(() => service.list(noAccess), /Permission Denied/);
		await assert.rejects(() => service.create(viewerAccess, { name: "Blocked" }), /Permission Denied/);
		await assert.rejects(() => service.update(viewerAccess, DEFAULT_PAGE_ID, { name: "Nope" }), /Permission Denied/);
		await assert.rejects(() => service.reorder(viewerAccess, [DEFAULT_PAGE_ID]), /Permission Denied/);
		await assert.rejects(() => service.remove(viewerAccess, DEFAULT_PAGE_ID), /Permission Denied/);
	});

	it("creates pages with auto-slug deduplication and rejects explicit duplicate slugs", async () => {
		const p1 = await service.create(adminAccess, { name: "Canlı", color: "#206BC4" });
		assert.equal(p1.slug, "canli");
		assert.equal(p1.color, "#206bc4");

		const p2 = await service.create(adminAccess, { name: "Canlı", color: "#d63939" });
		assert.equal(p2.slug, "canli-2");

		await assert.rejects(() => service.create(adminAccess, { name: "Duplicate", slug: "canli" }), /already in use/);
	});

	it("updates page name, slug, and color", async () => {
		const created = await service.create(adminAccess, { name: "Test", color: "#4299e1" });
		const updated = await service.update(adminAccess, created.id, {
			name: "İç Ağ",
			slug: "İç Ağ",
			color: "#AE3EC9",
		});
		assert.equal(updated.name, "İç Ağ");
		assert.equal(updated.slug, "ic-ag");
		assert.equal(updated.color, "#ae3ec9");
	});

	it("reorders pages so the first page becomes default", async () => {
		const prod = await service.create(adminAccess, { name: "Prod", color: "#d63939" });
		const staging = await service.create(adminAccess, { name: "Staging", color: "#f59f00" });

		const reordered = await service.reorder(adminAccess, [staging.id, prod.id, DEFAULT_PAGE_ID]);
		assert.deepEqual(
			reordered.map((p) => p.id),
			[staging.id, prod.id, DEFAULT_PAGE_ID],
		);
		assert.deepEqual(
			reordered.map((p) => p.sort_order),
			[0, 1, 2],
		);
	});

	it("prevents deleting the last remaining page", async () => {
		await service.list(adminAccess);
		await assert.rejects(() => service.remove(adminAccess, DEFAULT_PAGE_ID), /last remaining page/);
	});

	it("deletes a page and reassigns affected hosts to the new first page", async () => {
		const ops = await service.create(adminAccess, { name: "Ops", color: "#206bc4" });
		const api = await service.create(adminAccess, { name: "API", color: "#ae3ec9" });

		await db("proxy_host").insert([
			{ id: 1, is_deleted: 0, meta: JSON.stringify({ proxy_page_id: ops.id, nginx_online: true }) },
			{ id: 2, is_deleted: 0, meta: JSON.stringify({ proxy_page_id: api.id, nginx_online: true }) },
			{ id: 3, is_deleted: 1, meta: JSON.stringify({ proxy_page_id: ops.id }) },
		]);

		const res = await service.remove(adminAccess, ops.id);
		assert.equal(res.deleted, true);
		assert.equal(res.fallback_page_id, DEFAULT_PAGE_ID);
		assert.deepEqual(
			res.pages.map((p) => p.id),
			[DEFAULT_PAGE_ID, api.id],
		);

		const hosts = await db("proxy_host").orderBy("id", "asc");
		assert.deepEqual(JSON.parse(hosts[0].meta), { proxy_page_id: DEFAULT_PAGE_ID, nginx_online: true });
		assert.deepEqual(JSON.parse(hosts[1].meta), { proxy_page_id: api.id, nginx_online: true });
		// Deleted host stays untouched
		assert.deepEqual(JSON.parse(hosts[2].meta), { proxy_page_id: ops.id });
	});

	it("filters restricted pages by allowed_user_ids for non-admin users", async () => {
		const restricted = await service.create(
			{ ...adminAccess, isAdmin: true },
			{ name: "Client A", color: "#206bc4", allowed_user_ids: [42] },
		);

		const user42 = {
			can: async (p) => {
				if (p === "settings:update") throw new Error("Forbidden");
				return {};
			},
			token: { getUserId: () => 42, hasScope: () => false },
		};
		const user99 = {
			can: async (p) => {
				if (p === "settings:update") throw new Error("Forbidden");
				return {};
			},
			token: { getUserId: () => 99, hasScope: () => false },
		};

		const list42 = await service.list(user42);
		const list99 = await service.list(user99);
		assert.ok(list42.some((p) => p.id === restricted.id));
		assert.ok(!list99.some((p) => p.id === restricted.id));
	});
});
