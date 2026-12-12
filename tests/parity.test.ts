import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { parsePsyflowConfig } from "psyflow-web";
import yaml from "../config/config.yaml?raw";
import { buildSessionPlan, summarizeTrials } from "../src/utils";

const cfg = parsePsyflowConfig(yaml,import.meta.url).task_config;

it("matches the full native schedule", () => {
  const blocks = buildSessionPlan(cfg);
  const rows = blocks.flatMap(b => b.trials);
  expect(rows).toHaveLength(210);
  const tags = rows.map(r=>r.trial_tag).join("|");
  expect(createHash("sha256").update(tags).digest("hex")).toEqual("7bb690ff0d4d07ff595f34aabbc66f82fd5d7d4fd1fc8041fe0ae681ab3db61d");
  for (const row of rows) {
    const left = row.hand_side==="left";
    expect(row.correct_key).toBe(left ? "f" : "j");
    expect(row.orientation_deg).toBe({
      upright:0, inverted:180, medial:left ? 90 : 270, lateral:left ? 270 : 90
    }[row.orientation_label]);
  }
});

it("rejects a duplicate key", () => {
  expect(()=>buildSessionPlan({...cfg,left_key:"j"})).toThrow();
});

it("retains timeout trials in accuracy and excludes them from RT", () => {
  expect(summarizeTrials([{timed_out:true}]).mean_correct_rt_ms).toBe("—");
  expect(summarizeTrials([{timed_out:true},{response_correct:true,response_rt:.4}]))
    .toMatchObject({accuracy:"50.0%",mean_correct_rt_ms:"400 毫秒"});
});
