


require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");

const app = express();
app.use(express.json());

app.get("/health", (req, res) => res.json({ ok: true }));
app.use("/api/workflows", require("./routes/workflows"));
app.use("/api/executions", require("./routes/executions"));

app.use((req, res) => res.status(404).json({ error: "route not found" }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("Mongo connected");
    app.listen(process.env.PORT, () =>
      console.log(`Server on ${process.env.PORT}`)
    );
  })
  .catch((err) => console.error("Mongo error:", err.message));


  