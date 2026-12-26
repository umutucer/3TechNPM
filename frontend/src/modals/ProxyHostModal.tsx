import { IconSettings } from "@tabler/icons-react";
import cn from "classnames";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { Field, Form } from "formik";
import { type ReactNode, useMemo, useState } from "react";
import { Alert } from "react-bootstrap";
import Modal from "react-bootstrap/Modal";
import {
	AccessField,
	Button,
	DomainNamesField,
	HasPermission,
	Loading,
	LocationsFields,
	NginxConfigField,
	SSLCertificateField,
	SSLOptionsFields,
} from "src/components";
import { FormModal } from "src/components/Form";
import { useProxyHost, useProxyHosts, useSetProxyHost, useUser } from "src/hooks";
// [3TECH-CUSTOM] Proxy host page, colored string index fields, docker picker, modal layout, and nginx presets
import { DockerTargetPicker } from "src/custom/DockerTargetPicker";
import { NginxPresetsPicker } from "src/custom/NginxPresetsPicker";
import { ProxyHostMetaFields } from "src/custom/ProxyHostMetaFields";
import { ct } from "src/custom/i18n";
import "src/custom/ProxyHostModal.css";
import { collectExistingIndexes, getHostIndexes, getHostNotes } from "src/custom/types";
import { useProxyPages } from "src/custom/useProxyPages";
import { T } from "src/locale";
import { MANAGE, PROXY_HOSTS } from "src/modules/Permissions";
import { validateNumber, validateString } from "src/modules/Validations";
import { showObjectSuccess } from "src/notifications";

const showProxyHostModal = (id: number | "new", options?: { defaultPageId?: string }) => {
	EasyModal.show(ProxyHostModal, { id, defaultPageId: options?.defaultPageId } as any);
};

interface Props extends InnerModalProps {
	id: number | "new";
	defaultPageId?: string;
}

