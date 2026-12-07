


const Workflow = require("../models/Workflow");
const { workflowQueue } = require("../queue/queue");
const { guarded } = require("../queue/redis");

const schedulerId = (workflowId) => `cron-${workflowId}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// makes Redis match the workflow: cron + active means a schedule exists.
// wasCron says whether the workflow was a cron one before this change,
// so a switch away from cron removes the old schedule.
async function syncSchedule(wf, wasCron = false) {
  const id = schedulerId(wf._id);
  const isCron = wf.trigger && wf.trigger.type === "cron";

  if (isCron && wf.active) {
    const config = wf.trigger.config || {};
    await guarded(
      workflowQueue.upsertJobScheduler(
        id,
        { pattern: config.pattern, tz: config.tz || "UTC" },
        {
          name: "cron-run",
          data: { workflowId: String(wf._id), triggerData: { source: "cron" } },
        }
      )
    );
  } else if (isCron || wasCron) {
    await guarded(workflowQueue.removeJobScheduler(id));
  }
}

async function removeSchedule(workflowId) {
  await guarded(workflowQueue.removeJobScheduler(schedulerId(workflowId)));
}

// re-creates every active cron schedule (safe to repeat)
async function resyncSchedules() {
  const workflows = await Workflow.find({ "trigger.type": "cron", active: true });
  for (const wf of workflows) await syncSchedule(wf);
  console.log(`Cron: synced ${workflows.length} schedule(s)`);
}

// at startup: keeps trying until Redis answers, so schedules come back by themselves
async function resyncSchedulesWithRetry() {
  while (true) {
    try {
      await resyncSchedules();
      return;
    } catch (err) {
      console.error(`Cron sync failed (${err.message}), retrying in 10s`);
      await sleep(10000);
    }
  }
}

module.exports = {
  schedulerId,
  syncSchedule,
  removeSchedule,
  resyncSchedules,
  resyncSchedulesWithRetry,
};
