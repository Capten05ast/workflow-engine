


const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const Workflow = require("../models/Workflow");
const Execution = require("../models/Execution");
const { enqueueRun } = require("../queue/queue");
const { validateWorkflow } = require("../engine/validate");
const { syncSchedule, removeSchedule } = require("../triggers/cron");
const { requireAuth } = require("../auth/middleware");

const router = express.Router();

// every route below needs a logged in user
router.use(requireAuth);

const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// only allow these fields from the client (userId is never one of them)
const pick = (b) =>
  Object.fromEntries(
    Object.entries({
      name: b.name,
      trigger: b.trigger,
      nodes: b.nodes,
      edges: b.edges,
      active: b.active,
    }).filter(([, v]) => v !== undefined)
  );

const newToken = () => crypto.randomBytes(24).toString("hex");

// a workflow only counts as found if it belongs to the logged in user.
// Someone else's workflow looks exactly like one that does not exist.
const findOwned = (req) =>
  Workflow.findOne({ _id: req.params.id, userId: req.userId });

// adds a ready to use webhookUrl to the response when the workflow has one
function present(wf, req) {
  const obj = wf.toObject();
  if (obj.webhookToken) {
    obj.webhookUrl = `${req.protocol}://${req.get("host")}/api/webhooks/${obj.webhookToken}`;
  }
  return obj;
}

router.param("id", (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "invalid id" });
  }
  next();
});

router.post(
  "/",
  wrap(async (req, res) => {
    const errors = validateWorkflow(req.body);
    if (errors.length) return res.status(400).json({ errors });

    const data = pick(req.body);
    data.userId = req.userId;
    if (data.trigger && data.trigger.type === "webhook") {
      data.webhookToken = newToken();
    }

    const wf = await Workflow.create(data);

    // if the schedule cannot be created, do not keep a half made workflow
    try {
      await syncSchedule(wf);
    } catch (err) {
      await Workflow.findByIdAndDelete(wf._id);
      throw err;
    }

    res.status(201).json(present(wf, req));
  })
);

router.get(
  "/",
  wrap(async (req, res) => {
    const list = await Workflow.find({ userId: req.userId }).sort({ createdAt: -1 });
    res.json(list.map((wf) => present(wf, req)));
  })
);

router.get(
  "/:id",
  wrap(async (req, res) => {
    const wf = await findOwned(req);
    if (!wf) return res.status(404).json({ error: "workflow not found" });
    res.json(present(wf, req));
  })
);

router.put(
  "/:id",
  wrap(async (req, res) => {
    const errors = validateWorkflow(req.body);
    if (errors.length) return res.status(400).json({ errors });

    const wf = await findOwned(req);
    if (!wf) return res.status(404).json({ error: "workflow not found" });

    const wasCron = wf.trigger && wf.trigger.type === "cron";
    Object.assign(wf, pick(req.body));

    // keep the same webhook URL while the trigger stays "webhook",
    // remove it when the trigger changes to something else
    const nextType = wf.trigger && wf.trigger.type;
    if (nextType === "webhook") {
      wf.webhookToken = wf.webhookToken || newToken();
    } else {
      wf.webhookToken = undefined;
    }

    await wf.save();
    await syncSchedule(wf, wasCron);

    res.json(present(wf, req));
  })
);

router.delete(
  "/:id",
  wrap(async (req, res) => {
    const wf = await Workflow.findOneAndDelete({
      _id: req.params.id,
      userId: req.userId,
    });
    if (!wf) return res.status(404).json({ error: "workflow not found" });
    if (wf.trigger && wf.trigger.type === "cron") await removeSchedule(wf._id);
    await Execution.deleteMany({ workflowId: wf._id });
    res.json({ deleted: true });
  })
);

// manual run: the request body becomes the trigger data.
// The run does not execute here, it is queued for the worker.
router.post(
  "/:id/run",
  wrap(async (req, res) => {
    const wf = await findOwned(req);
    if (!wf) return res.status(404).json({ error: "workflow not found" });
    // same shape as a webhook call, so {{trigger.body.name}} works in test runs too
    const triggerData = { body: req.body || {}, query: {}, method: "MANUAL" };
    const execution = await enqueueRun(wf._id, triggerData, "manual");
    res.status(202).json({ executionId: execution._id, status: execution.status });
  })
);

router.get(
  "/:id/executions",
  wrap(async (req, res) => {
    const wf = await findOwned(req);
    if (!wf) return res.status(404).json({ error: "workflow not found" });
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const list = await Execution.find({ workflowId: wf._id })
      .sort({ createdAt: -1 })
      .select("-steps.input -steps.output")
      .limit(limit);
    res.json(list);
  })
);

module.exports = router;

