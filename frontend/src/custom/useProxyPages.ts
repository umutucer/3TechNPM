import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
	createProxyPage,
	deleteProxyPage,
	getProxyPages,
	type ProxyPagePayload,
	reorderProxyPages,
	updateProxyPage,
} from "./api";
import type { ProxyPage } from "./types";

export const PROXY_PAGES_QUERY_KEY = ["custom-proxy-pages"] as const;

export function useProxyPages(options = {}) {
	return useQuery<ProxyPage[], Error>({
		queryKey: PROXY_PAGES_QUERY_KEY,
		queryFn: getProxyPages,
		staleTime: 60 * 1000,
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

	return {
		activePage,
		selectPage,
	};
}
