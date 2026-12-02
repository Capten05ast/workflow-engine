


const Workflow = require("../models/Workflow");
const { workflowQueue } = require("../queue/queue");

const schedulerId = (workflowId) => `cron-${workflowId}`;

// makes Redis match the workflow: cron + active means a schedule exists,
// anything else means no schedule
async function syncSchedule(wf) {
  const id = schedulerId(wf._id);
  const isCron = wf.trigger && wf.trigger.type === "cron";

  if (isCron && wf.active) {
    const config = wf.trigger.config || {};
    await workflowQueue.upsertJobScheduler(
      id,
      { pattern: config.pattern, tz: config.tz || "UTC" },
      {
        name: "cron-run",
        data: { workflowId: String(wf._id), triggerData: { source: "cron" } },
      }
    );
  } else {
    await workflowQueue.removeJobScheduler(id);
  }
}

async function removeSchedule(workflowId) {
  await workflowQueue.removeJobScheduler(schedulerId(workflowId));
}

// called when the API starts, so schedules survive a Redis wipe
async function resyncSchedules() {
  const workflows = await Workflow.find({ "trigger.type": "cron", active: true });
  for (const wf of workflows) await syncSchedule(wf);
  console.log(`Cron: synced ${workflows.length} schedule(s)`);
}

module.exports = { schedulerId, syncSchedule, removeSchedule, resyncSchedules };