const ProxyHostModal = EasyModal.create(({ id, defaultPageId, visible, remove }: Props) => {
	const { data: currentUser, isLoading: userIsLoading, error: userError } = useUser("me");
	const { data, isLoading, error } = useProxyHost(id);
	const { mutate: setProxyHost } = useSetProxyHost();
	// [3TECH-CUSTOM] Load pages and existing hosts (cached) for page select and index suggestions
	const { data: pages = [] } = useProxyPages();
	const { data: allHosts = [] } = useProxyHosts(["owner", "access_list", "certificate"]);
	const existingIndexes = useMemo(() => collectExistingIndexes(allHosts), [allHosts]);
	const [errorMsg, setErrorMsg] = useState<ReactNode | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const isAdmin = currentUser?.roles?.includes("admin");

	const onSubmit = async (values: any, { setSubmitting }: any) => {
		if (isSubmitting) return;
		setIsSubmitting(true);
		setErrorMsg(null);

		const { ...payload } = {
			id: id === "new" ? undefined : id,
			...values,
		};
		payload.locations = (values.locations || []).filter((location: any) => location.path?.trim() !== "");

		// [3TECH-CUSTOM] Persist normalized page assignment and colored string indexes inside meta
		const rawMeta = { ...(values.meta || {}) };
		delete rawMeta.proxy_page_id;
		delete rawMeta.proxy_indexes;
		payload.meta = {
			...rawMeta,
			proxyPageId: rawMeta.proxyPageId || defaultPageId || pages[0]?.id || "default",
			proxyIndexes: getHostIndexes({ meta: rawMeta }),
			notes: typeof rawMeta.notes === "string" ? rawMeta.notes.trim() : "",
		};

		if (!isAdmin) {
			delete payload.advanced_config;
			delete payload.advancedConfig;
			// Location advanced configs are sent as-is. Non-admins can't edit them (the editor is
			// hidden), so each one is still the admin-written value and moves with its location
			// when the path is renamed; the backend matches them by value. Looking them up by
			// path here would silently drop the config from a renamed location.
		}

		setProxyHost(payload, {
			onError: (err: any) => setErrorMsg(<T id={err.message} />),
			onSuccess: () => {
				showObjectSuccess("proxy-host", "saved");
				remove();
			},
			onSettled: () => {
				setIsSubmitting(false);
				setSubmitting(false);
			},
		});
	};

	return (
		<>
			{(isLoading || userIsLoading || ((error || userError) && (!data || !currentUser))) && (
				<Modal show={visible} onHide={remove}>
					{!isLoading && (error || userError) && (
						<Alert variant="danger" className="m-3">
							{error?.message || userError?.message || "Unknown error"}
						</Alert>
					)}
					{(isLoading || userIsLoading) && <Loading noLogo />}
				</Modal>
			)}
			{!isLoading && !userIsLoading && data && currentUser && (
				<FormModal
					show={visible}
					onHide={remove}
					preventHide={isSubmitting}
					size="xl"
					dialogClassName="modal-3tech-proxy"
					initialValues={
						{
							// Details tab
							domainNames: data?.domainNames || [],
							forwardScheme: data?.forwardScheme || "http",
							forwardHost: data?.forwardHost || "",
							forwardPort: data?.forwardPort || undefined,
							accessListId: data?.accessListId || 0,
							cachingEnabled: data?.cachingEnabled || false,
							blockExploits: data?.blockExploits || false,
							allowWebsocketUpgrade: data?.allowWebsocketUpgrade || false,
							// Locations tab
							locations: data?.locations || [],
							// SSL tab
							certificateId: data?.certificateId || 0,
							sslForced: data?.sslForced || false,
							http2Support: data?.http2Support || false,
							hstsEnabled: data?.hstsEnabled || false,
							hstsSubdomains: data?.hstsSubdomains || false,
							trustForwardedProto: data?.trustForwardedProto || false,
							// Advanced tab
							advancedConfig: data?.advancedConfig || "",
							meta: {
								...(data?.meta || {}),
								proxyPageId:
									(data?.meta?.proxyPageId as string | undefined) ||
									(data?.meta?.proxy_page_id as string | undefined) ||
									defaultPageId ||
									pages[0]?.id ||
									"default",
								proxyIndexes: getHostIndexes(data),
								notes: getHostNotes(data),
							},
						} as any
					}
					onSubmit={onSubmit}
				>
					{({ onHide, values }) => (
						<Form>
							<Modal.Header closeButton>
								<Modal.Title className="d-flex align-items-center flex-wrap gap-2">
									<span>
										<T
											id={data?.id ? "object.edit" : "object.add"}
											tData={{ object: "proxy-host" }}
										/>
									</span>
									{data?.id && data?.domainNames?.[0] ? (
										<span className="badge bg-lime-lt text-lime font-monospace fw-normal">
											{data.domainNames[0]}
										</span>
									) : null}
								</Modal.Title>
							</Modal.Header>
							<Modal.Body className="p-0">
								<Alert variant="danger" show={!!errorMsg} onClose={() => setErrorMsg(null)} dismissible>
									{errorMsg}
								</Alert>
								<div className="card m-0 border-0">
									<div className="card-header">
										<ul className="nav nav-tabs card-header-tabs" data-bs-toggle="tabs">
											<li className="nav-item" role="presentation">
												<a
													href="#tab-details"
													className="nav-link active"
													data-bs-toggle="tab"
													aria-selected="true"
													role="tab"
												>
													<T id="column.details" />
												</a>
											</li>
											<li className="nav-item" role="presentation">
												<a
													href="#tab-locations"
													className="nav-link"
													data-bs-toggle="tab"
													aria-selected="false"
													tabIndex={-1}
													role="tab"
												>
													<span>
														<T id="column.custom-locations" />
													</span>
													{values.locations?.length > 0 ? (
														<span className="badge bg-secondary-lt ms-2">
															{values.locations.length}
														</span>
													) : null}
												</a>
											</li>
											<li className="nav-item" role="presentation">
												<a
													href="#tab-ssl"
													className="nav-link"
													data-bs-toggle="tab"
													aria-selected="false"
													tabIndex={-1}
													role="tab"
												>
													<span>
														<T id="column.ssl" />
													</span>
													{values.certificateId && values.certificateId !== 0 ? (
														<span
															className="badge bg-lime rounded-pill ms-2 p-1"
															aria-hidden="true"
														/>
													) : null}
												</a>
											</li>
											{isAdmin && (
												<li className="nav-item ms-auto" role="presentation">
													<a
														href="#tab-advanced"
														className="nav-link"
														title={ct("modal.advancedTab")}
														data-bs-toggle="tab"
														aria-selected="false"
														tabIndex={-1}
														role="tab"
													>
														<IconSettings size={16} className="me-1" />
														<span>{ct("modal.advancedTab")}</span>
													</a>
												</li>
											)}
										</ul>
									</div>
									<div className="card-body proxy-modal-tab-body">
										<div className="tab-content">
											<div className="tab-pane active show" id="tab-details" role="tabpanel">
												<div className="row g-3 align-items-stretch">
													<div className="col-12 col-lg-7">
														<div className="proxy-modal-section-title">
															{ct("modal.sectionRouting")}
														</div>
														<DomainNamesField
															isWildcardPermitted
															dnsProviderWildcardSupported
														/>
														<div className="row g-2">
															<div className="col-4 col-sm-3">
																<Field name="forwardScheme">
																	{({ field, form }: any) => (
																		<div className="mb-2">
																			<label
																				className="form-label text-nowrap"
																				htmlFor="forwardScheme"
																			>
																				<T id="host.forward-scheme" />
																			</label>
																			<select
																				id="forwardScheme"
																				className={`form-select ${form.errors.forwardScheme && form.touched.forwardScheme ? "is-invalid" : ""}`}
																				required
																				{...field}
																			>
																				<option value="http">http</option>
																				<option value="https">https</option>
																			</select>
																			{form.errors.forwardScheme ? (
																				<div className="invalid-feedback">
																					{form.errors.forwardScheme &&
																					form.touched.forwardScheme
																						? form.errors.forwardScheme
																						: null}
																				</div>
																			) : null}
																		</div>
																	)}
																</Field>
															</div>
															<div className="col-8 col-sm-6">
																<Field
																	name="forwardHost"
																	validate={validateString(1, 255)}
																>
																	{({ field, form }: any) => (
																		<div className="mb-2">
																			<label
																				className="form-label text-nowrap"
																				htmlFor="forwardHost"
																			>
																				<T id="proxy-host.forward-host" />
																			</label>
																			<input
																				id="forwardHost"
																				type="text"
																				className={`form-control ${form.errors.forwardHost && form.touched.forwardHost ? "is-invalid" : ""}`}
																				required
																				placeholder="example.com"
																				{...field}
																			/>
																			{form.errors.forwardHost ? (
																				<div className="invalid-feedback">
																					{form.errors.forwardHost &&
																					form.touched.forwardHost
																						? form.errors.forwardHost
																						: null}
																				</div>
																			) : null}
																		</div>
																	)}
																</Field>
															</div>
															<div className="col-12 col-sm-3">
																<Field
																	name="forwardPort"
																	validate={validateNumber(1, 65535)}
																>
																	{({ field, form }: any) => (
																		<div className="mb-2">
																			<label
																				className="form-label text-nowrap"
																				htmlFor="forwardPort"
																			>
																				<T id="host.forward-port" />
																			</label>
																			<input
																				id="forwardPort"
																				type="number"
																				min={1}
																				max={65535}
																				className={`form-control ${form.errors.forwardPort && form.touched.forwardPort ? "is-invalid" : ""}`}
																				required
																				placeholder="eg: 8081"
																				{...field}
																			/>
																			{form.errors.forwardPort ? (
																				<div className="invalid-feedback">
																					{form.errors.forwardPort &&
																					form.touched.forwardPort
																						? form.errors.forwardPort
																						: null}
																				</div>
																			) : null}
																		</div>
																	)}
																</Field>
															</div>
														</div>
														<DockerTargetPicker className="mb-3" />
														<AccessField />
														<div className="mt-2">
															<div className="proxy-modal-section-title mb-2">
																{ct("modal.sectionOptions")}
															</div>
															<div className="row g-2">
																<div className="col-12 col-sm-4">
																	<Field name="cachingEnabled" type="checkbox">
																		{({ field }: any) => (
																			<label
																				className={cn("proxy-option-tile", {
																					"is-active": field.checked,
																				})}
																				htmlFor="cachingEnabled"
																			>
																				<span>
																					<T id="host.flags.cache-assets" />
																				</span>
																				<span className="form-check form-check-single form-switch m-0">
																					<input
																						{...field}
																						id="cachingEnabled"
																						className={cn(
																							"form-check-input",
																							{
																								"bg-lime":
																									field.checked,
																							},
																						)}
																						type="checkbox"
																					/>
																				</span>
																			</label>
																		)}
																	</Field>
																</div>
																<div className="col-12 col-sm-4">
																	<Field name="blockExploits" type="checkbox">
																		{({ field }: any) => (
																			<label
																				className={cn("proxy-option-tile", {
																					"is-active": field.checked,
																				})}
																				htmlFor="blockExploits"
																			>
																				<span>
																					<T id="host.flags.block-exploits" />
																				</span>
																				<span className="form-check form-check-single form-switch m-0">
																					<input
																						{...field}
																						id="blockExploits"
																						className={cn(
																							"form-check-input",
																							{
																								"bg-lime":
																									field.checked,
																							},
																						)}
																						type="checkbox"
																					/>
																				</span>
																			</label>
																		)}
																	</Field>
																</div>
																<div className="col-12 col-sm-4">
																	<Field
																		name="allowWebsocketUpgrade"
																		type="checkbox"
																	>
																		{({ field }: any) => (
																			<label
																				className={cn("proxy-option-tile", {
																					"is-active": field.checked,
																				})}
																				htmlFor="allowWebsocketUpgrade"
																			>
																				<span>
																					<T id="host.flags.websockets-upgrade" />
																				</span>
																				<span className="form-check form-check-single form-switch m-0">
																					<input
																						{...field}
																						id="allowWebsocketUpgrade"
																						className={cn(
																							"form-check-input",
																							{
																								"bg-lime":
																									field.checked,
																							},
																						)}
																						type="checkbox"
																					/>
																				</span>
																			</label>
																		)}
																	</Field>
																</div>
															</div>
														</div>
													</div>
													<div className="col-12 col-lg-5">
														<div className="proxy-modal-section-card h-100">
															<div className="proxy-modal-section-title">
																{ct("modal.sectionOrganization")}
															</div>
															<ProxyHostMetaFields
																pages={pages}
																existingIndexes={existingIndexes}
																showDockerPicker={false}
																compact
															/>
														</div>
													</div>
												</div>
											</div>
											<div className="tab-pane" id="tab-locations" role="tabpanel">
												<LocationsFields
													initialValues={data?.locations || []}
													allowAdvanced={!!isAdmin}
												/>
											</div>
											<div className="tab-pane" id="tab-ssl" role="tabpanel">
												<SSLCertificateField
													name="certificateId"
													label="ssl-certificate"
													allowNew
												/>
												<SSLOptionsFields color="bg-lime" forProxyHost={true} />
											</div>
											{isAdmin && (
												<div className="tab-pane" id="tab-advanced" role="tabpanel">
													{/* [3TECH-CUSTOM] 1-click nginx config presets */}
													<NginxPresetsPicker />
													<NginxConfigField />
												</div>
											)}
										</div>
									</div>
								</div>
							</Modal.Body>
							<Modal.Footer>
								<Button data-bs-dismiss="modal" onClick={onHide} disabled={isSubmitting}>
									<T id="cancel" />
								</Button>
								<HasPermission section={PROXY_HOSTS} permission={MANAGE} hideError>
									<Button
										type="submit"
										actionType="primary"
										className="ms-auto bg-lime"
										data-bs-dismiss="modal"
										isLoading={isSubmitting}
										disabled={isSubmitting}
									>
										<T id="save" />
									</Button>
								</HasPermission>
							</Modal.Footer>
						</Form>
					)}
				</FormModal>
			)}
		</>
	);
});

export { showProxyHostModal };
