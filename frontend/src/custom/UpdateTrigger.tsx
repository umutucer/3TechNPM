import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useUser } from "src/hooks";
import { getUpdateStatus, triggerRemoteUpdate } from "./api";
import { ct } from "./i18n";

interface UpdateTriggerProps {
	latestVersion: string;
}

export function UpdateTrigger({ latestVersion }: UpdateTriggerProps) {
	const { data: currentUser } = useUser("me");
	const isAdmin = Boolean(currentUser?.roles?.includes("admin"));

	const { data: status } = useQuery({
		queryKey: ["custom-update-status"],
		queryFn: getUpdateStatus,
		enabled: isAdmin,
		staleTime: 5 * 60 * 1000,
		retry: false,
	});

	const [confirming, setConfirming] = useState(false);
	const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

	const triggerMutation = useMutation({
		mutationFn: () => triggerRemoteUpdate(latestVersion),
		onSuccess: () => {
			setConfirming(false);
			setFeedback({ type: "success", text: ct("update.triggered") });
		},
		onError: (err: Error) => {
			setConfirming(false);
			setFeedback({ type: "error", text: ct("update.failed", { error: err?.message || "Unknown error" }) });
		},
	});

	if (!isAdmin || !status?.enabled) {
		return null;
	}

	if (feedback) {
		return (
			<span className={feedback.type === "success" ? "text-success fw-semibold ms-2" : "text-danger ms-2"}>
				{feedback.text}
			</span>
		);
	}

	if (confirming) {
		return (
			<span className="d-inline-flex align-items-center gap-1 ms-2">
				<span className="text-muted small">{ct("update.confirm", { version: latestVersion })}</span>
				<button
					type="button"
					className="btn btn-sm btn-warning py-0 px-2"
					disabled={triggerMutation.isPending}
					onClick={() => triggerMutation.mutate()}
				>
					{triggerMutation.isPending ? ct("update.triggering") : ct("update.confirmYes")}
				</button>
				<button
					type="button"
					className="btn btn-sm btn-ghost-secondary py-0 px-2"
					disabled={triggerMutation.isPending}
					onClick={() => setConfirming(false)}
				>
					{ct("update.confirmCancel")}
				</button>
			</span>
		);
	}

	return (
		<button
			type="button"
			className="btn btn-sm btn-outline-warning py-0 px-2 ms-2"
			onClick={() => setConfirming(true)}
		>
			{ct("update.button")}
		</button>
	);
}
