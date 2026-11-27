


const express = require("express");
const mongoose = require("mongoose");
const Execution = require("../models/Execution");

const router = express.Router();

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "invalid id" });
    }
    const ex = await Execution.findById(req.params.id);
    if (!ex) return res.status(404).json({ error: "execution not found" });
    res.json(ex);
  } catch (err) {
    next(err);
  }
});

module.exports = router;


