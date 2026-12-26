import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { ProxyHost } from "src/api/backend";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColoredIndexBadge } from "./ColoredIndexBadge";
import { ProxyPageTabs } from "./ProxyPageTabs";
import {
	getContrastTextColor,
	getHostPageId,
	matchesIndexFilter,
	matchesProxyHostSearch,
	matchesRedirectionHostSearch,
	matchesStreamSearch,
	type ProxyPage,
	slugifyPageName,
} from "./types";
import { useProxyPageNavigation } from "./useProxyPages";

vi.mock("src/components", () => ({
	Button: ({ children, ...props }: { children: ReactNode } & Record<string, any>) => (
		<button type="button" {...props}>
			{children}
		</button>
	),
	HasPermission: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("./ProxyPagesModal", () => ({
	showProxyPagesModal: vi.fn(),
}));

const pages: ProxyPage[] = [
	{
		id: "default",
		name: "Default",
		slug: "default",
		color: "#74b816",
		sortOrder: 0,
		createdOn: "",
		modifiedOn: "",
	},
	{
		id: "prod",
		name: "Production",
		slug: "production",
		color: "#d63939",
		sortOrder: 1,
		createdOn: "",
		modifiedOn: "",
	},
];

const makeHost = (overrides: Partial<ProxyHost> = {}): ProxyHost => ({
	id: 1,
	createdOn: "",
	modifiedOn: "",
	ownerUserId: 1,
	domainNames: ["app.example.com"],
	forwardScheme: "http",
	forwardHost: "10.0.0.10",
	forwardPort: 8080,
	accessListId: 0,
	certificateId: 0,
	sslForced: false,
	cachingEnabled: false,
	blockExploits: false,
	advancedConfig: "",
	meta: {},
	allowWebsocketUpgrade: false,
	http2Support: false,
	enabled: true,
	hstsEnabled: false,
	hstsSubdomains: false,
	trustForwardedProto: false,
	...overrides,
});

afterEach(() => {
	cleanup();
});

describe("custom proxy page helpers", () => {
	it("slugifies Turkish names cleanly", () => {
		expect(slugifyPageName("İç Ağ / Üretim")).toBe("ic-ag-uretim");
	});

	it("computes readable contrast colors", () => {
		expect(getContrastTextColor("#111111")).toBe("#ffffff");
		expect(getContrastTextColor("#f8f9fa")).toBe("#1e293b");
	});

	it("falls back to the first page for unassigned or deleted page IDs", () => {
		expect(getHostPageId(makeHost({ meta: {} }), pages)).toBe("default");
		expect(getHostPageId(makeHost({ meta: { proxyPageId: "deleted-page" } }), pages)).toBe("default");
		expect(getHostPageId(makeHost({ meta: { proxyPageId: "prod" } }), pages)).toBe("prod");
	});

	it("matches cross-page search across domain, forward host, port, notes, index text, and page name", () => {
		const host = makeHost({
			domainNames: ["api.3tech.local"],
			forwardHost: "192.168.1.50",
			forwardPort: 9443,
			meta: {
				proxyPageId: "prod",
				notes: "Müşteri Billing Servisi",
				proxyIndexes: [{ text: "CRITICAL", color: "#d63939" }],
			},
		});

		expect(matchesProxyHostSearch(host, "api.3tech", pages)).toBe(true);
		expect(matchesProxyHostSearch(host, "192.168.1", pages)).toBe(true);
		expect(matchesProxyHostSearch(host, "9443", pages)).toBe(true);
		expect(matchesProxyHostSearch(host, "billing", pages)).toBe(true);
		expect(matchesProxyHostSearch(host, "critical", pages)).toBe(true);
		expect(matchesProxyHostSearch(host, "production", pages)).toBe(true);
		expect(matchesProxyHostSearch(host, "nonexistent", pages)).toBe(false);
	});

	it("supports multi-index AND/OR filtering", () => {
		const host = makeHost({
			meta: {
				proxyIndexes: [
					{ text: "PROD", color: "#d63939" },
					{ text: "API", color: "#206bc4" },
				],
			},
		});
		expect(matchesIndexFilter(host, ["PROD", "STAGING"], "any")).toBe(true);
		expect(matchesIndexFilter(host, ["PROD", "STAGING"], "all")).toBe(false);
		expect(matchesIndexFilter(host, ["PROD", "API"], "all")).toBe(true);
		expect(matchesIndexFilter(host, [], "all")).toBe(true);
	});

	it("matches cross-page search for redirection hosts and streams", () => {
		expect(
			matchesRedirectionHostSearch(
				{
					domainNames: ["old.example.com"],
					forwardDomainName: "new.example.com",
					meta: { proxyPageId: "prod", notes: "Legacy redirect", proxyIndexes: [{ text: "SEO", color: "#206bc4" }] },
				} as any,
				"seo",
				pages,
			),
		).toBe(true);
		expect(
			matchesStreamSearch(
				{
					incomingPort: 5432,
					forwardingHost: "db.internal",
					forwardingPort: 5432,
					meta: { proxyPageId: "prod", notes: "Postgres tunnel", proxyIndexes: [{ text: "DB", color: "#ae3ec9" }] },
				} as any,
				"postgres",
				pages,
			),
		).toBe(true);
	});
});

describe("useProxyPageNavigation", () => {
	it("defaults to the first page and syncs ?page=<slug> into the URL", async () => {
		const wrapper = ({ children }: { children: ReactNode }) => (
			<MemoryRouter initialEntries={["/nginx/proxy"]}>{children}</MemoryRouter>
		);

		const { result } = renderHook(
			() => ({
				nav: useProxyPageNavigation(pages),
				location: useLocation(),
			}),
			{ wrapper },
		);

		expect(result.current.nav.activePage?.slug).toBe("default");
		await waitFor(() => {
			expect(result.current.location.search).toBe("?page=default");
		});
	});

	it("respects an explicit ?page=<slug> URL parameter and updates on selectPage", async () => {
		const wrapper = ({ children }: { children: ReactNode }) => (
			<MemoryRouter initialEntries={["/nginx/proxy?page=production"]}>{children}</MemoryRouter>
		);

		const { result } = renderHook(
			() => ({
				nav: useProxyPageNavigation(pages),
				location: useLocation(),
			}),
			{ wrapper },
		);

		expect(result.current.nav.activePage?.id).toBe("prod");
		result.current.nav.selectPage(pages[0]);

		await waitFor(() => {
			expect(result.current.location.search).toBe("?page=default");
			expect(result.current.nav.activePage?.id).toBe("default");
		});
	});
});

describe("ColoredIndexBadge and ProxyPageTabs", () => {
	it("renders a clickable colored index badge and handles clicks", () => {
		const onClick = vi.fn();
		render(<ColoredIndexBadge text="PROD" color="#d63939" onClick={onClick} />);
		const badge = screen.getByRole("button", { name: "PROD" });
		expect(badge).toBeVisible();
		fireEvent.click(badge);
		expect(onClick).toHaveBeenCalledTimes(1);
	});

	it("renders page tabs, host counts, and cross-page search banner", () => {
		const onSelectPage = vi.fn();
		const onClearSearch = vi.fn();
		const onIndexClick = vi.fn();

		render(
			<ProxyPageTabs
				pages={pages}
				activePage={pages[0]}
				pageCounts={{ default: 3, prod: 2 }}
				onSelectPage={onSelectPage}
				searchQuery="prod"
				resultCount={2}
				onClearSearch={onClearSearch}
				availableIndexes={[{ text: "API", color: "#206bc4" }]}
				onIndexClick={onIndexClick}
			/>,
		);

		expect(screen.getByText("Default")).toBeVisible();
		expect(screen.getByText("Production")).toBeVisible();
		expect(screen.getByText(/Searching across all pages/i)).toBeVisible();

		fireEvent.click(screen.getByRole("tab", { name: /Production/ }));
		expect(onClearSearch).toHaveBeenCalledTimes(1);
		expect(onSelectPage).toHaveBeenCalledWith(pages[1]);

		fireEvent.click(screen.getByRole("button", { name: "API" }));
		expect(onIndexClick).toHaveBeenCalledWith("API");
	});
});
