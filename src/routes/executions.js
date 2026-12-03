


const express = require("express");
const mongoose = require("mongoose");
const Execution = require("../models/Execution");
const Workflow = require("../models/Workflow");
const { requireAuth } = require("../auth/middleware");

const router = express.Router();

router.use(requireAuth);

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "invalid id" });
    }

    const ex = await Execution.findById(req.params.id);
    if (!ex) return res.status(404).json({ error: "execution not found" });

    const owned = await Workflow.exists({ _id: ex.workflowId, userId: req.userId });
    if (!owned) return res.status(404).json({ error: "execution not found" });

    res.json(ex);
  } catch (err) {
    next(err);
  }
});

module.exports = router;


