import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UpdateTrigger } from "./UpdateTrigger";

const { mockUseUser, mockGetUpdateStatus, mockTriggerRemoteUpdate } = vi.hoisted(() => ({
	mockUseUser: vi.fn(),
	mockGetUpdateStatus: vi.fn(),
	mockTriggerRemoteUpdate: vi.fn(),
}));

vi.mock("src/hooks", () => ({
	useUser: (...args: unknown[]) => mockUseUser(...args),
}));

vi.mock("./api", () => ({
	getUpdateStatus: () => mockGetUpdateStatus(),
	triggerRemoteUpdate: (version?: string) => mockTriggerRemoteUpdate(version),
}));

function renderWithQuery(ui: ReactNode) {
	const client = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});
	return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
	mockUseUser.mockReset();
	mockGetUpdateStatus.mockReset();
	mockTriggerRemoteUpdate.mockReset();
});

afterEach(() => {
	cleanup();
});

describe("UpdateTrigger", () => {
	it("renders nothing for non-admin users", () => {
		mockUseUser.mockReturnValue({ data: { roles: ["user"] } });
		const { container } = renderWithQuery(<UpdateTrigger latestVersion="v2.18.0" />);
		expect(container).toBeEmptyDOMElement();
		expect(mockGetUpdateStatus).not.toHaveBeenCalled();
	});

	it("renders nothing when webhook update is disabled", async () => {
		mockUseUser.mockReturnValue({ data: { roles: ["admin"] } });
		mockGetUpdateStatus.mockResolvedValue({ enabled: false });

		const { container } = renderWithQuery(<UpdateTrigger latestVersion="v2.18.0" />);
		await waitFor(() => expect(mockGetUpdateStatus).toHaveBeenCalledTimes(1));
		expect(container).toBeEmptyDOMElement();
	});

	it("shows button, confirms, and triggers webhook update for admin when enabled", async () => {
		mockUseUser.mockReturnValue({ data: { roles: ["admin"] } });
		mockGetUpdateStatus.mockResolvedValue({ enabled: true });
		mockTriggerRemoteUpdate.mockResolvedValue({ triggered: true, status: 200 });

		renderWithQuery(<UpdateTrigger latestVersion="v2.18.0" />);

		const button = await screen.findByRole("button", { name: "Update Now" });
		fireEvent.click(button);

		expect(screen.getByText(/v2\.18\.0/)).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

		await waitFor(() => expect(mockTriggerRemoteUpdate).toHaveBeenCalledWith("v2.18.0"));
		expect(await screen.findByText("Update webhook triggered.")).toBeVisible();
	});

	it("displays error message when webhook trigger fails", async () => {
		mockUseUser.mockReturnValue({ data: { roles: ["admin"] } });
		mockGetUpdateStatus.mockResolvedValue({ enabled: true });
		mockTriggerRemoteUpdate.mockRejectedValue(new Error("HTTP 500"));

		renderWithQuery(<UpdateTrigger latestVersion="v2.18.0" />);

		fireEvent.click(await screen.findByRole("button", { name: "Update Now" }));
		fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

		expect(await screen.findByText(/HTTP 500/)).toBeVisible();
	});
});
