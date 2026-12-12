import {
  TrialBuilder,
  set_trial_context,
  resolve_deadline,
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
  const correctKey = trialSpec.correct_key;
  const demo = settings.preview_mode === "demo";
  const triggers = settings.triggers as Record<string,number>;
  const fixationDuration = demo ? 0.2 : Number(settings.fixation_duration);
  const responseDeadline = demo ? 1.5 : Number(settings.response_deadline);
  const feedbackDuration = demo ? 0.35 : Number(settings.practice_feedback_duration);
  const itiDuration = demo ? 0.2 : [Number(settings.iti_min_duration), Number(settings.iti_max_duration)];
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
  trial.setTrialState("subject_id",settings.subject_id);
  trial.setTrialState("run_mode",demo ? "demo" : "human");
  trial.setTrialState("schedule_seed",Number(settings.overall_seed)+blockIdx*1009);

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
  fixation.show({ duration: fixationDuration, onset_trigger: triggers.fixation_onset });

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
    onset_trigger: triggers.stimulus_onset,
    response_trigger: { [leftKey]: triggers.response_left, [rightKey]: triggers.response_right },
    timeout_trigger: triggers.response_timeout,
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
    feedback.show({
      duration: feedbackDuration,
      onset_trigger: snapshot => {
        const key = String(snapshot.units.response_window?.response ?? "");
        return !validResponseKeys.includes(key) ? triggers.feedback_timeout_onset :
          key === correctKey ? triggers.feedback_correct_onset : triggers.feedback_incorrect_onset;
      }
    });
  }

  const iti = trial.unit("iti").addStim(options.stimBank.get("blank_iti"));
  set_trial_context(iti, {
    trial_id: trial.trial_id,
    phase: "iti",
    deadline_s: resolve_deadline(itiDuration),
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
    stim_id: "blank_iti"
  });
  iti.show({ duration: itiDuration, onset_trigger: triggers.iti_onset });

  trial.finalize((snapshot, _runtime, helpers) => {
    const responseState = snapshot.units.response_window ?? {};
    const responseKey = String(responseState.response ?? "").trim().toLowerCase();
    const responded = validResponseKeys.includes(responseKey);
    const responseRt =
      responded && typeof responseState.rt === "number" && Number.isFinite(responseState.rt)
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
  });

  return trial;
}

export { runTrial as run_trial };

export default runTrial;
