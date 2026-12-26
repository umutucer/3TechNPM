import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrandingSettingsPanel } from "./BrandingSettingsPanel";
import { DEFAULT_BRANDING } from "./types";

const mockGetBrandingConfig = vi.fn().mockResolvedValue(DEFAULT_BRANDING);
const mockUpdateBrandingConfig = vi.fn().mockResolvedValue({
	...DEFAULT_BRANDING,
	appTitle: "Acme Proxy",
	footerText: "Acme Ops",
	defaultLocale: "en",
});
const mockUploadBrandingAsset = vi.fn().mockResolvedValue({
	...DEFAULT_BRANDING,
	hasCustomLogo: true,
	logoUrl: "/api/custom/branding/asset/logo?v=123",
});
const mockDeleteBrandingAsset = vi.fn().mockResolvedValue(DEFAULT_BRANDING);
const mockResetBrandingConfig = vi.fn().mockResolvedValue(DEFAULT_BRANDING);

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
}));

vi.mock("./api", () => ({
	getBrandingConfig: () => mockGetBrandingConfig(),
	updateBrandingConfig: (payload: any) => mockUpdateBrandingConfig(payload),
	uploadBrandingAsset: (slot: string, file: File) => mockUploadBrandingAsset(slot, file),
	deleteBrandingAsset: (slot: string) => mockDeleteBrandingAsset(slot),
	resetBrandingConfig: () => mockResetBrandingConfig(),
}));

const renderPanel = () => {
	const qc = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={qc}>
			<BrandingSettingsPanel />
		</QueryClientProvider>,
	);
};

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("BrandingSettingsPanel", () => {
	it("renders defaults and saves updated title, footer, and default locale", async () => {
		renderPanel();

		const titleInput = screen.getByLabelText("Application Title");
		const footerInput = screen.getByLabelText("Footer Brand Text");
		const localeSelect = screen.getByLabelText("Default Language");

		expect(titleInput).toHaveValue("3TechNginx");
		fireEvent.change(titleInput, { target: { value: "Acme Proxy" } });
		fireEvent.change(footerInput, { target: { value: "Acme Ops" } });
		fireEvent.change(localeSelect, { target: { value: "en" } });

		fireEvent.click(screen.getByRole("button", { name: "Save Branding" }));

		await waitFor(() => {
			expect(mockUpdateBrandingConfig).toHaveBeenCalledWith({
				appTitle: "Acme Proxy",
				footerText: "Acme Ops",
				defaultLocale: "en",
			});
			expect(screen.getByText("Branding settings saved.")).toBeVisible();
		});
	});

	it("uploads a PNG logo and resets branding to defaults", async () => {
		const originalConfirm = window.confirm;
		window.confirm = vi.fn().mockReturnValue(true);
		try {
			renderPanel();

			const fileInput = screen.getByLabelText("Navbar & Favicon Logo");
			const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "logo.png", { type: "image/png" });
			fireEvent.change(fileInput, { target: { files: [pngFile] } });

			await waitFor(() => {
				expect(mockUploadBrandingAsset).toHaveBeenCalledWith("logo", pngFile);
				expect(screen.getByText("Logo uploaded successfully.")).toBeVisible();
			});

			fireEvent.click(screen.getByRole("button", { name: "Reset to Defaults" }));
			await waitFor(() => {
				expect(mockResetBrandingConfig).toHaveBeenCalledTimes(1);
				expect(screen.getByText("Branding reset to defaults.")).toBeVisible();
			});
		} finally {
			window.confirm = originalConfirm;
		}
	});

	it("accepts SVG logo uploads", async () => {
		renderPanel();

		const fileInput = screen.getByLabelText("Login & Setup Logo");
		const svgFile = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], "logo.svg", {
			type: "image/svg+xml",
		});
		fireEvent.change(fileInput, { target: { files: [svgFile] } });

		await waitFor(() => {
			expect(mockUploadBrandingAsset).toHaveBeenCalledWith("login-logo", svgFile);
			expect(screen.getByText("Logo uploaded successfully.")).toBeVisible();
		});
	});
});
