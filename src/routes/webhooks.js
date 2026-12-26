


const express = require("express");
const Workflow = require("../models/Workflow");
const { enqueueRun } = require("../queue/queue");
const { webhookIpLimiter, webhookLimiter } = require("../middleware/rateLimits");

const router = express.Router();

// public endpoint: the secret token in the URL is the only protection.
// Both limiters run before any database work.
router.post("/:token", webhookIpLimiter, webhookLimiter, async (req, res, next) => {
  try {
    const wf = await Workflow.findOne({ webhookToken: req.params.token });

    // same answer for "no such token" and "not a webhook workflow",
    // so nobody can probe which tokens exist
    if (!wf || !wf.trigger || wf.trigger.type !== "webhook") {
      return res.status(404).json({ error: "webhook not found" });
    }
    if (!wf.active) {
      return res.status(409).json({ error: "workflow is inactive" });
    }

    // headers are left out on purpose, they can hold secrets
    const triggerData = {
      body: req.body ?? {},
      query: req.query,
      method: req.method,
    };

    const execution = await enqueueRun(wf._id, triggerData, "webhook");
    res.status(202).json({ executionId: execution._id, status: execution.status });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
