import { IconBrandTelegram, IconCheck, IconEye, IconEyeOff, IconRefresh, IconSearch, IconTrash } from "@tabler/icons-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Alert } from "react-bootstrap";
import { Button, Loading } from "src/components";
import {
	clearAlertHistory,
	discoverTelegramChats,
	getAlertConfig,
	getAlertHistory,
	runAlertCheckNow,
	sendTestAlert,
	type TelegramDiscoveryResponse,
	updateAlertConfig,
} from "./api";
import { ct } from "./i18n";
import type { AlertConfig, AlertHistoryItem } from "./types";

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
	telegramCommandsEnabled: false,
};

const SEVERITY_BADGE_CLASS: Record<string, string> = {
	recovery: "bg-lime-lt text-lime",
	critical: "bg-red-lt text-red",
	warning: "bg-amber-lt text-amber",
	info: "bg-azure-lt text-azure",
};

export function AlertsSettingsPanel() {
	const [config, setConfig] = useState<AlertConfig>(INITIAL_CONFIG);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);
	const [discovering, setDiscovering] = useState(false);
	const [showToken, setShowToken] = useState(false);
	const [tgDiscovery, setTgDiscovery] = useState<TelegramDiscoveryResponse | null>(null);
	const [history, setHistory] = useState<AlertHistoryItem[]>([]);
	const [historyLoading, setHistoryLoading] = useState(false);
	const [status, setStatus] = useState<{ type: "success" | "danger" | "info"; text: string } | null>(null);

	const loadHistory = useCallback(async () => {
		setHistoryLoading(true);
		try {
			const rows = await getAlertHistory(50);
			setHistory(Array.isArray(rows) ? rows : []);
		} catch {
			// Ignore transient load error
		} finally {
			setHistoryLoading(false);
		}
	}, []);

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
		loadHistory();
		return () => {
			cancelled = true;
		};
	}, [loadHistory]);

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

	const handleDiscoverTelegram = async () => {
		if (!config.telegramBotToken.trim()) {
			setStatus({ type: "danger", text: ct("alerts.telegramTokenRequired") });
			return;
		}
		setDiscovering(true);
		setStatus(null);
		try {
			const res = await discoverTelegramChats(config.telegramBotToken);
			setTgDiscovery(res);
		} catch (err: any) {
			setTgDiscovery(null);
			setStatus({ type: "danger", text: err?.message || "Telegram discovery failed" });
		} finally {
			setDiscovering(false);
		}
	};

	const handleTest = async () => {
		setBusy(true);
		setStatus(null);
		try {
			const res = await sendTestAlert({
				telegramBotToken: config.telegramBotToken,
				telegramChatId: config.telegramChatId,
				discordWebhookUrl: config.discordWebhookUrl,
				genericWebhookUrl: config.genericWebhookUrl,
			});
			const summary = res.results.map((r) => `${r.channel}: ${r.ok ? "OK" : r.error}`).join(" | ");
			const allOk = res.results.every((r) => r.ok);
			setStatus({ type: allOk ? "success" : "danger", text: summary });
			loadHistory();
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
			loadHistory();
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

			<div className="card mb-3">
				<div className="card-body p-3">
					<h4 className="card-title d-flex align-items-center gap-2 mb-1">
						<IconBrandTelegram size={18} className="text-azure" />
						<span>{ct("alerts.telegramSection")}</span>
					</h4>
					<p className="small text-muted mb-3">{ct("alerts.telegramGuide")}</p>
					<div className="row g-3">
						<div className="col-md-6">
							<label className="form-label" htmlFor="alert-tg-token">
								{ct("alerts.telegramToken")}
							</label>
							<div className="input-group">
								<input
									id="alert-tg-token"
									type={showToken ? "text" : "password"}
									className="form-control font-monospace"
									autoComplete="off"
									placeholder={ct("alerts.telegramTokenPlaceholder")}
									value={config.telegramBotToken}
									onChange={(e) => setConfig({ ...config, telegramBotToken: e.target.value })}
								/>
								<button
									type="button"
									className="btn btn-outline-secondary"
									title={showToken ? ct("alerts.telegramHideToken") : ct("alerts.telegramShowToken")}
									aria-label={
										showToken ? ct("alerts.telegramHideToken") : ct("alerts.telegramShowToken")
									}
									onClick={() => setShowToken((prev) => !prev)}
								>
									{showToken ? <IconEyeOff size={16} /> : <IconEye size={16} />}
								</button>
							</div>
						</div>
						<div className="col-md-6">
							<label className="form-label" htmlFor="alert-tg-chat">
								{ct("alerts.telegramChat")}
							</label>
							<div className="input-group">
								<input
									id="alert-tg-chat"
									type="text"
									className="form-control font-monospace"
									placeholder={ct("alerts.telegramChatPlaceholder")}
									value={config.telegramChatId}
									onChange={(e) => setConfig({ ...config, telegramChatId: e.target.value })}
								/>
								<Button
									type="button"
									className="btn-outline-primary d-inline-flex align-items-center gap-1"
									isLoading={discovering}
									disabled={busy || discovering}
									onClick={handleDiscoverTelegram}
								>
									<IconSearch size={15} />
									<span>{ct("alerts.telegramDiscover")}</span>
								</Button>
							</div>
						</div>
					</div>

					{tgDiscovery ? (
						<div className="mt-3 pt-2 border-top">
							<div className="d-flex flex-wrap align-items-center gap-2 mb-2">
								<span className="badge bg-lime-lt text-lime d-inline-flex align-items-center gap-1">
									<IconCheck size={14} />
									{ct("alerts.telegramBotVerified", {
										username: tgDiscovery.bot.username || tgDiscovery.bot.firstName,
									})}
								</span>
							</div>
							{tgDiscovery.chats.length === 0 ? (
								<div className="small text-muted">
									{ct("alerts.telegramNoChats", {
										username: tgDiscovery.bot.username || tgDiscovery.bot.firstName,
									})}
								</div>
							) : (
								<div>
									<div className="small text-muted mb-1">{ct("alerts.telegramPickChat")}</div>
									<div className="d-flex flex-wrap gap-2">
										{tgDiscovery.chats.map((chat) => {
											const isSelected = config.telegramChatId === chat.id;
											return (
												<button
													key={chat.id}
													type="button"
													className={`btn btn-sm d-inline-flex align-items-center gap-2 ${isSelected ? "btn-lime" : "btn-outline-secondary"}`}
													onClick={() => setConfig({ ...config, telegramChatId: chat.id })}
												>
													<span className="fw-medium">{chat.title}</span>
													<span className="badge bg-secondary-lt">{chat.type}</span>
													<span className="font-monospace small">{chat.id}</span>
												</button>
											);
										})}
									</div>
								</div>
							)}
						</div>
					) : null}
					<div className="mt-3 pt-2 border-top">
						<label className="form-check form-switch mb-0">
							<input
								type="checkbox"
								className="form-check-input"
								checked={Boolean(config.telegramCommandsEnabled)}
								onChange={(e) => setConfig({ ...config, telegramCommandsEnabled: e.target.checked })}
							/>
							<span className="form-check-label">{ct("alerts.telegramCommands")}</span>
						</label>
						<div className="small text-muted ms-5">{ct("alerts.telegramCommandsHint")}</div>
					</div>
				</div>
			</div>

			<div className="row g-3 mb-3">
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

			<div className="d-flex flex-wrap gap-2 mb-4">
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

			<div className="card">
				<div className="card-header d-flex align-items-center justify-content-between py-2">
					<h4 className="card-title mb-0">{ct("alerts.historyTitle")}</h4>
					<div className="d-flex gap-2">
						<Button
							type="button"
							className="btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
							disabled={historyLoading}
							onClick={loadHistory}
						>
							<IconRefresh size={14} />
							<span>{ct("alerts.historyRefresh")}</span>
						</Button>
						{history.length > 0 ? (
							<Button
								type="button"
								className="btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
								disabled={historyLoading}
								onClick={async () => {
									await clearAlertHistory();
									setHistory([]);
									setStatus({ type: "success", text: ct("alerts.historyCleared") });
								}}
							>
								<IconTrash size={14} />
								<span>{ct("alerts.historyClear")}</span>
							</Button>
						) : null}
					</div>
				</div>
				{history.length === 0 ? (
					<div className="card-body text-muted small py-3">{ct("alerts.historyEmpty")}</div>
				) : (
					<div className="table-responsive">
						<table className="table table-sm table-vcenter card-table mb-0">
							<thead>
								<tr>
									<th>Seviye</th>
									<th>Başlık / Mesaj</th>
									<th>Kanallar</th>
									<th className="text-nowrap">Tarih</th>
								</tr>
							</thead>
							<tbody>
								{history.map((item) => (
									<tr key={item.id}>
										<td>
											<span
												className={`badge text-uppercase ${SEVERITY_BADGE_CLASS[item.severity] || "bg-secondary-lt"}`}
											>
												{item.severity}
											</span>
										</td>
										<td>
											<div className="fw-medium small">{item.title}</div>
											<div className="text-muted small">{item.message}</div>
										</td>
										<td className="small font-monospace">
											{item.channels.map((ch) => (
												<span
													key={`${item.id}-${ch.channel}`}
													className={`badge me-1 ${ch.ok ? "bg-lime-lt text-lime" : "bg-red-lt text-red"}`}
												>
													{ch.channel}: {ch.ok ? "OK" : ch.error || "ERR"}
												</span>
											))}
										</td>
										<td className="small text-muted text-nowrap">
											{new Date(item.createdOn).toLocaleString()}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</div>
		</form>
	);
}
