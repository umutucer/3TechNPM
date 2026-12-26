import { IconBox, IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { useFormikContext } from "formik";
import { useMemo, useState } from "react";
import { ct } from "./i18n";
import { useDockerTargets } from "./useProxyPages";

interface DockerTargetPickerProps {
	forwardHostField?: string;
	forwardPortField?: string;
	className?: string;
}

export function DockerTargetPicker({
	forwardHostField = "forwardHost",
	forwardPortField = "forwardPort",
	className = "",
}: DockerTargetPickerProps) {
	const { setFieldValue } = useFormikContext<any>();
	const { data: dockerDiscovery } = useDockerTargets({ enabled: true });
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");

	const targets = dockerDiscovery?.targets ?? [];

	const filteredTargets = useMemo(() => {
		const normalized = query.trim().toLowerCase();
		if (!normalized) {
			return targets;
		}
		return targets.filter((target) => {
			if (target.name.toLowerCase().includes(normalized)) {
				return true;
			}
			if (target.ipAddress?.toLowerCase().includes(normalized)) {
				return true;
			}
			if (target.image?.toLowerCase().includes(normalized)) {
				return true;
			}
			return target.ports.some((port) => String(port).includes(normalized));
		});
	}, [query, targets]);

	if (!dockerDiscovery?.available || targets.length === 0) {
		return null;
	}

	const handleSelect = (host: string, port: number) => {
		setFieldValue(forwardHostField, host);
		setFieldValue(forwardPortField, port);
		setOpen(false);
		setQuery("");
	};

	return (
		<div className={className}>
			<button
				type="button"
				className="btn btn-sm btn-outline-secondary proxy-docker-trigger d-inline-flex align-items-center gap-1"
				aria-expanded={open}
				onClick={() => setOpen((prev) => !prev)}
			>
				<IconBox size={14} />
				<span>{ct("docker.pickButton", { count: targets.length })}</span>
				{open ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
			</button>

			{open ? (
				<div className="proxy-docker-picker-panel mt-2">
					<input
						type="search"
						className="form-control form-control-sm mb-2"
						placeholder={ct("docker.searchPlaceholder")}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
					<div className="proxy-docker-list">
						{filteredTargets.length === 0 ? (
							<div className="small text-muted py-2 text-center">{ct("docker.noMatches")}</div>
						) : (
							filteredTargets.map((target) => {
								const host = target.name || target.ipAddress;
								const ports = target.ports.length > 0 ? target.ports : [80];
								return (
									<div key={target.id} className="proxy-docker-row">
										<div className="min-w-0">
											<div className="small fw-medium text-truncate">{target.name}</div>
											{target.ipAddress ? (
												<div className="text-muted font-monospace" style={{ fontSize: "0.7rem" }}>
													{target.ipAddress}
												</div>
											) : null}
										</div>
										<div className="d-flex flex-wrap justify-content-end gap-1 flex-shrink-0">
											{ports.map((port) => (
												<button
													key={`${target.id}-${port}`}
													type="button"
													className="btn btn-sm btn-outline-secondary py-0 px-2 font-monospace"
													title={ct("docker.use", { host, port })}
													onClick={() => handleSelect(host, port)}
												>
													:{port}
												</button>
											))}
										</div>
									</div>
								);
							})
						)}
					</div>
				</div>
			) : null}
		</div>
	);
}
