import fs from "node:fs";
import path from "node:path";
import errs from "../lib/error.js";
import { global as logger } from "../logger.js";

const TABLE_NAME = "custom_branding_config";
const DEFAULT_ROW_ID = "default";
const DEFAULT_ASSET_DIR = "/data/custom-branding";
const MAX_UPLOAD_BYTES = 512 * 1024;
const ALLOWED_SLOTS = new Set(["logo", "login-logo"]);
const ALLOWED_LOCALES = new Set([
	"en",
	"de",
	"es",
	"et",
	"pt",
	"fr",
	"ga",
	"ja",
	"it",
	"nl",
	"pl",
	"ru",
	"sk",
	"cs",
	"vi",
	"zh",
	"zh-TW",
	"ko",
	"bg",
	"id",
	"tr",
	"hu",
	"no",
	"uk",
	"az",
	"fa",
]);

const DEFAULT_BRANDING = {
	app_title: "3TechNginx",
	footer_text: "3TechNginx",
	default_locale: "tr",
	logo_file: "",
	logo_mime: "",
	logo_updated_at: "",
	login_logo_file: "",
	login_logo_mime: "",
	login_logo_updated_at: "",
};

const SLOT_FIELDS = {
	logo: {
		file: "logo_file",
		mime: "logo_mime",
		updatedAt: "logo_updated_at",
	},
	"login-logo": {
		file: "login_logo_file",
		mime: "login_logo_mime",
		updatedAt: "login_logo_updated_at",
	},
};

const validateSlot = (slot) => {
	if (typeof slot !== "string" || !ALLOWED_SLOTS.has(slot)) {
		throw new errs.ValidationError("Invalid branding asset slot");
	}
	return slot;
};

const isSvgMarkup = (buffer) => {
	if (!Buffer.isBuffer(buffer) || buffer.length < 6) {
		return false;
	}
	if (buffer.includes(0x00)) {
		return false;
	}
	const text = buffer
		.toString("utf8")
		.replace(/^\uFEFF/, "")
		.trim();
	// Strip leading XML declaration and comments before checking the root element
	const stripped = text.replace(/^(?:<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|\s)+/i, "");
	return /^<svg(?:\s|>|\/)/i.test(stripped) && (/<\/svg\s*>$/i.test(text) || /^<svg\b[^>]*\/>\s*$/i.test(stripped));
};

const UNSAFE_SVG_TAG_RE = /<\s*(?:script|foreignobject|iframe|object|embed|applet|meta|link|base|audio|video|source|handler|set)\b/i;
const UNSAFE_SVG_DTD_RE = /<!\s*(?:doctype|entity)\b/i;
const UNSAFE_SVG_EVENT_RE = /[\s/"']on[a-z]+\s*=/i;
const UNSAFE_SVG_CSS_RE = /(?:@import\b|expression\s*\(|behavior\s*:|-moz-binding\s*:)/i;
const UNSAFE_SVG_ATTR_URI_RE =
	/\b(?:xlink:)?(?:href|src|action|formaction|data|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const UNSAFE_SVG_CSS_URL_RE = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]+))\s*\)/gi;

const isSafeSvgReference = (rawValue) => {
	let cleaned = "";
	for (const ch of String(rawValue ?? "")) {
		if (ch.charCodeAt(0) > 0x20) {
			cleaned += ch;
		}
	}
	cleaned = cleaned.toLowerCase();
	return !cleaned || cleaned.startsWith("#");
};

const validateSafeSvg = (buffer) => {
	const text = buffer.toString("utf8");
	if (UNSAFE_SVG_DTD_RE.test(text)) {
		throw new errs.ValidationError("Unsafe SVG: DOCTYPE and ENTITY declarations are not allowed");
	}
	if (UNSAFE_SVG_TAG_RE.test(text)) {
		throw new errs.ValidationError("Unsafe SVG: active or embedded elements are not allowed");
	}
	if (UNSAFE_SVG_EVENT_RE.test(text)) {
		throw new errs.ValidationError("Unsafe SVG: event handler attributes are not allowed");
	}
	if (UNSAFE_SVG_CSS_RE.test(text)) {
		throw new errs.ValidationError("Unsafe SVG: unsafe CSS directives are not allowed");
	}
	for (const match of text.matchAll(UNSAFE_SVG_ATTR_URI_RE)) {
		const value = match[1] ?? match[2] ?? match[3] ?? "";
		if (!isSafeSvgReference(value)) {
			throw new errs.ValidationError("Unsafe SVG: external or executable URI references are not allowed");
		}
	}
	for (const match of text.matchAll(UNSAFE_SVG_CSS_URL_RE)) {
		const value = match[1] ?? match[2] ?? match[3] ?? "";
		if (!isSafeSvgReference(value)) {
			throw new errs.ValidationError("Unsafe SVG: external or executable CSS url() references are not allowed");
		}
	}
};

