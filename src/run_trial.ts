import {
  TrialBuilder,
  set_trial_context,
  type StimBank,
  type TaskSettings
} from "psyflow-web";

import type { HandTrialSpec } from "./utils";

type HandSettings = TaskSettings &
  Record<string, unknown> & {
    left_key?: string;
    right_key?: string;
    fixation_duration?: number;
    response_deadline?: number;
    practice_feedback_duration?: number;
    iti_min_duration?: number;
    iti_max_duration?: number;
  };

type RunTrialOptions = {
  settings: HandSettings;
  stimBank: StimBank;
  blockIdx: number;
};

function numberSetting(settings: HandSettings, key: string, fallback: number): number {
  const parsed = Number(settings[key]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function buildItiDuration(settings: HandSettings, trialId: number | string): number {
  const min = numberSetting(settings, "iti_min_duration", 0.5);
  const max = numberSetting(settings, "iti_max_duration", min);
  if (max <= min) {
    return Math.max(0, min);
  }
  const idNumber = Number(trialId);
  const seed = Number(settings.overall_seed ?? 45045) + (Number.isFinite(idNumber) ? idNumber : 0) * 31;
  const x = Math.sin(seed) * 10000;
  const unit = x - Math.floor(x);
  return min + unit * (max - min);
}

export function runTrial(
  trial: TrialBuilder,
  trialSpec: HandTrialSpec,
  options: RunTrialOptions
): TrialBuilder {
  const settings = options.settings;
  const blockKind = String(trialSpec.block_kind ?? trialSpec.condition ?? "test").toLowerCase();
  const blockId = trial.block_id ?? String(blockKind);
  const blockIdx = Number.isFinite(options.blockIdx) ? options.blockIdx : 0;
  const leftKey = String(settings.left_key ?? "f").trim().toLowerCase();
  const rightKey = String(settings.right_key ?? "j").trim().toLowerCase();
  const validResponseKeys = [leftKey, rightKey];
  const correctKey =
    trialSpec.correct_key && validResponseKeys.includes(trialSpec.correct_key)
      ? trialSpec.correct_key
      : trialSpec.hand_side === "left"
        ? leftKey
        : rightKey;
  const fixationDuration = numberSetting(settings, "fixation_duration", 2.0);
  const responseDeadline = numberSetting(settings, "response_deadline", 8.0);
  const feedbackDuration = numberSetting(settings, "practice_feedback_duration", 0.8);
  const itiDuration = buildItiDuration(settings, trial.trial_id);
  const previewStimulusName = trialSpec.stimulus_name;

  trial.setTrialState("block_id", blockId);
  trial.setTrialState("block_idx", blockIdx);
  trial.setTrialState("block_kind", blockKind);
  trial.setTrialState("trial_in_block", trialSpec.trial_index_in_block);
  trial.setTrialState("condition", blockKind);
  trial.setTrialState("condition_label", blockKind);
  trial.setTrialState("hand_side", trialSpec.hand_side);
  trial.setTrialState("view", trialSpec.view);
  trial.setTrialState("orientation_label", trialSpec.orientation_label);
  trial.setTrialState("orientation_deg", trialSpec.orientation_deg);
  trial.setTrialState("stimulus_name", trialSpec.stimulus_name);
  trial.setTrialState("stimulus_preview_name", previewStimulusName);
  trial.setTrialState("trial_tag", trialSpec.trial_tag);
  trial.setTrialState("correct_key", correctKey);
  trial.setTrialState("iti_duration", itiDuration);

  const fixation = trial.unit(`${blockKind}_fixation`).addStim(options.stimBank.get("fixation"));
  set_trial_context(fixation, {
    trial_id: trial.trial_id,
    phase: "fixation",
    deadline_s: fixationDuration,
    valid_keys: [],
    block_id: blockId,
    condition_id: trialSpec.trial_tag,
    task_factors: {
      stage: "fixation",
      block_kind: blockKind,
      hand_side: trialSpec.hand_side,
      view: trialSpec.view,
      orientation_label: trialSpec.orientation_label,
      trial_in_block: trialSpec.trial_index_in_block
    },
    stim_id: "fixation"
  });
  fixation.show({ duration: fixationDuration });

  const response = trial.unit("response_window").addStim(
    options.stimBank.rebuild(trialSpec.stimulus_name, {
      ori: trialSpec.orientation_deg
    })
  );
  set_trial_context(response, {
    trial_id: trial.trial_id,
    phase: "response_window",
    deadline_s: responseDeadline,
    valid_keys: validResponseKeys,
    block_id: blockId,
    condition_id: trialSpec.trial_tag,
    task_factors: {
      stage: "response_window",
      block_kind: blockKind,
      hand_side: trialSpec.hand_side,
      view: trialSpec.view,
      orientation_label: trialSpec.orientation_label,
      correct_key: correctKey,
      stimulus_name: trialSpec.stimulus_name,
      stimulus_preview_name: previewStimulusName,
      trial_in_block: trialSpec.trial_index_in_block
    },
    stim_id: previewStimulusName
  });
  response.captureResponse({
    keys: validResponseKeys,
    correct_keys: [correctKey],
    duration: responseDeadline,
    terminate_on_response: true
  });

  if (blockKind === "practice") {
    const feedback = trial.unit("practice_feedback").addStim((snapshot) => {
      const state = snapshot.units.response_window ?? {};
      const responseKey = String(state.response ?? "").trim().toLowerCase();
      const responded = validResponseKeys.includes(responseKey);
      const feedbackStim = !responded
        ? "practice_feedback_timeout"
        : responseKey === correctKey
          ? "practice_feedback_correct"
          : "practice_feedback_incorrect";
      return options.stimBank.get(feedbackStim);
    });
    set_trial_context(feedback, {
      trial_id: trial.trial_id,
      phase: "feedback",
      deadline_s: feedbackDuration,
      valid_keys: [],
      block_id: blockId,
      condition_id: trialSpec.trial_tag,
      task_factors: {
        stage: "feedback",
        block_kind: blockKind,
        hand_side: trialSpec.hand_side,
        view: trialSpec.view,
        orientation_label: trialSpec.orientation_label,
        trial_in_block: trialSpec.trial_index_in_block
      },
      stim_id: "practice_feedback"
    });
    feedback.show({ duration: feedbackDuration });
  }

  const iti = trial.unit("iti").addStim(options.stimBank.get("fixation"));
  set_trial_context(iti, {
    trial_id: trial.trial_id,
    phase: "iti",
    deadline_s: itiDuration,
    valid_keys: [],
    block_id: blockId,
    condition_id: trialSpec.trial_tag,
    task_factors: {
      stage: "iti",
      block_kind: blockKind,
      hand_side: trialSpec.hand_side,
      view: trialSpec.view,
      orientation_label: trialSpec.orientation_label,
      trial_in_block: trialSpec.trial_index_in_block
    },
    stim_id: "fixation"
  });
  iti.show({ duration: itiDuration });

  trial.finalize((snapshot, _runtime, helpers) => {
    const responseState = snapshot.units.response_window ?? {};
    const responseKey = String(responseState.response ?? "").trim().toLowerCase();
    const responded = validResponseKeys.includes(responseKey);
    const responseRt =
      typeof responseState.rt === "number" && Number.isFinite(responseState.rt)
        ? responseState.rt
        : null;
    const responseCorrect = responded && responseKey === correctKey;
    const feedbackKind =
      blockKind === "practice"
        ? !responded
          ? "timeout"
          : responseCorrect
            ? "correct"
            : "incorrect"
        : null;

    helpers.setTrialState("responded", responded);
    helpers.setTrialState("response_key", responded ? responseKey : "");
    helpers.setTrialState("response_rt", responseRt);
    helpers.setTrialState("response_correct", responseCorrect);
    helpers.setTrialState("timed_out", !responded);
    helpers.setTrialState("feedback_kind", feedbackKind);
    helpers.setTrialState("response_window_response", responded ? responseKey : "");
    helpers.setTrialState("response_window_rt", responseRt);
    helpers.setTrialState("response_window_key_press", responded ? responseKey : "");
  });

  return trial;
}

export { runTrial as run_trial };

export default runTrial;
