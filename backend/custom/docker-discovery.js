import fs from "node:fs";
import http from "node:http";

const DOCKER_SOCKET_PATH = "/var/run/docker.sock";
const REQUEST_TIMEOUT_MS = 3000;

const fetchContainersRaw = (socketPath = DOCKER_SOCKET_PATH) => {
	return new Promise((resolve, reject) => {
		const req = http.request(
			{
				socketPath,
				path: "/containers/json",
				method: "GET",
				timeout: REQUEST_TIMEOUT_MS,
			},
			(res) => {
				let body = "";
				res.setEncoding("utf8");
				res.on("data", (chunk) => {
					body += chunk;
				});
				res.on("end", () => {
					if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
						try {
							resolve(JSON.parse(body));
						} catch (err) {
							reject(err);
						}
					} else {
						reject(new Error(`Docker API returned HTTP ${res.statusCode}`));
					}
				});
			},
		);
		req.on("timeout", () => {
			req.destroy(new Error("Docker API request timed out"));
		});
		req.on("error", reject);
		req.end();
	});
};

const normalizeContainers = (containers = []) => {
	const targets = [];
	for (const c of containers) {
		const names = Array.isArray(c.Names)
			? c.Names.map((n) => String(n).replace(/^\//, "")).filter(Boolean)
			: [];
		const primaryName = names[0] || String(c.Id || "").slice(0, 12);
		const networks = c.NetworkSettings?.Networks || {};
		const networkEntries = Object.entries(networks);
		const ipAddress = networkEntries.map(([, net]) => net?.IPAddress).find(Boolean) || "";
		const ports = Array.isArray(c.Ports)
			? [
					...new Set(
						c.Ports.filter((p) => p?.Type === "tcp" && p?.PrivatePort).map((p) => Number(p.PrivatePort)),
					),
				].sort((a, b) => a - b)
			: [];

		targets.push({
			id: String(c.Id || "").slice(0, 12),
			name: primaryName,
			image: String(c.Image || ""),
			ip_address: ipAddress,
			ports,
		});
	}
	return targets.sort((a, b) => a.name.localeCompare(b.name));
};

const listContainers = async (access) => {
	await access.can("proxy_hosts:create");
	if (!fs.existsSync(DOCKER_SOCKET_PATH)) {
		return { available: false, targets: [] };
	}
	try {
		const raw = await fetchContainersRaw(DOCKER_SOCKET_PATH);
		return {
			available: true,
			targets: normalizeContainers(raw),
		};
	} catch {
		return { available: false, targets: [] };
	}
};

export { DOCKER_SOCKET_PATH, listContainers, normalizeContainers };
export default { listContainers };
