import { useQuery } from "@tanstack/react-query";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { Alert } from "react-bootstrap";
import Modal from "react-bootstrap/Modal";
import type { ProxyHost } from "src/api/backend";
import { Button, Loading } from "src/components";
import { getProxyHostTrafficDetails } from "./api";
import { ct } from "./i18n";

interface Props extends InnerModalProps {
	host: ProxyHost;
}

const showHostTrafficModal = (host: ProxyHost) => {
	EasyModal.show(HostTrafficModal, { host } as any);
};

const HostTrafficModal = EasyModal.create(({ host, visible, remove }: Props) => {
	const { data, isLoading, error } = useQuery({
		queryKey: ["custom-proxy-traffic-detail", host.id],
		queryFn: () => getProxyHostTrafficDetails(host.id),
	});

	const total = data?.total || 0;
	const pct = (val: number) => (total > 0 ? `${Math.round((val / total) * 100)}%` : "0%");

	return (
		<Modal show={visible} onHide={remove} size="lg" centered>
			<Modal.Header closeButton>
				<Modal.Title>
					{ct("host.trafficTitle")} — {host.domainNames?.[0]}
				</Modal.Title>
			</Modal.Header>
			<Modal.Body>
				{error ? <Alert variant="danger">{(error as Error).message}</Alert> : null}
				{isLoading ? (
					<Loading noLogo />
				) : data ? (
					<>
						<div className="row g-2 mb-3 text-center">
							<div className="col">
								<div className="card card-body py-2">
									<div className="text-muted small">{ct("host.trafficTotal")}</div>
									<div className="h2 mb-0">{data.total}</div>
								</div>
							</div>
							<div className="col">
								<div className="card card-body py-2">
									<div className="text-success small">2xx</div>
									<div className="h2 mb-0 text-success">{data.s2xx}</div>
								</div>
							</div>
							<div className="col">
								<div className="card card-body py-2">
									<div className="text-info small">3xx</div>
									<div className="h2 mb-0 text-info">{data.s3xx}</div>
								</div>
							</div>
							<div className="col">
								<div className="card card-body py-2">
									<div className="text-warning small">4xx</div>
									<div className="h2 mb-0 text-warning">{data.s4xx}</div>
								</div>
							</div>
							<div className="col">
								<div className="card card-body py-2">
									<div className="text-danger small">5xx</div>
									<div className="h2 mb-0 text-danger">{data.s5xx}</div>
								</div>
							</div>
						</div>

						{total > 0 ? (
							<div className="progress mb-4" style={{ height: "10px" }}>
								<div className="progress-bar bg-success" style={{ width: pct(data.s2xx) }} />
								<div className="progress-bar bg-info" style={{ width: pct(data.s3xx) }} />
								<div className="progress-bar bg-warning" style={{ width: pct(data.s4xx) }} />
								<div className="progress-bar bg-danger" style={{ width: pct(data.s5xx) }} />
							</div>
						) : (
							<div className="text-muted small mb-4">{ct("host.trafficEmpty")}</div>
						)}

						<h4 className="mb-2">{ct("host.recentErrors")}</h4>
						{data.recentErrors.length === 0 ? (
							<div className="text-muted small">{ct("host.noErrors")}</div>
						) : (
							<pre className="bg-dark text-light p-2 rounded small mb-0" style={{ maxHeight: "260px" }}>
								{data.recentErrors.join("\n")}
							</pre>
						)}
					</>
				) : null}
			</Modal.Body>
			<Modal.Footer>
				<Button type="button" onClick={remove}>
					{ct("pages.close")}
				</Button>
			</Modal.Footer>
		</Modal>
	);
});

export { showHostTrafficModal };
