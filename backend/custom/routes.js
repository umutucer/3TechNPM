import express from "express";
import jwtdecode from "../lib/express/jwt-decode.js";
import { debug, express as logger } from "../logger.js";
import proxyPages from "./proxy-pages.js";
import updater from "./updater.js";

const router = express.Router({
	caseSensitive: true,
	strict: true,
	mergeParams: true,
});

/**
 * /api/custom/proxy-pages
 */
router
	.route("/proxy-pages")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())
	.get(async (req, res, next) => {
		try {
			const rows = await proxyPages.list(res.locals.access);
			res.status(200).send(rows);
		} catch (err) {
			debug(logger, `${req.method.toUpperCase()} ${req.path}: ${err}`);
			next(err);
		}
	})
	.post(async (req, res, next) => {
		try {
			const row = await proxyPages.create(res.locals.access, req.body);
			res.status(201).send(row);
		} catch (err) {
			debug(logger, `${req.method.toUpperCase()} ${req.path}: ${err}`);
			next(err);
		}
	});

/**
 * /api/custom/proxy-pages/reorder
 * Must stay defined before /proxy-pages/:page_id
 */
router
	.route("/proxy-pages/reorder")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())
	.put(async (req, res, next) => {
		try {
			const rows = await proxyPages.reorder(res.locals.access, req.body?.ordered_ids);
			res.status(200).send(rows);
		} catch (err) {
			debug(logger, `${req.method.toUpperCase()} ${req.path}: ${err}`);
			next(err);
		}
	});

/**
 * /api/custom/proxy-pages/:page_id
 */
router
	.route("/proxy-pages/:page_id")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())
	.put(async (req, res, next) => {
		try {
			const row = await proxyPages.update(res.locals.access, req.params.page_id, req.body);
			res.status(200).send(row);
		} catch (err) {
			debug(logger, `${req.method.toUpperCase()} ${req.path}: ${err}`);
			next(err);
		}
	})
	.delete(async (req, res, next) => {
		try {
			const result = await proxyPages.remove(res.locals.access, req.params.page_id);
			res.status(200).send(result);
		} catch (err) {
			debug(logger, `${req.method.toUpperCase()} ${req.path}: ${err}`);
			next(err);
		}
	});

/**
 * /api/custom/update/status
 */
router
	.route("/update/status")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())
	.get(async (req, res, next) => {
		try {
			const status = await updater.getStatus(res.locals.access);
			res.status(200).send(status);
		} catch (err) {
			debug(logger, `${req.method.toUpperCase()} ${req.path}: ${err}`);
			next(err);
		}
	});

/**
 * /api/custom/update/trigger
 */
router
	.route("/update/trigger")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())
	.post(async (req, res, next) => {
		try {
			const result = await updater.trigger(res.locals.access, req.body);
			res.status(200).send(result);
		} catch (err) {
			debug(logger, `${req.method.toUpperCase()} ${req.path}: ${err}`);
			next(err);
		}
	});

export default router;
