import crypto from "node:crypto";
import errs from "../lib/error.js";
import { global as logger } from "../logger.js";

const TABLE_NAME = "custom_proxy_pages";
const DEFAULT_PAGE_ID = "default";
const DEFAULT_PAGE_NAME = "Default";
const DEFAULT_PAGE_SLUG = "default";
const DEFAULT_PAGE_COLOR = "#74b816";
const MAX_NAME_LENGTH = 100;
const MAX_SLUG_LENGTH = 80;

const TURKISH_CHAR_MAP = {
	ğ: "g",
	Ğ: "g",
	ü: "u",
	Ü: "u",
	ş: "s",
	Ş: "s",
	ı: "i",
	İ: "i",
	ö: "o",
	Ö: "o",
	ç: "c",
	Ç: "c",
};

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Parses and normalizes an allowed_user_ids value into deduplicated positive integers.
 *
 * @param   {any} raw
 * @returns {number[]}
 */
const parseAllowedUserIds = (raw) => {
	let arr = raw;
	if (typeof arr === "string") {
		try {
			arr = JSON.parse(arr);
		} catch {
			return [];
		}
	}
	if (!Array.isArray(arr)) {
		return [];
	}
	const seen = new Set();
	const result = [];
	for (const val of arr) {
		const id = Number.parseInt(val, 10);
		if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
			seen.add(id);
			result.push(id);
		}
	}
	return result;
};

const formatPageRow = (row) => {
	if (!row) {
		return row;
	}
	return {
		...row,
		allowed_user_ids: parseAllowedUserIds(row.allowed_user_ids),
	};
};

const isAdminAccess = async (access) => {
	if (access?.isAdmin === true) {
		return true;
	}
	if (access?.token?.hasScope?.("admin")) {
		return true;
	}
	if (Array.isArray(access?.user_roles) && access.user_roles.includes("admin")) {
		return true;
	}
	try {
		await access.can("settings:update");
		return true;
	} catch {
		return false;
	}
};

const getAccessUserId = (access) => {
	if (typeof access?.token?.getUserId === "function") {
		const id = Number.parseInt(access.token.getUserId(0), 10);
		return Number.isInteger(id) && id > 0 ? id : null;
	}
	const id = Number.parseInt(access?.user_id ?? access?.userId ?? 0, 10);
	return Number.isInteger(id) && id > 0 ? id : null;
};

/**
 * Transliterates Turkish characters and converts a page name or input string into a URL-safe slug.
 *
 * @param   {string} input
 * @returns {string}
 */
const slugify = (input) => {
	const raw = String(input ?? "");
	const transliterated = raw.replace(/[ğĞüÜşŞıİöÖçÇ]/g, (ch) => TURKISH_CHAR_MAP[ch] || ch);
	const normalized = transliterated
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, MAX_SLUG_LENGTH)
		.replace(/-+$/g, "");
	return normalized || "page";
};

/**
 * Validates and normalizes a hex color string (#RGB or #RRGGBB), falling back to DEFAULT_PAGE_COLOR.
 *
 * @param   {string} color
 * @returns {string}
 */
const sanitizeColor = (color) => {
	if (typeof color !== "string") {
		return DEFAULT_PAGE_COLOR;
	}
	const trimmed = color.trim().toLowerCase();
	return HEX_COLOR_RE.test(trimmed) ? trimmed : DEFAULT_PAGE_COLOR;
};

/**
 * Creates a proxy pages service bound to injected db/model getters for testability.
 *
 * @param {object}   options
 * @param {Function} options.getDb
 * @param {Function} options.getProxyHostModel
 */
