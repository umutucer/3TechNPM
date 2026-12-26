import express from "express";
import errs from "../lib/error.js";
import jwtdecode from "../lib/express/jwt-decode.js";
import { debug, express as logger } from "../logger.js";
import alerts from "./alerts.js";
import backup from "./backup.js";
import branding from "./branding.js";
import dockerDiscovery from "./docker-discovery.js";
import healthcheck from "./healthcheck.js";
import hostOps from "./host-ops.js";
import proxyOps from "./proxy-ops.js";
import proxyPages from "./proxy-pages.js";
import scheduledBackup from "./scheduled-backup.js";
import traffic from "./traffic.js";
import updater from "./updater.js";

const router = express.Router({
	caseSensitive: true,
	strict: true,
	mergeParams: true,
});

const wrap = (handler) => async (req, res, next) => {
	try {
		await handler(req, res);
	} catch (err) {
		debug(logger, `${req.method.toUpperCase()} ${req.path}: ${err}`);
		next(err);
	}
};

/**
 * Proxy Pages
 */
router
	.route("/proxy-pages")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await proxyPages.list(res.locals.access));
		}),
	)
	.post(
		wrap(async (req, res) => {
			res.status(201).send(await proxyPages.create(res.locals.access, req.body));
		}),
	);

router
	.route("/proxy-pages/reorder")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.put(
		wrap(async (req, res) => {
			res.status(200).send(await proxyPages.reorder(res.locals.access, req.body?.ordered_ids));
		}),
	);

router
	.route("/proxy-pages/:page_id")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.put(
		wrap(async (req, res) => {
			res.status(200).send(await proxyPages.update(res.locals.access, req.params.page_id, req.body));
		}),
	)
	.delete(
		wrap(async (req, res) => {
			res.status(200).send(await proxyPages.remove(res.locals.access, req.params.page_id));
		}),
	);

/**
 * Bulk Operations & Host Cloning
 */
router
	.route("/proxy-hosts/bulk")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (req, res) => {
			res.status(200).send(await proxyOps.bulk(res.locals.access, req.body));
		}),
	);

router
	.route("/proxy-hosts/:host_id/clone")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (req, res) => {
			res.status(201).send(await proxyOps.cloneHost(res.locals.access, req.params.host_id, req.body));
		}),
	);

/**
 * Centralized Colored String Indexes
 */
router
	.route("/indexes")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await proxyOps.listIndexes(res.locals.access));
		}),
	)
	.delete(
		wrap(async (req, res) => {
			res.status(200).send(await proxyOps.deleteIndex(res.locals.access, req.body || { text: req.query.text }));
		}),
	);

router
	.route("/indexes/rename")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.put(
		wrap(async (req, res) => {
			res.status(200).send(await proxyOps.renameIndex(res.locals.access, req.body));
		}),
	);

/**
 * Target Health Checks
 */
router
	.route("/health")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (req, res) => {
			const refresh = req.query.refresh === "1" || req.query.refresh === "true";
			res.status(200).send(await healthcheck.checkAll(res.locals.access, { refresh }));
		}),
	);

router
	.route("/health/:host_id")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (req, res) => {
			res.status(200).send(await healthcheck.checkOne(res.locals.access, req.params.host_id));
		}),
	);

/**
 * Host Traffic / Status Code Analytics
 */
router
	.route("/traffic")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await traffic.getSummaryAll(res.locals.access));
		}),
	);

router
	.route("/traffic/:host_id")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (req, res) => {
			res.status(200).send(await traffic.getHostDetails(res.locals.access, req.params.host_id));
		}),
	);

/**
 * Backup Export / Import / Full Snapshot
 */
router
	.route("/backup/export")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			const payload = await backup.exportJson(res.locals.access);
			res.status(200).send(payload);
		}),
	);

router
	.route("/backup/import")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (req, res) => {
			res.status(200).send(await backup.importJson(res.locals.access, req.body));
		}),
	);

router
	.route("/backup/snapshot")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			await backup.streamSnapshotZip(res.locals.access, res);
		}),
	);

/**
 * Scheduled Backups (disk + optional Telegram sendDocument)
 */
router
	.route("/backup/schedule")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await scheduledBackup.getSchedule(res.locals.access));
		}),
	)
	.put(
		wrap(async (req, res) => {
			res.status(200).send(await scheduledBackup.updateSchedule(res.locals.access, req.body));
		}),
	);

router
	.route("/backup/schedule/run")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (_, res) => {
			res.status(200).send(await scheduledBackup.runBackupNow(res.locals.access));
		}),
	);

router
	.route("/backup/files")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await scheduledBackup.listFiles(res.locals.access));
		}),
	);

