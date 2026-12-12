import { PythonRandom } from "psyflow-web";

export const HAND_SIDES = ["left", "right"] as const;
export const HAND_VIEWS = ["back", "palm"] as const;
export const ORIENTATION_LABELS = ["upright", "medial", "lateral", "inverted"] as const;

export type HandTrialSpec = {
  hand_side: "left" | "right";
  view: "back" | "palm";
  orientation_label: "upright" | "medial" | "lateral" | "inverted";
  orientation_deg: number;
  stimulus_name: string;
  correct_key: string;
  trial_index_in_block: number;
  condition: "practice" | "test";
  condition_label: "practice" | "test";
  trial_tag: string;
  block_kind?: "practice" | "test";
};

export type BlockPlan = {
  block_kind: "practice" | "test";
  block_id: string;
  block_idx: number;
  series_index?: number;
  trial_count: number;
  trials: HandTrialSpec[];
  show_feedback: boolean;
};

const BASE_STIMULUS_BY_VIEW_HAND: Record<string, string> = {
  "back:left": "hand_back_left",
  "back:right": "hand_back_right",
  "palm:left": "hand_palm_left",
  "palm:right": "hand_palm_right"
};

const ORIENTATION_ROTATION_DEG: Record<string, number> = {
  "left:upright": 0,
  "left:medial": 90,
  "left:lateral": 270,
  "left:inverted": 180,
  "right:upright": 0,
  "right:medial": 270,
  "right:lateral": 90,
  "right:inverted": 180
};

function sequenceOk(sequence: HandTrialSpec[]): boolean {
  let handRun = 1;
  let stimRun = 1;
  for (let index = 1; index < sequence.length; index += 1) {
    const previous = sequence[index - 1];
    const current = sequence[index];
    handRun = current.hand_side === previous.hand_side ? handRun + 1 : 1;
    stimRun = current.stimulus_name === previous.stimulus_name ? stimRun + 1 : 1;
    if (handRun > 4 || stimRun > 2) {
      return false;
    }
  }
  return true;
}

function shuffleWithConstraints(items: HandTrialSpec[], rng: PythonRandom): HandTrialSpec[] {
  let candidate = [...items];
  for (let attempt = 0; attempt < 256; attempt += 1) {
    rng.shuffle(candidate);
    if (sequenceOk(candidate)) {
      return candidate;
    }
  }
  throw new Error("No admissible hand sequence found");
}

function buildUniquePool(): HandTrialSpec[] {
  const pool: HandTrialSpec[] = [];
  for (const view of HAND_VIEWS) {
    for (const handSide of HAND_SIDES) {
      for (const orientationLabel of ORIENTATION_LABELS) {
        pool.push({
          hand_side: handSide,
          view,
          orientation_label: orientationLabel,
          orientation_deg: ORIENTATION_ROTATION_DEG[`${handSide}:${orientationLabel}`],
          stimulus_name: BASE_STIMULUS_BY_VIEW_HAND[`${view}:${handSide}`],
          correct_key: handSide === "left" ? "f" : "j",
          trial_index_in_block: 0,
          condition: "test",
          condition_label: "test",
          trial_tag: ""
        });
      }
    }
  }
  return pool;
}

export function buildTrialSequence(options: {
  seed: number;
  blockIdx: number;
  trialCount: number;
}): HandTrialSpec[] {
  const pool = buildUniquePool();
  const blockSeed = Number(options.seed) + Number(options.blockIdx) * 1009;
  const rng = new PythonRandom(blockSeed);
  const extra = options.trialCount % pool.length;
  let extras = rng.shuffle([...pool]);
  if (extra === 2) extras = HAND_SIDES.map(side => extras.find(t => t.hand_side===side)!);
  const repeated = Array.from({length: Math.floor(options.trialCount / pool.length)}, () => pool).flat();
  const chosen = shuffleWithConstraints([...repeated, ...extras.slice(0,extra)], rng);

  return chosen.map((trial, index) => {
    const condition = options.blockIdx === 0 ? "practice" : "test";
    return {
      ...trial,
      trial_index_in_block: index + 1,
      condition,
      condition_label: condition,
      block_kind: condition,
      trial_tag: `${condition}_${trial.hand_side}_${trial.view}_${trial.orientation_label}_${String(index + 1).padStart(3, "0")}`
    };
  });
}

export function buildSessionPlan(settings: Record<string, unknown>): BlockPlan[] {
  const seed = Number(settings.overall_seed ?? 45045);
  const practiceTrials = Math.max(1, Math.floor(Number(settings.practice_trials ?? 18)));
  const testSeriesCount = Math.max(0, Math.floor(Number(settings.test_series_count ?? 6)));
  const testTrialsPerSeries = Math.max(1, Math.floor(Number(settings.test_trials_per_series ?? 32)));
  const blocks: BlockPlan[] = [
    {
      block_kind: "practice",
      block_id: "practice",
      block_idx: 0,
      trial_count: practiceTrials,
      trials: buildTrialSequence({ seed, blockIdx: 0, trialCount: practiceTrials }),
      show_feedback: true
    }
  ];

  for (let seriesIdx = 0; seriesIdx < testSeriesCount; seriesIdx += 1) {
    const blockIdx = seriesIdx + 1;
    blocks.push({
      block_kind: "test",
      block_id: `test_${seriesIdx + 1}`,
      block_idx: blockIdx,
      series_index: seriesIdx + 1,
      trial_count: testTrialsPerSeries,
      trials: buildTrialSequence({ seed, blockIdx, trialCount: testTrialsPerSeries }),
      show_feedback: false
    });
  }

  const keys = [settings.left_key,settings.right_key,settings.continue_key];
  if (Number(settings.total_trials) !== practiceTrials + testSeriesCount * testTrialsPerSeries ||
      Number(settings.total_blocks) !== blocks.length || String(settings.conditions)!=="practice,test" ||
      new Set(keys).size!==3 || !keys.every(k => (settings.key_list as unknown[]).includes(k))) {
    throw new Error("Inconsistent trial counts, conditions or key mapping");
  }
  for (const block of blocks) for (const t of block.trials) {
    t.correct_key = String(t.hand_side === "left" ? settings.left_key : settings.right_key);
  }
  return blocks;
}

export function summarizeTrials(trials: Array<Record<string, unknown>>) {
  const responded = trials.filter((trial) => Boolean(trial.responded));
  const correct = trials.filter((trial) => Boolean(trial.response_correct));
  const rts = trials
    .filter((trial) => Boolean(trial.response_correct) && typeof trial.response_rt === "number")
    .map((trial) => Number(trial.response_rt));
  return {
    n_trials: trials.length,
    n_responded: responded.length,
    n_correct: correct.length,
    accuracy: trials.length > 0 ? (100*correct.length/trials.length).toFixed(1)+"%" : "—",
    mean_correct_rt_ms: rts.length > 0 ? Math.round(1000*rts.reduce((sum, value) => sum + value, 0)/rts.length)+" 毫秒" : "—",
    timeout_count: trials.filter((trial) => Boolean(trial.timed_out)).length
  };
}
