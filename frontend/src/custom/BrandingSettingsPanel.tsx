import { IconPhoto, IconRefresh, IconTrash, IconUpload } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import { Alert } from "react-bootstrap";
import { Button } from "src/components";
import { localeOptions } from "src/locale";
import {
	type BrandingAssetSlot,
	deleteBrandingAsset,
	resetBrandingConfig,
	updateBrandingConfig,
	uploadBrandingAsset,
} from "./api";
import { ct } from "./i18n";
import { BRANDING_QUERY_KEY, useBranding } from "./useBranding";

const MAX_LOGO_BYTES = 512 * 1024;
const ALLOWED_MIME_TYPES = new Set([
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/x-icon",
	"image/vnd.microsoft.icon",
	"image/svg+xml",
]);
const DEFAULT_NAV_LOGO = "/images/3tech/logo-mark.svg";
const DEFAULT_LOGIN_LOGO = "/images/3tech/logo-horizontal.svg";

export function BrandingSettingsPanel() {
	const queryClient = useQueryClient();
	const { branding } = useBranding();

	const [appTitle, setAppTitle] = useState(branding.appTitle);
	const [footerText, setFooterText] = useState(branding.footerText);
	const [defaultLocale, setDefaultLocale] = useState(branding.defaultLocale);
	const [busy, setBusy] = useState(false);
	const [uploadingSlot, setUploadingSlot] = useState<BrandingAssetSlot | null>(null);
	const [status, setStatus] = useState<{ type: "success" | "danger"; text: string } | null>(null);

	useEffect(() => {
		setAppTitle(branding.appTitle);
		setFooterText(branding.footerText);
		setDefaultLocale(branding.defaultLocale);
	}, [branding.appTitle, branding.footerText, branding.defaultLocale]);

	const syncCache = (next: any) => {
		queryClient.setQueryData(BRANDING_QUERY_KEY, next);
		queryClient.invalidateQueries({ queryKey: BRANDING_QUERY_KEY });
	};

	const handleSave = async (e: FormEvent) => {
		e.preventDefault();
		setBusy(true);
		setStatus(null);
		try {
			const updated = await updateBrandingConfig({
				appTitle: appTitle.trim(),
				footerText: footerText.trim(),
				defaultLocale,
			});
			syncCache(updated);
			setStatus({ type: "success", text: ct("branding.saved") });
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Save failed" });
		} finally {
			setBusy(false);
		}
	};

	const handleFileUpload = async (slot: BrandingAssetSlot, e: ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) {
			return;
		}
		setStatus(null);
		if (file.size > MAX_LOGO_BYTES) {
			setStatus({ type: "danger", text: ct("branding.fileTooLarge") });
			return;
		}
		if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
			setStatus({ type: "danger", text: ct("branding.invalidType") });
			return;
		}
		setUploadingSlot(slot);
		try {
			const updated = await uploadBrandingAsset(slot, file);
			syncCache(updated);
			setStatus({ type: "success", text: ct("branding.uploaded") });
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Upload failed" });
		} finally {
			setUploadingSlot(null);
		}
	};

	const handleDeleteAsset = async (slot: BrandingAssetSlot) => {
		setUploadingSlot(slot);
		setStatus(null);
		try {
			const updated = await deleteBrandingAsset(slot);
			syncCache(updated);
			setStatus({ type: "success", text: ct("branding.removed") });
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Delete failed" });
		} finally {
			setUploadingSlot(null);
		}
	};

	const handleReset = async () => {
		if (!window.confirm(ct("branding.resetConfirm"))) {
			return;
		}
		setBusy(true);
		setStatus(null);
		try {
			const updated = await resetBrandingConfig();
			syncCache(updated);
			setStatus({ type: "success", text: ct("branding.resetDone") });
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Reset failed" });
		} finally {
			setBusy(false);
		}
	};

	const previewLogoSrc = branding.logoUrl || DEFAULT_NAV_LOGO;
	const previewLoginSrc = branding.loginLogoUrl || DEFAULT_LOGIN_LOGO;

	return (
		<div className="card-body">
			<h3 className="card-title">{ct("branding.title")}</h3>
			<p className="text-muted">{ct("branding.desc")}</p>

			{status ? (
				<Alert variant={status.type} dismissible onClose={() => setStatus(null)}>
					{status.text}
				</Alert>
			) : null}

			<div className="border rounded p-3 mb-4 bg-body-tertiary">
				<div className="small text-uppercase text-muted fw-semibold mb-2">{ct("branding.preview")}</div>
				<div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
					<div className="d-flex align-items-center gap-2">
						<img
							src={previewLogoSrc}
							alt={appTitle || "3TechNginx"}
							width={32}
							height={32}
							style={{ objectFit: "contain" }}
						/>
						<span className="fw-semibold fs-3">{appTitle || "3TechNginx"}</span>
					</div>
					{footerText.trim() ? <span className="small text-muted">{footerText.trim()}</span> : null}
				</div>
			</div>

			<form onSubmit={handleSave} className="mb-4">
				<div className="row g-3">
					<div className="col-12 col-md-4">
						<label className="form-label" htmlFor="brandingAppTitle">
							{ct("branding.appTitle")}
						</label>
						<input
							id="brandingAppTitle"
							type="text"
							className="form-control"
							required
							maxLength={60}
							placeholder={ct("branding.appTitlePlaceholder")}
							value={appTitle}
							onChange={(e) => setAppTitle(e.target.value)}
						/>
					</div>
					<div className="col-12 col-md-4">
						<label className="form-label" htmlFor="brandingFooterText">
							{ct("branding.footerText")}
						</label>
						<input
							id="brandingFooterText"
							type="text"
							className="form-control"
							maxLength={100}
							placeholder={ct("branding.footerTextPlaceholder")}
							value={footerText}
							onChange={(e) => setFooterText(e.target.value)}
						/>
					</div>
					<div className="col-12 col-md-4">
						<label className="form-label" htmlFor="brandingDefaultLocale">
							{ct("branding.defaultLocale")}
						</label>
						<select
							id="brandingDefaultLocale"
							className="form-select"
							value={defaultLocale}
							onChange={(e) => setDefaultLocale(e.target.value)}
						>
							{localeOptions.map(([code, fullCode]) => (
								<option key={String(code)} value={String(code)}>
									{String(code).toUpperCase()} ({String(fullCode)})
								</option>
							))}
						</select>
						<div className="form-hint">{ct("branding.defaultLocaleHint")}</div>
					</div>
				</div>

				<div className="d-flex flex-wrap align-items-center gap-2 mt-3">
					<Button type="submit" className="btn-lime" disabled={busy || !appTitle.trim()} isLoading={busy}>
						{ct("branding.save")}
					</Button>
					<Button
						type="button"
						className="btn-outline-danger ms-auto d-inline-flex align-items-center gap-1"
						disabled={busy || uploadingSlot !== null}
						onClick={handleReset}
					>
						<IconRefresh size={16} />
						<span>{ct("branding.resetButton")}</span>
					</Button>
				</div>
			</form>

			<hr />

			<div className="row g-3">
				<div className="col-12 col-md-6">
					<div className="card h-100">
						<div className="card-body d-flex flex-column">
							<h4 className="card-title d-flex align-items-center gap-2 mb-1">
								<IconPhoto size={18} />
								<span>{ct("branding.logoTitle")}</span>
							</h4>
							<p className="small text-muted mb-3">{ct("branding.logoHint")}</p>
							<div className="border rounded d-flex align-items-center justify-content-center p-3 mb-3 bg-body-tertiary" style={{ minHeight: "88px" }}>
								<img
									src={previewLogoSrc}
									alt={ct("branding.logoTitle")}
									style={{ maxHeight: "48px", maxWidth: "100%", objectFit: "contain" }}
								/>
							</div>
							<div className="d-flex flex-wrap align-items-center gap-2 mt-auto">
								<label className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1 mb-0">
									<IconUpload size={14} />
									<span>{ct("branding.uploadButton")}</span>
									<input
										type="file"
										accept="image/png,image/jpeg,image/webp,image/x-icon,image/svg+xml,.ico,.svg"
										aria-label={ct("branding.logoTitle")}
										className="d-none"
										disabled={uploadingSlot !== null}
										onChange={(e) => handleFileUpload("logo", e)}
									/>
								</label>
								{branding.hasCustomLogo ? (
									<Button
										type="button"
										className="btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
										disabled={uploadingSlot !== null}
										onClick={() => handleDeleteAsset("logo")}
									>
										<IconTrash size={14} />
										<span>{ct("branding.removeButton")}</span>
									</Button>
								) : null}
							</div>
						</div>
					</div>
				</div>

				<div className="col-12 col-md-6">
					<div className="card h-100">
						<div className="card-body d-flex flex-column">
							<h4 className="card-title d-flex align-items-center gap-2 mb-1">
								<IconPhoto size={18} />
								<span>{ct("branding.loginLogoTitle")}</span>
							</h4>
							<p className="small text-muted mb-3">{ct("branding.loginLogoHint")}</p>
							<div className="border rounded d-flex align-items-center justify-content-center p-3 mb-3 bg-body-tertiary" style={{ minHeight: "88px" }}>
								<img
									src={previewLoginSrc}
									alt={ct("branding.loginLogoTitle")}
									style={{ maxHeight: "48px", maxWidth: "100%", objectFit: "contain" }}
								/>
							</div>
							<div className="d-flex flex-wrap align-items-center gap-2 mt-auto">
								<label className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1 mb-0">
									<IconUpload size={14} />
									<span>{ct("branding.uploadButton")}</span>
									<input
										type="file"
										accept="image/png,image/jpeg,image/webp,image/x-icon,image/svg+xml,.ico,.svg"
										aria-label={ct("branding.loginLogoTitle")}
										className="d-none"
										disabled={uploadingSlot !== null}
										onChange={(e) => handleFileUpload("login-logo", e)}
									/>
								</label>
								{branding.hasCustomLoginLogo ? (
									<Button
										type="button"
										className="btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
										disabled={uploadingSlot !== null}
										onClick={() => handleDeleteAsset("login-logo")}
									>
										<IconTrash size={14} />
										<span>{ct("branding.removeButton")}</span>
									</Button>
								) : null}
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