const detectImageType = (buffer) => {
	if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
		return null;
	}
	// PNG: 89 50 4E 47 0D 0A 1A 0A
	if (
		buffer.length >= 8 &&
		buffer[0] === 0x89 &&
		buffer[1] === 0x50 &&
		buffer[2] === 0x4e &&
		buffer[3] === 0x47 &&
		buffer[4] === 0x0d &&
		buffer[5] === 0x0a &&
		buffer[6] === 0x1a &&
		buffer[7] === 0x0a
	) {
		return { ext: "png", mime: "image/png" };
	}
	// JPEG: FF D8 FF
	if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
		return { ext: "jpg", mime: "image/jpeg" };
	}
	// WebP: RIFF....WEBP
	if (
		buffer.length >= 12 &&
		buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
		buffer.subarray(8, 12).toString("ascii") === "WEBP"
	) {
		return { ext: "webp", mime: "image/webp" };
	}
	// ICO: 00 00 01 00
	if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
		return { ext: "ico", mime: "image/x-icon" };
	}
	// SVG (validated separately for active/external content before saving)
	if (isSvgMarkup(buffer)) {
		return { ext: "svg", mime: "image/svg+xml" };
	}
	return null;
};

const sanitizeConfig = (raw = {}, existing = DEFAULT_BRANDING) => {
	const next = { ...DEFAULT_BRANDING, ...existing };

	if (typeof raw.app_title === "string") {
		const trimmed = raw.app_title.trim().slice(0, 60);
		if (!trimmed) {
			throw new errs.ValidationError("Application title is required");
		}
		next.app_title = trimmed;
	}
	if (typeof raw.footer_text === "string") {
		next.footer_text = raw.footer_text.trim().slice(0, 100);
	}
	if (typeof raw.default_locale === "string") {
		const loc = raw.default_locale.trim();
		if (!ALLOWED_LOCALES.has(loc)) {
			throw new errs.ValidationError(`Unsupported default locale: ${loc}`);
		}
		next.default_locale = loc;
	}

	return next;
};

const toPublicPayload = (cfg = DEFAULT_BRANDING) => {
	const hasLogo = Boolean(cfg.logo_file && cfg.logo_mime);
	const hasLoginLogo = Boolean(cfg.login_logo_file && cfg.login_logo_mime);
	return {
		app_title: cfg.app_title || DEFAULT_BRANDING.app_title,
		footer_text: typeof cfg.footer_text === "string" ? cfg.footer_text : DEFAULT_BRANDING.footer_text,
		default_locale: ALLOWED_LOCALES.has(cfg.default_locale) ? cfg.default_locale : DEFAULT_BRANDING.default_locale,
		has_custom_logo: hasLogo,
		logo_url: hasLogo
			? `/api/custom/branding/asset/logo?v=${encodeURIComponent(cfg.logo_updated_at || "1")}`
			: "",
		has_custom_login_logo: hasLoginLogo,
		login_logo_url: hasLoginLogo
			? `/api/custom/branding/asset/login-logo?v=${encodeURIComponent(cfg.login_logo_updated_at || "1")}`
			: "",
	};
};

const safeRemoveFile = (assetDir, fileName) => {
	if (!fileName) {
		return;
	}
	const safeName = path.basename(String(fileName));
	const fullPath = path.join(assetDir, safeName);
	if (fs.existsSync(fullPath)) {
		fs.unlinkSync(fullPath);
	}
};

