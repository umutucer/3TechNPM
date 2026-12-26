import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackupSettingsPanel } from "./BackupSettingsPanel";
import { HostConfigModal } from "./HostConfigModal";
import { LiveLogsModal } from "./LiveLogsModal";

const mockGetBackupSchedule = vi.fn().mockResolvedValue({
	enabled: false,
	intervalHours: 24,
	keepLast: 7,
	sendToTelegram: false,
	lastRunAt: "",
	lastStatus: "",
	lastFile: "",
});
const mockGetBackupFiles = vi.fn().mockResolvedValue([
	{ name: "3tech-backup-20261226-100000.json", size: 2048, createdOn: "2026-12-26T10:00:00.000Z" },
]);
const mockRunScheduledBackupNow = vi.fn().mockResolvedValue({
	file: "3tech-backup-20261226-110000.json",
	size: 2048,
	telegramSent: true,
	telegramError: "",
	schedule: {
		enabled: true,
		intervalHours: 24,
		keepLast: 7,
		sendToTelegram: true,
		lastRunAt: "2026-12-26T11:00:00.000Z",
		lastStatus: "ok",
		lastFile: "3tech-backup-20261226-110000.json",
	},
});
const mockGetHostLiveLogs = vi.fn().mockResolvedValue({
	type: "access",
	filter: "all",
	total: 1,
	lines: ["[26/Dec/2026:10:00:00 +0000] - 502 502 - GET https pos.3teknoloji.tr /api"],
	exists: true,
});
const mockGetHostNginxConfig = vi.fn().mockResolvedValue({
	exists: true,
	path: "/data/nginx/proxy_host/1.conf",
	content: "server { server_name pos.3teknoloji.tr; }",
});
const mockTestNginxConfig = vi.fn().mockResolvedValue({
	ok: true,
	output: "nginx: configuration file /etc/nginx/nginx.conf test is successful",
});

vi.mock("ez-modal-react", () => ({
	default: {
		create: (Comp: any) => Comp,
		show: vi.fn(),
	},
}));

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
	exportBackupJson: vi.fn(),
	importBackupJson: vi.fn(),
	downloadSnapshotZip: vi.fn(),
	getBackupSchedule: () => mockGetBackupSchedule(),
	updateBackupSchedule: vi.fn().mockImplementation(async (p) => p),
	runScheduledBackupNow: () => mockRunScheduledBackupNow(),
	getBackupFiles: () => mockGetBackupFiles(),
	downloadScheduledBackupFile: vi.fn(),
	deleteScheduledBackupFile: vi.fn().mockResolvedValue({ deleted: true }),
	getHostLiveLogs: (id: number, params: any) => mockGetHostLiveLogs(id, params),
	getHostNginxConfig: (id: number) => mockGetHostNginxConfig(id),
	testNginxConfig: () => mockTestNginxConfig(),
}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("ops modals and scheduled backups", () => {
	it("renders scheduled backup controls and runs backup now", async () => {
		const qc = new QueryClient();
		render(
			<QueryClientProvider client={qc}>
				<BackupSettingsPanel />
			</QueryClientProvider>,
		);

		expect(await screen.findByText("3tech-backup-20261226-100000.json")).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Run Backup Now" }));
		await waitFor(() => {
			expect(mockRunScheduledBackupNow).toHaveBeenCalledTimes(1);
			expect(screen.getByText(/Backup created: 3tech-backup-20261226-110000.json/)).toBeVisible();
		});
	});

	it("renders LiveLogsModal and switches filter to 5xx", async () => {
		const ModalComp = LiveLogsModal as any;
		render(
			<ModalComp
				host={{ id: 1, domainNames: ["pos.3teknoloji.tr"] }}
				visible={true}
				remove={vi.fn()}
			/>,
		);

		expect(await screen.findByText(/\/api/)).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "5xx" }));
		await waitFor(() => {
			expect(mockGetHostLiveLogs).toHaveBeenCalledWith(1, {
				type: "access",
				filter: "5xx",
				lines: 200,
				q: "",
			});
		});
	});

	it("renders HostConfigModal and runs nginx -t", async () => {
		const ModalComp = HostConfigModal as any;
		render(
			<ModalComp
				host={{ id: 1, domainNames: ["pos.3teknoloji.tr"] }}
				visible={true}
				remove={vi.fn()}
			/>,
		);

		expect(await screen.findByText(/server_name pos\.3teknoloji\.tr/)).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Run nginx -t" }));
		await waitFor(() => {
			expect(mockTestNginxConfig).toHaveBeenCalledTimes(1);
			expect(screen.getByText("nginx -t passed")).toBeVisible();
		});
	});
});
