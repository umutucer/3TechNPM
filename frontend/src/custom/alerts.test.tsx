import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertsSettingsPanel } from "./AlertsSettingsPanel";

const mockGetAlertConfig = vi.fn().mockResolvedValue({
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
});
const mockDiscoverTelegramChats = vi.fn().mockResolvedValue({
	bot: { id: 42, username: "my3tech_bot", firstName: "3Tech" },
	chats: [
		{ id: "12345", type: "private", title: "Ada", username: "ada" },
		{ id: "-100777", type: "supergroup", title: "Ops Alerts", username: "" },
	],
});
const mockSendTestAlert = vi.fn().mockResolvedValue({
	results: [{ channel: "telegram", ok: true }],
});
const mockUpdateAlertConfig = vi.fn().mockImplementation(async (cfg) => cfg);
const mockRunAlertCheckNow = vi.fn().mockResolvedValue({ findings: [], sent: [] });
const mockGetAlertHistory = vi.fn().mockResolvedValue([
	{
		id: "h1",
		alertKey: "recovered:down:1",
		severity: "recovery",
		title: "Recovered: Upstream Target Unreachable",
		message: "pos.3teknoloji.tr is back up",
		channels: [{ channel: "telegram", ok: true }],
		ok: true,
		createdOn: "2026-12-26T10:00:00.000Z",
	},
]);
const mockClearAlertHistory = vi.fn().mockResolvedValue({ cleared: true });

vi.mock("src/components", () => ({
	Button: ({
		children,
		isLoading: _isLoading,
		type = "button",
		...props
	}: { children: ReactNode; isLoading?: boolean; type?: "button" | "submit" | "reset" } & Record<string, any>) => (
		<button type={type} {...props}>
			{children}
		</button>
	),
	Loading: () => <div>Loading...</div>,
}));

vi.mock("./api", () => ({
	getAlertConfig: () => mockGetAlertConfig(),
	discoverTelegramChats: (token?: string) => mockDiscoverTelegramChats(token),
	sendTestAlert: (overrides?: Record<string, any>) => mockSendTestAlert(overrides),
	updateAlertConfig: (cfg: Record<string, any>) => mockUpdateAlertConfig(cfg),
	runAlertCheckNow: () => mockRunAlertCheckNow(),
	getAlertHistory: () => mockGetAlertHistory(),
	clearAlertHistory: () => mockClearAlertHistory(),
}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("AlertsSettingsPanel Telegram setup", () => {
	it("discovers chats, fills selected Chat ID, and sends test alert with current credentials", async () => {
		render(<AlertsSettingsPanel />);

		const tokenInput = await screen.findByLabelText("Telegram Bot Token");
		const chatInput = screen.getByLabelText("Telegram Chat ID");

		fireEvent.change(tokenInput, { target: { value: "123456:AAH_testToken" } });
		fireEvent.click(screen.getByRole("button", { name: "Find Chats" }));

		await waitFor(() => {
			expect(mockDiscoverTelegramChats).toHaveBeenCalledWith("123456:AAH_testToken");
			expect(screen.getByText(/Bot verified: @my3tech_bot/)).toBeVisible();
		});

		fireEvent.click(screen.getByRole("button", { name: /Ops Alerts/ }));
		expect(chatInput).toHaveValue("-100777");

		fireEvent.click(screen.getByRole("button", { name: "Send Test" }));
		await waitFor(() => {
			expect(mockSendTestAlert).toHaveBeenCalledWith({
				telegramBotToken: "123456:AAH_testToken",
				telegramChatId: "-100777",
				discordWebhookUrl: "",
				genericWebhookUrl: "",
			});
			expect(screen.getByText("telegram: OK")).toBeVisible();
			expect(screen.getByText("Recovered: Upstream Target Unreachable")).toBeVisible();
		});

		fireEvent.click(screen.getByRole("button", { name: "Clear History" }));
		await waitFor(() => {
			expect(mockClearAlertHistory).toHaveBeenCalledTimes(1);
			expect(screen.getByText("Alert history cleared.")).toBeVisible();
		});
	});
});
