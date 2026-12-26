import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
	createProxyPage,
	deleteProxyPage,
	getDockerContainers,
	getIndexesSummary,
	getProxyHostsHealth,
	getProxyHostsTraffic,
	getProxyPages,
	type ProxyPagePayload,
	reorderProxyPages,
	updateProxyPage,
} from "./api";
import type { IndexMatchMode, ProxyPage } from "./types";

export const PROXY_PAGES_QUERY_KEY = ["custom-proxy-pages"] as const;
export const PROXY_HEALTH_QUERY_KEY = ["custom-proxy-health"] as const;
export const PROXY_TRAFFIC_QUERY_KEY = ["custom-proxy-traffic"] as const;
export const PROXY_INDEXES_QUERY_KEY = ["custom-indexes"] as const;

export function useProxyPages(options = {}) {
	return useQuery<ProxyPage[], Error>({
		queryKey: PROXY_PAGES_QUERY_KEY,
		queryFn: getProxyPages,
		staleTime: 60 * 1000,
		...options,
	});
}

export function useProxyHostsHealth(options = {}) {
	return useQuery({
		queryKey: PROXY_HEALTH_QUERY_KEY,
		queryFn: () => getProxyHostsHealth(false),
		staleTime: 30 * 1000,
		refetchInterval: 60 * 1000,
		...options,
	});
}

export function useProxyHostsTraffic(options = {}) {
	return useQuery({
		queryKey: PROXY_TRAFFIC_QUERY_KEY,
		queryFn: getProxyHostsTraffic,
		staleTime: 60 * 1000,
		...options,
	});
}

export function useIndexesSummary(options = {}) {
	return useQuery({
		queryKey: PROXY_INDEXES_QUERY_KEY,
		queryFn: getIndexesSummary,
		staleTime: 30 * 1000,
		...options,
	});
}

export function useDockerTargets(options = {}) {
	return useQuery({
		queryKey: ["custom-docker-containers"],
		queryFn: getDockerContainers,
		staleTime: 30 * 1000,
		retry: false,
		...options,
	});
}

export function useCreateProxyPage() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (payload: ProxyPagePayload) => createProxyPage(payload),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: PROXY_PAGES_QUERY_KEY });
		},
	});
}

export function useUpdateProxyPage() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, payload }: { id: string; payload: Partial<ProxyPagePayload> }) => updateProxyPage(id, payload),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: PROXY_PAGES_QUERY_KEY });
		},
	});
}

export function useReorderProxyPages() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (orderedIds: string[]) => reorderProxyPages(orderedIds),
		onSuccess: (pages) => {
			queryClient.setQueryData(PROXY_PAGES_QUERY_KEY, pages);
			queryClient.invalidateQueries({ queryKey: PROXY_PAGES_QUERY_KEY });
		},
	});
}

export function useDeleteProxyPage() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => deleteProxyPage(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: PROXY_PAGES_QUERY_KEY });
			queryClient.invalidateQueries({ queryKey: ["proxy-hosts"] });
		},
	});
}

export function useProxyPageNavigation(pages: ProxyPage[]) {
	const [searchParams, setSearchParams] = useSearchParams();
	const rawParam = searchParams.get("page");
	const searchQuery = searchParams.get("q") ?? "";
	const rawIndexes = searchParams.get("indexes") ?? "";
	const rawMatch = searchParams.get("match");
	const indexMatchMode: IndexMatchMode = rawMatch === "all" ? "all" : "any";

	const selectedIndexes = useMemo(
		() =>
			rawIndexes
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean),
		[rawIndexes],
	);

	const activePage = useMemo<ProxyPage | undefined>(() => {
		if (!pages.length) {
			return undefined;
		}
		if (rawParam) {
			const lower = rawParam.toLowerCase();
			const bySlug = pages.find((p) => p.slug.toLowerCase() === lower);
			if (bySlug) {
				return bySlug;
			}
			const byId = pages.find((p) => p.id === rawParam);
			if (byId) {
				return byId;
			}
		}
		return pages[0];
	}, [pages, rawParam]);

	useEffect(() => {
		if (!activePage) {
			return;
		}
		if (rawParam !== activePage.slug) {
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					next.set("page", activePage.slug);
					return next;
				},
				{ replace: true },
			);
		}
	}, [activePage, rawParam, setSearchParams]);

	const selectPage = useCallback(
		(pageOrSlug: ProxyPage | string) => {
			const nextSlug = typeof pageOrSlug === "string" ? pageOrSlug : pageOrSlug.slug;
			setSearchParams((prev) => {
				const next = new URLSearchParams(prev);
				next.set("page", nextSlug);
				return next;
			});
		},
		[setSearchParams],
	);

	const setSearchQuery = useCallback(
		(value: string) => {
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					if (value) {
						next.set("q", value);
					} else {
						next.delete("q");
					}
					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	const toggleIndexFilter = useCallback(
		(text: string) => {
			const target = text.trim();
			if (!target) {
				return;
			}
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					const current = (next.get("indexes") ?? "")
						.split(",")
						.map((s) => s.trim())
						.filter(Boolean);
					const exists = current.some((item) => item.toLowerCase() === target.toLowerCase());
					const updated = exists
						? current.filter((item) => item.toLowerCase() !== target.toLowerCase())
						: [...current, target];
					if (updated.length > 0) {
						next.set("indexes", updated.join(","));
					} else {
						next.delete("indexes");
						next.delete("match");
					}
					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	const setIndexMatchMode = useCallback(
		(mode: IndexMatchMode) => {
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					if (mode === "all") {
						next.set("match", "all");
					} else {
						next.delete("match");
					}
					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	const clearFilters = useCallback(() => {
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams(prev);
				next.delete("q");
				next.delete("indexes");
				next.delete("match");
				return next;
			},
			{ replace: true },
		);
	}, [setSearchParams]);

	return {
		activePage,
		selectPage,
		searchQuery,
		setSearchQuery,
		selectedIndexes,
		toggleIndexFilter,
		indexMatchMode,
		setIndexMatchMode,
		clearFilters,
	};
}
