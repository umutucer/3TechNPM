import { type FormEvent, useEffect, useState } from "react";
import { Alert } from "react-bootstrap";
import { Button, Loading } from "src/components";
import { getAlertConfig, runAlertCheckNow, sendTestAlert, updateAlertConfig } from "./api";
import { ct } from "./i18n";
import type { AlertConfig } from "./types";

const INITIAL_CONFIG: AlertConfig = {
	enabled: false,
	telegramBotToken: "",
	telegramChatId: "",
	discordWebhookUrl: "",
	genericWebhookUrl: "",
	notifySslExpiringDays: 14,
	notifyHostDown: true,
	notifyNginxError: true,
	notifyNewVersion: true,
	checkIntervalMinutes: 30,
};

export function AlertsSettingsPanel() {
	const [config, setConfig] = useState<AlertConfig>(INITIAL_CONFIG);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState<{ type: "success" | "danger" | "info"; text: string } | null>(null);

	useEffect(() => {
		let cancelled = false;
		getAlertConfig()
			.then((data) => {
				if (!cancelled) {
					setConfig({ ...INITIAL_CONFIG, ...data });
				}
			})
			.catch((err) => {
				if (!cancelled) {
					setStatus({ type: "danger", text: err?.message || "Failed to load alert settings" });
				}
			})
			.finally(() => {
				if (!cancelled) {
					setLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const handleSave = async (e: FormEvent) => {
		e.preventDefault();
		setBusy(true);
		setStatus(null);
		try {
			const saved = await updateAlertConfig(config);
			setConfig({ ...INITIAL_CONFIG, ...saved });
			setStatus({ type: "success", text: ct("alerts.saved") });
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Save failed" });
		} finally {
			setBusy(false);
		}
	};

	const handleTest = async () => {
		setBusy(true);
		setStatus(null);
		try {
			const res = await sendTestAlert();
			const summary = res.results.map((r) => `${r.channel}: ${r.ok ? "OK" : r.error}`).join(" | ");
			const allOk = res.results.every((r) => r.ok);
			setStatus({ type: allOk ? "success" : "danger", text: summary });
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Test failed" });
		} finally {
			setBusy(false);
		}
	};

	const handleRunCheck = async () => {
		setBusy(true);
		setStatus(null);
		try {
			const res = await runAlertCheckNow();
			setStatus({
				type: res.findings.length > 0 ? "info" : "success",
				text: ct("alerts.findings", { count: res.findings.length }),
			});
		} catch (err: any) {
			setStatus({ type: "danger", text: err?.message || "Check failed" });
		} finally {
			setBusy(false);
		}
	};

	if (loading) {
		return <Loading noLogo />;
	}

	return (
		<form className="card-body" onSubmit={handleSave}>
			<h3 className="card-title">{ct("alerts.title")}</h3>
			<p className="text-muted">{ct("alerts.desc")}</p>

			{status ? (
				<Alert variant={status.type} dismissible onClose={() => setStatus(null)}>
					{status.text}
				</Alert>
			) : null}

			<div className="mb-3">
				<label className="form-check form-switch">
					<input
						type="checkbox"
						className="form-check-input"
						checked={config.enabled}
						onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
					/>
					<span className="form-check-label fw-semibold">{ct("alerts.enable")}</span>
				</label>
			</div>

			<div className="row g-3 mb-3">
				<div className="col-md-6">
					<label className="form-label" htmlFor="alert-tg-token">
						{ct("alerts.telegramToken")}
					</label>
					<input
						id="alert-tg-token"
						type="password"
						className="form-control"
						value={config.telegramBotToken}
						onChange={(e) => setConfig({ ...config, telegramBotToken: e.target.value })}
					/>
				</div>
				<div className="col-md-6">
					<label className="form-label" htmlFor="alert-tg-chat">
						{ct("alerts.telegramChat")}
					</label>
					<input
						id="alert-tg-chat"
						type="text"
						className="form-control"
						value={config.telegramChatId}
						onChange={(e) => setConfig({ ...config, telegramChatId: e.target.value })}
					/>
				</div>
				<div className="col-md-6">
					<label className="form-label" htmlFor="alert-discord">
						{ct("alerts.discordWebhook")}
					</label>
					<input
						id="alert-discord"
						type="url"
						className="form-control"
						placeholder="https://discord.com/api/webhooks/..."
						value={config.discordWebhookUrl}
						onChange={(e) => setConfig({ ...config, discordWebhookUrl: e.target.value })}
					/>
				</div>
				<div className="col-md-6">
					<label className="form-label" htmlFor="alert-webhook">
						{ct("alerts.genericWebhook")}
					</label>
					<input
						id="alert-webhook"
						type="url"
						className="form-control"
						placeholder="https://..."
						value={config.genericWebhookUrl}
						onChange={(e) => setConfig({ ...config, genericWebhookUrl: e.target.value })}
					/>
				</div>
				<div className="col-md-6">
					<label className="form-label" htmlFor="alert-ssl-days">
						{ct("alerts.sslDays")}
					</label>
					<input
						id="alert-ssl-days"
						type="number"
						min={0}
						max={90}
						className="form-control"
						value={config.notifySslExpiringDays}
						onChange={(e) =>
							setConfig({ ...config, notifySslExpiringDays: Number.parseInt(e.target.value, 10) || 0 })
						}
					/>
				</div>
				<div className="col-md-6">
					<label className="form-label" htmlFor="alert-interval">
						{ct("alerts.interval")}
					</label>
					<input
						id="alert-interval"
						type="number"
						min={5}
						max={1440}
						className="form-control"
						value={config.checkIntervalMinutes}
						onChange={(e) =>
							setConfig({ ...config, checkIntervalMinutes: Number.parseInt(e.target.value, 10) || 30 })
						}
					/>
				</div>
			</div>

			<div className="mb-4">
				<label className="form-check">
					<input
						type="checkbox"
						className="form-check-input"
						checked={config.notifyHostDown}
						onChange={(e) => setConfig({ ...config, notifyHostDown: e.target.checked })}
					/>
					<span className="form-check-label">{ct("alerts.notifyDown")}</span>
				</label>
				<label className="form-check">
					<input
						type="checkbox"
						className="form-check-input"
						checked={config.notifyNginxError}
						onChange={(e) => setConfig({ ...config, notifyNginxError: e.target.checked })}
					/>
					<span className="form-check-label">{ct("alerts.notifyNginx")}</span>
				</label>
				<label className="form-check">
					<input
						type="checkbox"
						className="form-check-input"
						checked={config.notifyNewVersion}
						onChange={(e) => setConfig({ ...config, notifyNewVersion: e.target.checked })}
					/>
					<span className="form-check-label">{ct("alerts.notifyVersion")}</span>
				</label>
			</div>

			<div className="d-flex flex-wrap gap-2">
				<Button type="submit" className="btn-teal" isLoading={busy} disabled={busy}>
					{ct("alerts.save")}
				</Button>
				<Button type="button" disabled={busy} onClick={handleTest}>
					{ct("alerts.test")}
				</Button>
				<Button type="button" disabled={busy} onClick={handleRunCheck}>
					{ct("alerts.runCheck")}
				</Button>
			</div>
		</form>
	);
}
