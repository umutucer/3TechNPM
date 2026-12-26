import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import knex from "knex";
import { createBrandingService, detectImageType, MAX_UPLOAD_BYTES } from "../custom/branding.js";

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "binary");
const ICO_BYTES = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00]);
const SAFE_SVG_BYTES = Buffer.from(
	'<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g"><stop offset="0%" stop-color="#74b816"/></linearGradient></defs><circle cx="32" cy="32" r="28" fill="url(#g)"/></svg>',
);
const SCRIPT_SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const ONLOAD_SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><circle r="5"/></svg>');
const FOREIGN_SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>x</div></foreignObject></svg>');
const DOCTYPE_SVG_BYTES = Buffer.from('<!DOCTYPE svg [<!ENTITY xxe "boom">]><svg xmlns="http://www.w3.org/2000/svg">&xxe;</svg>');
const EXT_HREF_SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/a.png"/></svg>');
const EXT_URL_SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(https://evil.example/x)"/></svg>');
const JS_HREF_SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><a xlink:href="javascript:alert(1)"><rect/></a></svg>');

const makeAccess = (allowed = []) => ({
	can: async (perm) => {
		if (!allowed.includes(perm)) {
			const err = new Error(`Permission Denied: ${perm}`);
			err.status = 403;
			throw err;
		}
		return {};
	},
});

describe("custom branding service", () => {
	let db;
	let tmpDir;
	let service;

	beforeEach(async () => {
		db = knex({
			client: "better-sqlite3",
			connection: { filename: ":memory:" },
			useNullAsDefault: true,
		});
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "3tech-branding-test-"));
		service = createBrandingService({ getDb: async () => db, assetDir: tmpDir });
	});

	afterEach(async () => {
		await db.destroy();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it("returns default public branding config before customization", async () => {
		const cfg = await service.getPublicConfig();
		assert.equal(cfg.app_title, "3TechNginx");
		assert.equal(cfg.footer_text, "3TechNginx");
		assert.equal(cfg.default_locale, "tr");
		assert.equal(cfg.has_custom_logo, false);
		assert.equal(cfg.logo_url, "");
		assert.equal(cfg.has_custom_login_logo, false);
		assert.equal(cfg.login_logo_url, "");
	});

	it("updates config for admins, validates locale, and blocks non-admins", async () => {
		const admin = makeAccess(["settings:update"]);
		const user = makeAccess([]);

		const updated = await service.updateConfig(admin, {
			app_title: "Acme Proxy",
			footer_text: "Acme Corp © 2026",
			default_locale: "en",
		});
		assert.equal(updated.app_title, "Acme Proxy");
		assert.equal(updated.footer_text, "Acme Corp © 2026");
		assert.equal(updated.default_locale, "en");

		await assert.rejects(
			() => service.updateConfig(admin, { default_locale: "xx-INVALID" }),
			/Unsupported default locale/,
		);
		await assert.rejects(
			() => service.updateConfig(user, { app_title: "Hacked" }),
			/Permission Denied/,
		);
	});

	it("detects allowed image magic bytes including SVG and rejects arbitrary data", () => {
		assert.deepEqual(detectImageType(PNG_BYTES), { ext: "png", mime: "image/png" });
		assert.deepEqual(detectImageType(JPEG_BYTES), { ext: "jpg", mime: "image/jpeg" });
		assert.deepEqual(detectImageType(WEBP_BYTES), { ext: "webp", mime: "image/webp" });
		assert.deepEqual(detectImageType(ICO_BYTES), { ext: "ico", mime: "image/x-icon" });
		assert.deepEqual(detectImageType(SAFE_SVG_BYTES), { ext: "svg", mime: "image/svg+xml" });
		assert.equal(detectImageType(Buffer.from("<html>")), null);
	});

	it("uploads safe SVG logos and rejects unsafe SVG payloads", async () => {
		const admin = makeAccess(["settings:update"]);

		for (const payload of [
			SCRIPT_SVG_BYTES,
			ONLOAD_SVG_BYTES,
			FOREIGN_SVG_BYTES,
			EXT_HREF_SVG_BYTES,
			EXT_URL_SVG_BYTES,
			JS_HREF_SVG_BYTES,
		]) {
			await assert.rejects(() => service.uploadAsset(admin, "logo", { data: payload }), /Unsafe SVG/);
		}
		await assert.rejects(
			() => service.uploadAsset(admin, "logo", { data: DOCTYPE_SVG_BYTES }),
			/Unsafe SVG|Unsupported image format/,
		);
		await assert.rejects(
			() => service.uploadAsset(admin, "logo", { data: Buffer.from('<svg><!DOCTYPE x></svg>') }),
			/Unsafe SVG/,
		);

		// Upload PNG first, then replace with safe SVG -> old PNG removed
		const afterPng = await service.uploadAsset(admin, "logo", { data: PNG_BYTES });
		assert.equal(afterPng.has_custom_logo, true);
		const oldPngPath = (await service.getAsset("logo")).filePath;

		const afterSvg = await service.uploadAsset(admin, "logo", { data: SAFE_SVG_BYTES });
		assert.equal(afterSvg.has_custom_logo, true);
		assert.equal(fs.existsSync(oldPngPath), false);
		const svgAsset = await service.getAsset("logo");
		assert.equal(svgAsset.mime, "image/svg+xml");
		assert.equal(svgAsset.filePath.endsWith("logo.svg"), true);
	});

	it("uploads, replaces, serves, deletes, and resets branding assets safely", async () => {
		const admin = makeAccess(["settings:update"]);

		// Reject arbitrary HTML, oversized, and path-traversal slots
		await assert.rejects(
			() => service.uploadAsset(admin, "logo", { data: Buffer.from("<html>not-an-image</html>") }),
			/Unsupported image format/,
		);
		await assert.rejects(
			() => service.uploadAsset(admin, "logo", { data: Buffer.concat([PNG_BYTES, Buffer.alloc(MAX_UPLOAD_BYTES)]) }),
			/512 KB/,
		);
		await assert.rejects(
			() => service.uploadAsset(admin, "../evil", { data: PNG_BYTES }),
			/Invalid branding asset slot/,
		);

		// Upload PNG to logo slot
		const afterPng = await service.uploadAsset(admin, "logo", { data: PNG_BYTES });
		assert.equal(afterPng.has_custom_logo, true);
		assert.match(afterPng.logo_url, /^\/api\/custom\/branding\/asset\/logo\?v=/);

		const pngAsset = await service.getAsset("logo");
		assert.equal(pngAsset.mime, "image/png");
		assert.equal(fs.existsSync(pngAsset.filePath), true);

		// Replace PNG with JPEG -> old PNG file is removed
		const oldPngPath = pngAsset.filePath;
		await service.uploadAsset(admin, "logo", { data: JPEG_BYTES });
		assert.equal(fs.existsSync(oldPngPath), false);
		const jpgAsset = await service.getAsset("logo");
		assert.equal(jpgAsset.mime, "image/jpeg");

		// Upload login-logo and delete logo
		await service.uploadAsset(admin, "login-logo", { data: WEBP_BYTES });
		const afterDelete = await service.deleteAsset(admin, "logo");
		assert.equal(afterDelete.has_custom_logo, false);
		assert.equal(afterDelete.has_custom_login_logo, true);
		assert.equal(await service.getAsset("logo"), null);

		// Reset restores defaults and cleans up login-logo file
		const loginAsset = await service.getAsset("login-logo");
		const afterReset = await service.resetConfig(admin);
		assert.equal(afterReset.app_title, "3TechNginx");
		assert.equal(afterReset.has_custom_login_logo, false);
		assert.equal(fs.existsSync(loginAsset.filePath), false);
	});
});
