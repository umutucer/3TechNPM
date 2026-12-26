import errs from "../lib/error.js";

const WEBHOOK_TIMEOUT_MS = 15000;

/**
 * Validates that a webhook URL is a valid http:// or https:// URL.
 *
 * @param   {string|undefined} rawUrl
 * @returns {string|null}
 */
const parseWebhookUrl = (rawUrl) => {
	if (typeof rawUrl !== "string") {
		return null;
	}
	const trimmed = rawUrl.trim();
	if (!trimmed) {
		return null;
	}
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			return null;
		}
		return parsed.toString();
	} catch {
		return null;
	}
};

/**
 * Creates a remote update trigger service with injectable env/fetch for testability.
 *
 * @param {object}   options
 * @param {Function} options.getEnv
 * @param {Function} options.fetchImpl
 */
const createUpdaterService = ({ getEnv = () => process.env, fetchImpl = globalThis.fetch } = {}) => {
	const getStatus = async (access) => {
		await access.can("settings:update");
		const env = getEnv();
		return {
			enabled: Boolean(parseWebhookUrl(env.UPDATE_WEBHOOK_URL)),
		};
	};

	const trigger = async (access, data = {}) => {
		await access.can("settings:update");
		const env = getEnv();
		const webhookUrl = parseWebhookUrl(env.UPDATE_WEBHOOK_URL);
		if (!webhookUrl) {
			throw new errs.ValidationError("Update webhook is not configured");
		}

		const headers = {
			"Content-Type": "application/json",
		};
		const token = typeof env.UPDATE_WEBHOOK_TOKEN === "string" ? env.UPDATE_WEBHOOK_TOKEN.trim() : "";
		if (token) {
			headers.Authorization = `Bearer ${token}`;
		}

		const requestedVersion =
			typeof data?.requested_version === "string" && data.requested_version.trim()
				? data.requested_version.trim().slice(0, 64)
				: null;

		let response;
		try {
			response = await fetchImpl(webhookUrl, {
				method: "POST",
				headers,
				body: JSON.stringify({
					source: "3tech-npm",
					requested_version: requestedVersion,
				}),
				signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
			});
		} catch (err) {
			throw new errs.ValidationError(`Update webhook request failed: ${err?.message || "network error"}`);
		}

		if (!response?.ok) {
			throw new errs.ValidationError(`Update webhook returned HTTP ${response?.status ?? "error"}`);
		}

		return {
			triggered: true,
			status: response.status,
		};
	};

	return {
		getStatus,
		trigger,
	};
};

const updaterService = createUpdaterService();

export { createUpdaterService, parseWebhookUrl };
export default updaterService;
