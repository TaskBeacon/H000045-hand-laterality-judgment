import {
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  set_trial_context,
  type CompiledTrial
} from "psyflow-web";

import { runTrial } from "./src/run_trial";
import { buildSessionPlan, summarizeTrials, type BlockPlan } from "./src/utils";

const TASK_ID = "H000045-hand-laterality-judgment";
const TASK_NAME = "Hand Laterality Judgment";
const TASK_DESCRIPTION =
  "Browser companion for the canonical T000045 hand laterality judgment task.";

type TaskSettingsView = TaskSettings & Record<string, unknown>;

async function loadConfig() {
  const configUrl = new URL("./config/config.yaml", import.meta.url);
  const response = await fetch(configUrl);
  if (!response.ok) {
    throw new Error(`Failed to load config: ${response.status} ${response.statusText}`);
  }
  const yamlText = await response.text();
  return parsePsyflowConfig(yamlText, import.meta.url);
}

function continueKey(settings: TaskSettingsView): string {
  return String(settings.continue_key ?? "space").trim().toLowerCase();
}

function createTextTrial(options: {
  stimBank: StimBank;
  settings: TaskSettingsView;
  stimName: string;
  phase: string;
  trialId: string;
  blockId: string;
  conditionId: string;
  taskFactors?: Record<string, unknown>;
  format?: Record<string, unknown>;
}): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: options.trialId,
    block_id: options.blockId,
    trial_index: -1,
    condition: options.conditionId
  });
  const unit = trial.excludeFromReduced()
    .unit(options.stimName)
    .addStim(options.stimBank.get_and_format(options.stimName, options.format ?? {}));
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: options.phase,
    deadline_s: null,
    valid_keys: [continueKey(options.settings)],
    block_id: options.blockId,
    condition_id: options.conditionId,
    task_factors: options.taskFactors ?? {},
    stim_id: options.stimName
  });
  unit.waitAndContinue({ keys: [continueKey(options.settings)], onset_trigger: Number((options.settings.triggers as Record<string, number>)[options.phase+"_onset"]) });
  return trial.build();
}

function createInstructionTrial(stimBank: StimBank, settings: TaskSettingsView): CompiledTrial {
  return createTextTrial({
    stimBank,
    settings,
    stimName: "instruction_text",
    phase: "instruction",
    trialId: "instruction",
    blockId: "instruction",
    conditionId: "instruction",
    taskFactors: {
      phase: "instruction",
      practice_trials: settings.practice_trials ?? 18,
      test_series_count: settings.test_series_count ?? 6,
      test_trials_per_series: settings.test_trials_per_series ?? 32,
      left_key: String(settings.left_key ?? "f").toUpperCase(),
      right_key: String(settings.right_key ?? "j").toUpperCase()
    },
    format: {
      left_key: String(settings.left_key ?? "f").toUpperCase(),
      right_key: String(settings.right_key ?? "j").toUpperCase(),
      practice_trials: settings.practice_trials ?? 18,
      test_series_count: settings.test_series_count ?? 6,
      test_trials_per_series: settings.test_trials_per_series ?? 32
    }
  });
}

function createBreakTrial(
  stimBank: StimBank,
  settings: TaskSettingsView,
  blockPlan: BlockPlan,
  testBlockNum: number,
  totalTestBlocks: number
): CompiledTrial {
  if (blockPlan.block_kind === "practice") {
    return createTextTrial({
      stimBank,
      settings,
      stimName: "practice_break_text",
      phase: "practice_break",
      trialId: "practice_break",
      blockId: blockPlan.block_id,
      conditionId: blockPlan.block_kind,
      taskFactors: {
        phase: "practice_break"
      }
    });
  }

  const trial = new TrialBuilder({
    trial_id: `block_break_${testBlockNum}`,
    block_id: blockPlan.block_id,
    trial_index: -1,
    condition: "test"
  });
  const unit = trial.excludeFromReduced().unit("block_break_text").addStim((_, runtime) => {
    const summary = summarizeTrials(
      runtime.getReducedRows().filter((row) => String(row.block_id ?? "") === blockPlan.block_id)
    );
    return stimBank.get_and_format("block_break_text", {
      block_num: testBlockNum,
      total_blocks: totalTestBlocks,
      accuracy: summary.accuracy,
      mean_rt_ms: summary.mean_correct_rt_ms,
      timeout_count: summary.timeout_count
    });
  });
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: "block_break",
    deadline_s: null,
    valid_keys: [continueKey(settings)],
    block_id: blockPlan.block_id,
    condition_id: "test",
    task_factors: {
      phase: "block_break",
      block_num: testBlockNum,
      total_blocks: totalTestBlocks
    },
    stim_id: "block_break_text"
  });
  unit.waitAndContinue({ keys: [continueKey(settings)], onset_trigger: Number((settings.triggers as Record<string, number>).block_break_onset) });
  return trial.build();
}