const createProxyPagesService = ({
	getDb,
	getProxyHostModel,
	getRedirectionHostModel,
	getStreamModel,
}) => {
	const initPromises = new WeakMap();

	const ensureTable = async () => {
		const knex = await getDb();
		let promise = initPromises.get(knex);
		if (!promise) {
			promise = (async () => {
				const exists = await knex.schema.hasTable(TABLE_NAME);
				if (!exists) {
					await knex.schema.createTable(TABLE_NAME, (table) => {
						table.string("id", 64).notNull().primary();
						table.string("name", 100).notNull();
						table.string("slug", 100).notNull().unique();
						table.string("color", 32).notNull().defaultTo(DEFAULT_PAGE_COLOR);
						table.integer("sort_order").notNull().defaultTo(0);
						table.text("allowed_user_ids").notNull().defaultTo("[]");
						table.string("created_on", 64).notNull();
						table.string("modified_on", 64).notNull();
					});
					logger.info(`[3tech-custom] Created table ${TABLE_NAME}`);
				} else {
					const hasAllowedCol = await knex.schema.hasColumn(TABLE_NAME, "allowed_user_ids");
					if (!hasAllowedCol) {
						await knex.schema.alterTable(TABLE_NAME, (table) => {
							table.text("allowed_user_ids").notNull().defaultTo("[]");
						});
						logger.info(`[3tech-custom] Added allowed_user_ids column to ${TABLE_NAME}`);
					}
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

	const fetchOrderedPages = async (knexOrTrx) => {
		const rows = await knexOrTrx(TABLE_NAME).select("*").orderBy("sort_order", "asc").orderBy("id", "asc");
		return rows.map(formatPageRow);
	};

	const ensureDefaultPage = async () => {
		const knex = await ensureTable();
		const rows = await fetchOrderedPages(knex);
		if (rows.length > 0) {
			return rows;
		}
		const nowIso = new Date().toISOString();
		const defaultRow = {
			id: DEFAULT_PAGE_ID,
			name: DEFAULT_PAGE_NAME,
			slug: DEFAULT_PAGE_SLUG,
			color: DEFAULT_PAGE_COLOR,
			sort_order: 0,
			allowed_user_ids: "[]",
			created_on: nowIso,
			modified_on: nowIso,
		};
		try {
			await knex(TABLE_NAME).insert(defaultRow);
			return [formatPageRow(defaultRow)];
		} catch (err) {
			// Guard against concurrent first-request insert race
			const retryRows = await fetchOrderedPages(knex);
			if (retryRows.length > 0) {
				return retryRows;
			}
			throw err;
		}
	};

	const validateName = (value) => {
		if (typeof value !== "string") {
			throw new errs.ValidationError("Page name is required");
		}
		const trimmed = value.trim();
		if (!trimmed) {
			throw new errs.ValidationError("Page name is required");
		}
		if (trimmed.length > MAX_NAME_LENGTH) {
			throw new errs.ValidationError(`Page name must be at most ${MAX_NAME_LENGTH} characters`);
		}
		return trimmed;
	};

	const list = async (access) => {
		await access.can("proxy_hosts:list");
		const pages = await ensureDefaultPage();
		const isAdmin = await isAdminAccess(access);
		if (isAdmin) {
			return pages;
		}
		const userId = getAccessUserId(access);
		if (!userId) {
			return pages;
		}
		const filtered = pages.filter(
			(page) => !page.allowed_user_ids.length || page.allowed_user_ids.includes(userId),
		);
		return filtered.length > 0 ? filtered : pages;
	};

	const create = async (access, data = {}) => {
		await access.can("proxy_hosts:create");
		const existing = await ensureDefaultPage();
		const knex = await ensureTable();

		const name = validateName(data.name);
		const color = sanitizeColor(data.color);
		const existingSlugs = new Set(existing.map((row) => row.slug));

		let slug;
		if (typeof data.slug === "string" && data.slug.trim() !== "") {
			slug = slugify(data.slug);
			if (existingSlugs.has(slug)) {
				throw new errs.ValidationError("Page slug is already in use");
			}
		} else {
			const baseSlug = slugify(name);
			slug = baseSlug;
			let suffix = 2;
			while (existingSlugs.has(slug)) {
				const suffixText = `-${suffix}`;
				slug = `${baseSlug.slice(0, MAX_SLUG_LENGTH - suffixText.length)}${suffixText}`;
				suffix += 1;
			}
		}

		const maxSortOrder = existing.reduce((max, row) => Math.max(max, Number(row.sort_order) || 0), -1);
		const isAdmin = await isAdminAccess(access);
		const allowedUserIds = isAdmin ? parseAllowedUserIds(data.allowed_user_ids) : [];
		const nowIso = new Date().toISOString();
		const newRow = {
			id: crypto.randomUUID(),
			name,
			slug,
			color,
			sort_order: maxSortOrder + 1,
			allowed_user_ids: JSON.stringify(allowedUserIds),
			created_on: nowIso,
			modified_on: nowIso,
		};

		await knex(TABLE_NAME).insert(newRow);
		return formatPageRow(newRow);
	};

	const update = async (access, id, data = {}) => {
		await access.can("proxy_hosts:create");
		await ensureDefaultPage();
		const knex = await ensureTable();

		const existing = await knex(TABLE_NAME).where({ id }).first();
		if (!existing) {
			throw new errs.ItemNotFoundError(id);
		}

		const patch = {
			modified_on: new Date().toISOString(),
		};

		if (typeof data.name !== "undefined") {
			patch.name = validateName(data.name);
		}

		if (typeof data.slug !== "undefined") {
			const nextSlug = slugify(data.slug);
			const conflict = await knex(TABLE_NAME).where({ slug: nextSlug }).whereNot({ id }).first();
			if (conflict) {
				throw new errs.ValidationError("Page slug is already in use");
			}
			patch.slug = nextSlug;
		}

		if (typeof data.color !== "undefined") {
			patch.color = sanitizeColor(data.color);
		}

		if (typeof data.allowed_user_ids !== "undefined") {
			const nextAllowed = parseAllowedUserIds(data.allowed_user_ids);
			const isAdmin = await isAdminAccess(access);
			if (!isAdmin && nextAllowed.length > 0) {
				throw new errs.PermissionError("Only admins can restrict page permissions");
			}
			if (isAdmin) {
				patch.allowed_user_ids = JSON.stringify(nextAllowed);
			}
		}

		await knex(TABLE_NAME).where({ id }).update(patch);
		const updated = await knex(TABLE_NAME).where({ id }).first();
		return formatPageRow(updated);
	};

	const reorder = async (access, orderedIds) => {
		await access.can("proxy_hosts:create");
		if (!Array.isArray(orderedIds) || orderedIds.length === 0 || !orderedIds.every((id) => typeof id === "string")) {
			throw new errs.ValidationError("ordered_ids must be a non-empty array of page IDs");
		}

		const existing = await ensureDefaultPage();
		const knex = await ensureTable();
		const existingIds = new Set(existing.map((row) => row.id));

		const finalOrder = [];
		const seen = new Set();
		for (const id of orderedIds) {
			if (existingIds.has(id) && !seen.has(id)) {
				finalOrder.push(id);
				seen.add(id);
			}
		}
		for (const row of existing) {
			if (!seen.has(row.id)) {
				finalOrder.push(row.id);
				seen.add(row.id);
			}
		}

		const nowIso = new Date().toISOString();
		await knex.transaction(async (trx) => {
			for (let idx = 0; idx < finalOrder.length; idx += 1) {
				await trx(TABLE_NAME).where({ id: finalOrder[idx] }).update({
					sort_order: idx,
					modified_on: nowIso,
				});
			}
		});

		return fetchOrderedPages(knex);
	};

	const remove = async (access, id) => {
		await access.can("proxy_hosts:create");
		const existing = await ensureDefaultPage();
		const knex = await ensureTable();

		const target = existing.find((row) => row.id === id);
		if (!target) {
			throw new errs.ItemNotFoundError(id);
		}

		if (existing.length <= 1) {
			throw new errs.ValidationError("Cannot delete the last remaining page");
		}

		const nowIso = new Date().toISOString();
		let remaining = [];
		await knex.transaction(async (trx) => {
			await trx(TABLE_NAME).where({ id }).del();
			remaining = await fetchOrderedPages(trx);
			for (let idx = 0; idx < remaining.length; idx += 1) {
				if (remaining[idx].sort_order !== idx) {
					await trx(TABLE_NAME).where({ id: remaining[idx].id }).update({
						sort_order: idx,
						modified_on: nowIso,
					});
					remaining[idx].sort_order = idx;
				}
			}
		});

		const fallbackPageId = remaining[0].id;

		// Reassign hosts using Objection models so JSON handling works across SQLite, MySQL, and PostgreSQL
		const modelsToReassign = [
			getProxyHostModel,
			getRedirectionHostModel,
			getStreamModel,
		].filter((fn) => typeof fn === "function");
		for (const getModel of modelsToReassign) {
			const Model = await getModel();
			const rows = await Model.query().where("is_deleted", 0);
			for (const row of rows) {
				const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
				if (meta.proxy_page_id === id) {
					await Model.query()
						.where({ id: row.id })
						.patch({
							meta: {
								...meta,
								proxy_page_id: fallbackPageId,
							},
						});
				}
			}
		}

		return {
			deleted: true,
			fallback_page_id: fallbackPageId,
			pages: remaining,
		};
	};

	return {
		ensureTable,
		ensureDefaultPage,
		list,
		create,
		update,
		reorder,
		remove,
	};
};

const proxyPagesService = createProxyPagesService({
	getDb: async () => {
		const { default: db } = await import("../db.js");
		return db();
	},
	getProxyHostModel: async () => {
		const { default: ProxyHost } = await import("../models/proxy_host.js");
		return ProxyHost;
	},
	getRedirectionHostModel: async () => {
		const { default: RedirectionHost } = await import("../models/redirection_host.js");
		return RedirectionHost;
	},
	getStreamModel: async () => {
		const { default: Stream } = await import("../models/stream.js");
		return Stream;
	},
});

export {
	DEFAULT_PAGE_COLOR,
	DEFAULT_PAGE_ID,
	DEFAULT_PAGE_NAME,
	DEFAULT_PAGE_SLUG,
	TABLE_NAME,
	createProxyPagesService,
	parseAllowedUserIds,
	sanitizeColor,
	slugify,
};
export default proxyPagesService;