const createBrandingService = ({ getDb, assetDir = DEFAULT_ASSET_DIR } = {}) => {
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

	const loadRawConfig = async () => {
		const knex = await ensureTable();
		const row = await knex(TABLE_NAME).where({ id: DEFAULT_ROW_ID }).first();
		if (!row) {
			return { ...DEFAULT_BRANDING };
		}
		try {
			const parsed = typeof row.config === "string" ? JSON.parse(row.config) : row.config;
			return { ...DEFAULT_BRANDING, ...parsed };
		} catch {
			return { ...DEFAULT_BRANDING };
		}
	};

	const saveRawConfig = async (next) => {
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

	const getPublicConfig = async () => {
		const cfg = await loadRawConfig();
		return toPublicPayload(cfg);
	};

	const getAsset = async (slot) => {
		const safeSlot = validateSlot(slot);
		const fields = SLOT_FIELDS[safeSlot];
		const cfg = await loadRawConfig();
		const fileName = cfg[fields.file];
		const mime = cfg[fields.mime];
		if (!fileName || !mime) {
			return null;
		}
		const safeName = path.basename(String(fileName));
		const filePath = path.join(assetDir, safeName);
		if (!fs.existsSync(filePath)) {
			return null;
		}
		return { filePath, mime };
	};

	const updateConfig = async (access, data = {}) => {
		await access.can("settings:update");
		const current = await loadRawConfig();
		const next = sanitizeConfig(data, current);
		await saveRawConfig(next);
		return toPublicPayload(next);
	};

	const uploadAsset = async (access, slot, file) => {
		await access.can("settings:update");
		const safeSlot = validateSlot(slot);
		if (!file || !Buffer.isBuffer(file.data) || file.data.length === 0) {
			throw new errs.ValidationError("Missing logo file");
		}
		if (file.data.length > MAX_UPLOAD_BYTES) {
			throw new errs.ValidationError("Logo file exceeds maximum size of 512 KB");
		}
		const detected = detectImageType(file.data);
		if (!detected) {
			throw new errs.ValidationError("Unsupported image format. Allowed: PNG, JPEG, WebP, ICO, SVG");
		}
		if (detected.ext === "svg") {
			validateSafeSvg(file.data);
		}

		fs.mkdirSync(assetDir, { recursive: true });
		const current = await loadRawConfig();
		const fields = SLOT_FIELDS[safeSlot];
		const newFileName = `${safeSlot}.${detected.ext}`;
		const newFilePath = path.join(assetDir, newFileName);

		if (current[fields.file] && current[fields.file] !== newFileName) {
			safeRemoveFile(assetDir, current[fields.file]);
		}
		fs.writeFileSync(newFilePath, file.data);

		const next = {
			...current,
			[fields.file]: newFileName,
			[fields.mime]: detected.mime,
			[fields.updatedAt]: String(Date.now()),
		};
		await saveRawConfig(next);
		return toPublicPayload(next);
	};

	const deleteAsset = async (access, slot) => {
		await access.can("settings:update");
		const safeSlot = validateSlot(slot);
		const current = await loadRawConfig();
		const fields = SLOT_FIELDS[safeSlot];
		safeRemoveFile(assetDir, current[fields.file]);

		const next = {
			...current,
			[fields.file]: "",
			[fields.mime]: "",
			[fields.updatedAt]: "",
		};
		await saveRawConfig(next);
		return toPublicPayload(next);
	};

	const resetConfig = async (access) => {
		await access.can("settings:update");
		const current = await loadRawConfig();
		safeRemoveFile(assetDir, current.logo_file);
		safeRemoveFile(assetDir, current.login_logo_file);
		const next = { ...DEFAULT_BRANDING };
		await saveRawConfig(next);
		return toPublicPayload(next);
	};

	return {
		ensureTable,
		getPublicConfig,
		getAsset,
		updateConfig,
		uploadAsset,
		deleteAsset,
		resetConfig,
	};
};

const brandingService = createBrandingService({
	getDb: async () => (await import("../db.js")).default(),
});

export {
	ALLOWED_LOCALES,
	ALLOWED_SLOTS,
	DEFAULT_ASSET_DIR,
	DEFAULT_BRANDING,
	MAX_UPLOAD_BYTES,
	TABLE_NAME,
	createBrandingService,
	detectImageType,
	sanitizeConfig,
	toPublicPayload,
	validateSafeSvg,
};
export default brandingService;