function createGoodbyeTrial(stimBank: StimBank, settings: TaskSettingsView): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: "good_bye",
    block_id: "good_bye",
    trial_index: 9999,
    condition: "good_bye"
  });
  const unit = trial.excludeFromReduced().unit("good_bye_text").addStim((_, runtime) => {
    const summary = summarizeTrials(runtime.getReducedRows().filter(row => row.block_kind === "test"));
    return stimBank.get_and_format("good_bye_text", {
      total_trials: summary.n_trials,
      accuracy: summary.accuracy,
      mean_rt_ms: summary.mean_correct_rt_ms,
      timeout_count: summary.timeout_count
    });
  });
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: "good_bye",
    deadline_s: null,
    valid_keys: [continueKey(settings)],
    block_id: "good_bye",
    condition_id: "good_bye",
    task_factors: {
      phase: "good_bye"
    },
    stim_id: "good_bye_text"
  });
  unit.waitAndContinue({ keys: [continueKey(settings)], onset_trigger: Number((settings.triggers as Record<string, number>).good_bye_onset) });
  return trial.build();
}

function buildTrials(settings: TaskSettingsView, stimBank: StimBank): CompiledTrial[] {
  reset_trial_counter();
  const sessionPlan = buildSessionPlan(settings);
  const totalTestBlocks = sessionPlan.filter((block) => block.block_kind === "test").length;
  const trials: CompiledTrial[] = [createInstructionTrial(stimBank, settings)];

  let testBlockNum = 0;
  for (const blockPlan of sessionPlan) {
    if (blockPlan.block_kind === "test") {
      testBlockNum += 1;
    }
    for (const [trialIndex, trialSpec] of blockPlan.trials.entries()) {
      const trial = new TrialBuilder({
        trial_id: next_trial_id(),
        block_id: blockPlan.block_id,
        trial_index: trialIndex,
        condition: trialSpec.trial_tag
      });
      runTrial(trial, trialSpec, {
        settings,
        stimBank,
        blockIdx: blockPlan.block_idx
      });
      trials.push(trial.build());
    }
    if (testBlockNum < totalTestBlocks) {
      trials.push(createBreakTrial(stimBank, settings, blockPlan, testBlockNum, totalTestBlocks));
    }
  }

  trials.push(createGoodbyeTrial(stimBank, settings));
  return trials;
}

export async function main(root: HTMLElement): Promise<unknown> {
  const parsed = await loadConfig();
  const settings = TaskSettings.from_dict(parsed.task_config) as TaskSettingsView;
  settings.triggers = parsed.trigger_config;

  const subInfo = new SubInfo(parsed.subform_config);
  const images = {
    hand_back_left: new URL("./assets/hlj/hand_back_left.png",import.meta.url).href,
    hand_back_right: new URL("./assets/hlj/hand_back_right.png",import.meta.url).href,
    hand_palm_left: new URL("./assets/hlj/hand_palm_left.png",import.meta.url).href,
    hand_palm_right: new URL("./assets/hlj/hand_palm_right.png",import.meta.url).href
  };
  await Promise.all(Object.entries(images).map(async ([name,url]) => {
    const spec = parsed.stim_config[name];
    if (spec?.type !== "image") throw new Error("Missing hand image: "+name);
    const img = new Image();
    img.src = url;
    await img.decode();
    spec.image = url;
  }));
  const stimBank = new StimBank(parsed.stim_config);

  if (Boolean(settings.voice_enabled)) {
    const voiceName =
      typeof settings.voice_name === "string" && settings.voice_name.trim().length > 0
        ? settings.voice_name
        : "zh-CN-YunyangNeural";
    stimBank.convert_to_voice("instruction_text", {
      voice: voiceName,
      fallbackToSpeech: true
    });
  }

  return mountTaskApp({
    root,
    task_id: TASK_ID,
    task_name: TASK_NAME,
    task_description: TASK_DESCRIPTION,
    settings,
    subInfo,
    stimBank,
    buildTrials: () => buildTrials(settings, stimBank)
  });
}

export default main;
