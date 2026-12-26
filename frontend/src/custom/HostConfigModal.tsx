import { IconCheck, IconCopy, IconPlayerPlay, IconX } from "@tabler/icons-react";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { useEffect, useState } from "react";
import Modal from "react-bootstrap/Modal";
import type { ProxyHost } from "src/api/backend";
import { Button, Loading } from "src/components";
import { getHostNginxConfig, testNginxConfig } from "./api";
import { ct } from "./i18n";
import type { NginxTestResponse } from "./types";

interface Props extends InnerModalProps {
	host: ProxyHost;
}

export const HostConfigModal = EasyModal.create(({ host, visible, remove }: Props) => {
	const [loading, setLoading] = useState(true);
	const [configPath, setConfigPath] = useState("");
	const [content, setContent] = useState("");
	const [error, setError] = useState("");
	const [copied, setCopied] = useState(false);
	const [testing, setTesting] = useState(false);
	const [testResult, setTestResult] = useState<NginxTestResponse | null>(null);

	useEffect(() => {
		if (!visible) return;
		let cancelled = false;
		setLoading(true);
		setError("");
		setTestResult(null);
		getHostNginxConfig(host.id)
			.then((res) => {
				if (!cancelled) {
					setConfigPath(res.path);
					setContent(res.content || "");
				}
			})
			.catch((err) => {
				if (!cancelled) {
					setError(err?.message || "Failed to load nginx config");
				}
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [visible, host.id]);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(content);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1800);
		} catch {
			// Ignore clipboard failures
		}
	};

	const handleTest = async () => {
		setTesting(true);
		try {
			const res = await testNginxConfig();
			setTestResult(res);
		} catch (err: any) {
			setTestResult({ ok: false, output: err?.message || "Test failed" });
		} finally {
			setTesting(false);
		}
	};

	return (
		<Modal show={visible} onHide={remove} size="xl" scrollable>
			<Modal.Header closeButton>
				<Modal.Title className="d-flex align-items-center gap-2 flex-wrap">
					<span>{ct("ops.nginxConfigTitle")}</span>
					<span className="badge bg-lime-lt text-lime font-monospace fw-normal">
						{host.domainNames?.[0] || `#${host.id}`}
					</span>
				</Modal.Title>
			</Modal.Header>
			<Modal.Body>
				<div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
					<span className="small text-muted font-monospace">{configPath}</span>
					<div className="d-flex gap-2">
						<Button
							type="button"
							className="btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
							disabled={!content}
							onClick={handleCopy}
						>
							{copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
							<span>{copied ? ct("ops.copied") : ct("ops.copy")}</span>
						</Button>
						<Button
							type="button"
							className="btn-sm btn-teal d-inline-flex align-items-center gap-1"
							isLoading={testing}
							disabled={testing}
							onClick={handleTest}
						>
							<IconPlayerPlay size={14} />
							<span>{ct("ops.nginxTest")}</span>
						</Button>
					</div>
				</div>

				{testResult ? (
					<div className={`alert py-2 small mb-3 ${testResult.ok ? "alert-success" : "alert-danger"}`}>
						<div className="fw-semibold d-flex align-items-center gap-1 mb-1">
							{testResult.ok ? <IconCheck size={15} /> : <IconX size={15} />}
							<span>{testResult.ok ? ct("ops.nginxTestOk") : ct("ops.nginxTestFail")}</span>
						</div>
						<pre className="mb-0 small" style={{ whiteSpace: "pre-wrap" }}>
							{testResult.output}
						</pre>
					</div>
				) : null}

				{error ? <div className="alert alert-danger py-2 small">{error}</div> : null}

				{loading ? (
					<Loading noLogo />
				) : (
					<pre
						className="p-3 rounded mb-0"
						style={{
							background: "#0f172a",
							color: "#e2e8f0",
							fontSize: "12px",
							lineHeight: 1.5,
							maxHeight: "60vh",
							overflow: "auto",
						}}
					>
						{content || "# (empty)"}
					</pre>
				)}
			</Modal.Body>
		</Modal>
	);
});

export const showHostConfigModal = (host: ProxyHost) => {
	EasyModal.show(HostConfigModal, { host });
};
