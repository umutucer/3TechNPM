import { useFormikContext } from "formik";
import { ct } from "./i18n";
import { isPresetEnabled, NGINX_PRESETS, togglePresetInConfig } from "./nginxPresets";

export function NginxPresetsPicker() {
	const { values, setFieldValue } = useFormikContext<any>();
	const currentConfig = typeof values?.advancedConfig === "string" ? values.advancedConfig : "";

	return (
		<div className="mb-3">
			<div className="form-label mb-1">{ct("presets.title")}</div>
			<div className="d-flex flex-wrap gap-2 mb-1">
				{NGINX_PRESETS.map((preset) => {
					const active = isPresetEnabled(currentConfig, preset.id);
					return (
						<button
							key={preset.id}
							type="button"
							title={preset.description}
							aria-pressed={active}
							className={`btn btn-sm ${active ? "btn-lime" : "btn-outline-secondary"}`}
							onClick={() => setFieldValue("advancedConfig", togglePresetInConfig(currentConfig, preset))}
						>
							{preset.label}
						</button>
					);
				})}
			</div>
			<div className="form-hint">{ct("presets.help")}</div>
		</div>
	);
}
