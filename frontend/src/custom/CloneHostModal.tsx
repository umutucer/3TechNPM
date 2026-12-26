import { useQueryClient } from "@tanstack/react-query";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { type FormEvent, useState } from "react";
import { Alert } from "react-bootstrap";
import Modal from "react-bootstrap/Modal";
import type { ProxyHost } from "src/api/backend";
import { Button } from "src/components";
import { cloneProxyHost } from "./api";
import { ct } from "./i18n";
import { getHostPageId, type ProxyPage } from "./types";

interface Props extends InnerModalProps {
	host: ProxyHost;
	pages: ProxyPage[];
}

const showCloneHostModal = (host: ProxyHost, pages: ProxyPage[]) => {
	EasyModal.show(CloneHostModal, { host, pages } as any);
};

const CloneHostModal = EasyModal.create(({ host, pages, visible, remove }: Props) => {
	const queryClient = useQueryClient();
	const [domainsInput, setDomainsInput] = useState("");
	const [pageId, setPageId] = useState(() => getHostPageId(host, pages));
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		const domainNames = domainsInput
			.split(/[\s,]+/)
			.map((d) => d.trim())
			.filter(Boolean);
		if (domainNames.length === 0) {
			setErrorMsg("At least one domain name is required");
			return;
		}
		setIsSubmitting(true);
		setErrorMsg(null);
		try {
			await cloneProxyHost(host.id, { domainNames, pageId });
			queryClient.invalidateQueries({ queryKey: ["proxy-hosts"] });
			queryClient.invalidateQueries({ queryKey: ["custom-proxy-health"] });
			remove();
		} catch (err: any) {
			setErrorMsg(err?.message || "Clone failed");
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<Modal show={visible} onHide={remove} centered>
			<form onSubmit={handleSubmit}>
				<Modal.Header closeButton>
					<Modal.Title>{ct("host.cloneTitle")}</Modal.Title>
				</Modal.Header>
				<Modal.Body>
					{errorMsg ? <Alert variant="danger">{errorMsg}</Alert> : null}
					<div className="mb-3 small text-muted">
						Source: <strong>{host.domainNames?.join(", ")}</strong> ({host.forwardScheme}://
						{host.forwardHost}:{host.forwardPort})
					</div>
					<div className="mb-3">
						<label className="form-label" htmlFor="clone-domains">
							{ct("host.cloneDomains")}
						</label>
						<input
							id="clone-domains"
							type="text"
							className="form-control"
							value={domainsInput}
							placeholder={ct("host.cloneDomainsPlaceholder")}
							required
							onChange={(e) => setDomainsInput(e.target.value)}
						/>
					</div>
					{pages.length > 0 ? (
						<div className="mb-0">
							<label className="form-label" htmlFor="clone-page">
								{ct("pages.selectLabel")}
							</label>
							<select
								id="clone-page"
								className="form-select"
								value={pageId}
								onChange={(e) => setPageId(e.target.value)}
							>
								{pages.map((p) => (
									<option key={p.id} value={p.id}>
										{p.name}
									</option>
								))}
							</select>
						</div>
					) : null}
				</Modal.Body>
				<Modal.Footer>
					<Button type="button" onClick={remove} disabled={isSubmitting}>
						{ct("pages.cancel")}
					</Button>
					<Button type="submit" className="btn-lime" isLoading={isSubmitting} disabled={isSubmitting}>
						{ct("host.cloneSubmit")}
					</Button>
				</Modal.Footer>
			</form>
		</Modal>
	);
});

export { showCloneHostModal };
