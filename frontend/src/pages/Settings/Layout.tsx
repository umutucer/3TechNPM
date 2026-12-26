import { useState } from "react";
import { T } from "src/locale";
// [3TECH-CUSTOM] Backup, Alerts & Branding settings tabs
import { AlertsSettingsPanel } from "src/custom/AlertsSettingsPanel";
import { BackupSettingsPanel } from "src/custom/BackupSettingsPanel";
import { BrandingSettingsPanel } from "src/custom/BrandingSettingsPanel";
import { ct } from "src/custom/i18n";
import DefaultSite from "./DefaultSite";

export default function Layout() {
	const [activeTab, setActiveTab] = useState<"default-site" | "branding" | "backup" | "alerts">("default-site");
	// Taken from https://preview.tabler.io/settings.html
	// Refer to that when updating this content

	return (
		<div className="card mt-4">
			<div className="card-status-top bg-teal" />
			<div className="card-table">
				<div className="card-header">
					<div className="row w-full">
						<h2 className="mt-1 mb-0">
							<T id="settings" />
						</h2>
					</div>
				</div>
				<div className="row g-0">
					<div className="col-12 col-md-3 border-end">
						<div className="card-body mt-0 pt-0">
							<div className="list-group list-group-transparent">
								<a
									href="#"
									className={`list-group-item list-group-item-action d-flex align-items-center ${activeTab === "default-site" ? "active" : ""}`}
									onClick={(e) => {
										e.preventDefault();
										setActiveTab("default-site");
									}}
								>
									<T id="settings.default-site" />
								</a>
								<a
									href="#"
									className={`list-group-item list-group-item-action d-flex align-items-center ${activeTab === "branding" ? "active" : ""}`}
									onClick={(e) => {
										e.preventDefault();
										setActiveTab("branding");
									}}
								>
									{ct("settings.branding")}
								</a>
								<a
									href="#"
									className={`list-group-item list-group-item-action d-flex align-items-center ${activeTab === "backup" ? "active" : ""}`}
									onClick={(e) => {
										e.preventDefault();
										setActiveTab("backup");
									}}
								>
									{ct("settings.backup")}
								</a>
								<a
									href="#"
									className={`list-group-item list-group-item-action d-flex align-items-center ${activeTab === "alerts" ? "active" : ""}`}
									onClick={(e) => {
										e.preventDefault();
										setActiveTab("alerts");
									}}
								>
									{ct("settings.alerts")}
								</a>
							</div>
						</div>
					</div>
					<div className="col-12 col-md-9 d-flex flex-column">
						{activeTab === "default-site" ? <DefaultSite /> : null}
						{activeTab === "branding" ? <BrandingSettingsPanel /> : null}
						{activeTab === "backup" ? <BackupSettingsPanel /> : null}
						{activeTab === "alerts" ? <AlertsSettingsPanel /> : null}
					</div>
				</div>
			</div>
		</div>
	);
}
