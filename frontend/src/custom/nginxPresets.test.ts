import { describe, expect, it } from "vitest";
import { isPresetEnabled, NGINX_PRESETS, togglePresetInConfig } from "./nginxPresets";

describe("nginxPresets", () => {
	it("adds and cleanly removes a preset snippet idempotently", () => {
		const preset = NGINX_PRESETS[0];
		expect(isPresetEnabled("", preset.id)).toBe(false);

		const withPreset = togglePresetInConfig("proxy_read_timeout 60s;", preset);
		expect(isPresetEnabled(withPreset, preset.id)).toBe(true);
		expect(withPreset).toContain("proxy_read_timeout 60s;");
		expect(withPreset).toContain(preset.snippet);

		const removed = togglePresetInConfig(withPreset, preset);
		expect(isPresetEnabled(removed, preset.id)).toBe(false);
		expect(removed).toBe("proxy_read_timeout 60s;");
	});
});
