


const express = require("express");
const mongoose = require("mongoose");
const Workflow = require("../models/Workflow");
const Execution = require("../models/Execution");
const { runWorkflow } = require("../engine/runWorkflow");
const { validateWorkflow } = require("../engine/validate");

const { enqueueRun } = require("../queue/queue");

const router = express.Router();

const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// only allow these fields from the client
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
    const wf = await Workflow.create(pick(req.body));
    res.status(201).json(wf);
  })
);

router.get(
  "/",
  wrap(async (req, res) => {
    const list = await Workflow.find().sort({ createdAt: -1 });
    res.json(list);
  })
);

router.get(
  "/:id",
  wrap(async (req, res) => {
    const wf = await Workflow.findById(req.params.id);
    if (!wf) return res.status(404).json({ error: "workflow not found" });
    res.json(wf);
  })
);

router.put(
  "/:id",
  wrap(async (req, res) => {
    const errors = validateWorkflow(req.body);
    if (errors.length) return res.status(400).json({ errors });
    const wf = await Workflow.findByIdAndUpdate(req.params.id, pick(req.body), {
      new: true,
      runValidators: true,
    });
    if (!wf) return res.status(404).json({ error: "workflow not found" });
    res.json(wf);
  })
);

router.delete(
  "/:id",
  wrap(async (req, res) => {
    const wf = await Workflow.findByIdAndDelete(req.params.id);
    if (!wf) return res.status(404).json({ error: "workflow not found" });
    await Execution.deleteMany({ workflowId: wf._id });
    res.json({ deleted: true });
  })
);


// manual run: the request body becomes the trigger data.
// The run does not execute here, it is queued for the worker.
router.post(
  "/:id/run",
  wrap(async (req, res) => {
    const wf = await Workflow.findById(req.params.id);
    if (!wf) return res.status(404).json({ error: "workflow not found" });
    const execution = await enqueueRun(wf._id, req.body || {});
    res.status(202).json({ executionId: execution._id, status: execution.status });
  })
);

router.get(
  "/:id/executions",
  wrap(async (req, res) => {
    const list = await Execution.find({ workflowId: req.params.id })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json(list);
  })
);

module.exports = router;