router
	.route("/backup/files/:name")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (req, res) => {
			const file = await scheduledBackup.getFilePath(res.locals.access, req.params.name);
			if (!file) {
				res.status(404).send({ error: { code: 404, message: "Backup file not found" } });
				return;
			}
			res.set({
				"Content-Type": "application/json",
				"Content-Disposition": `attachment; filename="${file.name}"`,
				"X-Content-Type-Options": "nosniff",
			});
			res.sendFile(file.filePath);
		}),
	)
	.delete(
		wrap(async (req, res) => {
			res.status(200).send(await scheduledBackup.deleteFile(res.locals.access, req.params.name));
		}),
	);

/**
 * Host Maintenance Mode, Live Logs, Nginx .conf Preview & Test
 */
router
	.route("/proxy-hosts/:host_id/maintenance")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (req, res) => {
			res.status(200).send(await hostOps.setMaintenanceMode(res.locals.access, req.params.host_id, req.body));
		}),
	);

router
	.route("/proxy-hosts/:host_id/live-logs")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (req, res) => {
			res.status(200).send(await hostOps.getHostLogs(res.locals.access, req.params.host_id, req.query));
		}),
	);

router
	.route("/proxy-hosts/:host_id/nginx-config")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (req, res) => {
			res.status(200).send(await hostOps.getHostConfig(res.locals.access, req.params.host_id));
		}),
	);

router
	.route("/nginx/test")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (_, res) => {
			res.status(200).send(await hostOps.testNginxConfig(res.locals.access));
		}),
	);

/**
 * Optional Docker Target Discovery
 */
router
	.route("/docker/containers")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await dockerDiscovery.listContainers(res.locals.access));
		}),
	);

/**
 * Alerts & Notifications
 */
router
	.route("/alerts/config")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await alerts.getConfig(res.locals.access));
		}),
	)
	.put(
		wrap(async (req, res) => {
			res.status(200).send(await alerts.updateConfig(res.locals.access, req.body));
		}),
	);

router
	.route("/alerts/test")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (req, res) => {
			res.status(200).send(await alerts.sendTest(res.locals.access, req.body));
		}),
	);

router
	.route("/alerts/telegram/discover")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (req, res) => {
			res.status(200).send(await alerts.discoverTelegramChats(res.locals.access, req.body));
		}),
	);

router
	.route("/alerts/run-check")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (_, res) => {
			res.status(200).send(await alerts.runCheck(res.locals.access, { force: true }));
		}),
	);

router
	.route("/alerts/history")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (req, res) => {
			res.status(200).send(await alerts.getHistory(res.locals.access, { limit: req.query.limit }));
		}),
	)
	.delete(
		wrap(async (_, res) => {
			res.status(200).send(await alerts.clearHistory(res.locals.access));
		}),
	);

/**
 * Remote 1-Click Update Trigger
 */
router
	.route("/update/status")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await updater.getStatus(res.locals.access));
		}),
	);

router
	.route("/update/trigger")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (req, res) => {
			res.status(200).send(await updater.trigger(res.locals.access, req.body));
		}),
	);

/**
 * Dynamic Branding & Custom Logos
 */
router
	.route("/branding")
	.options((_, res) => res.sendStatus(204))
	.get(
		wrap(async (_, res) => {
			res.status(200).send(await branding.getPublicConfig());
		}),
	)
	.put(
		jwtdecode(),
		wrap(async (req, res) => {
			res.status(200).send(await branding.updateConfig(res.locals.access, req.body));
		}),
	);

router
	.route("/branding/reset")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(
		wrap(async (_, res) => {
			res.status(200).send(await branding.resetConfig(res.locals.access));
		}),
	);

router
	.route("/branding/asset/:slot")
	.options((_, res) => res.sendStatus(204))
	.get(
		wrap(async (req, res) => {
			const asset = await branding.getAsset(req.params.slot);
			if (!asset) {
				res.status(404).send({ error: { code: 404, message: "Branding asset not found" } });
				return;
			}
			res.set({
				"Content-Type": asset.mime,
				"X-Content-Type-Options": "nosniff",
				"Content-Security-Policy": "default-src 'none'; sandbox",
				"Cache-Control": "public, max-age=300",
			});
			res.sendFile(asset.filePath);
		}),
	)
	.post(
		jwtdecode(),
		wrap(async (req, res) => {
			const file = req.files?.file;
			if (!file) {
				throw new errs.ValidationError("Missing logo file");
			}
			res.status(200).send(await branding.uploadAsset(res.locals.access, req.params.slot, file));
		}),
	)
	.delete(
		jwtdecode(),
		wrap(async (req, res) => {
			res.status(200).send(await branding.deleteAsset(res.locals.access, req.params.slot));
		}),
	);

export default router;
