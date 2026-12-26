import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useLocaleState } from "src/context";
import { changeLocale, getLocale } from "src/locale";
import { getBrandingConfig } from "./api";
import { type BrandingConfig, DEFAULT_BRANDING } from "./types";

export const BRANDING_QUERY_KEY = ["custom", "branding"] as const;
const DEFAULT_LOGO_PATH = "/images/3tech/logo-mark.svg";

export function useBranding() {
	const query = useQuery<BrandingConfig>({
		queryKey: BRANDING_QUERY_KEY,
		queryFn: getBrandingConfig,
		staleTime: 60_000,
		retry: false,
	});

	const branding: BrandingConfig = query.data ? { ...DEFAULT_BRANDING, ...query.data } : DEFAULT_BRANDING;

	return {
		...query,
		branding,
	};
}

export function BrandingSync() {
	const { branding } = useBranding();
	const { setLocale } = useLocaleState();

	useEffect(() => {
		document.title = branding.appTitle || DEFAULT_BRANDING.appTitle;
	}, [branding.appTitle]);

	useEffect(() => {
		const iconHref = branding.logoUrl || DEFAULT_LOGO_PATH;
		let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
		if (!link) {
			link = document.createElement("link");
			link.rel = "icon";
			document.head.appendChild(link);
		}
		if (branding.logoUrl) {
			link.removeAttribute("type");
		} else {
			link.type = "image/svg+xml";
		}
		link.href = iconHref;
	}, [branding.logoUrl]);

	useEffect(() => {
		if (!branding.defaultLocale) {
			return;
		}
		const hasUserPreference = Boolean(window.localStorage.getItem("locale"));
		if (!hasUserPreference && getLocale(false) !== branding.defaultLocale) {
			changeLocale(branding.defaultLocale);
			// Keep locale server-driven until the user explicitly chooses one in the picker
			window.localStorage.removeItem("locale");
			setLocale(branding.defaultLocale);
		}
	}, [branding.defaultLocale, setLocale]);

	return null;
}
