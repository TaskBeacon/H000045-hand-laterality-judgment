# Hand Laterality Judgment

![Maturity: draft](https://img.shields.io/badge/Maturity-draft-64748b?style=flat-square&labelColor=111827)

| Field | Value |
|---|---|
| Name | Hand Laterality Judgment |
| Version | html (v0.1.0-dev) |
| URL / Repository | https://github.com/TaskBeacon/H000045-hand-laterality-judgment |
| Short Description | Browser companion for the canonical hand laterality judgment task. |
| Created By | TaskBeacon psyflow-web py2js port |
| Modality | Behavior |
| Language | Chinese |

## Task Overview

This HTML companion mirrors `T000045-hand-laterality-judgment`. Participants judge whether rotated hand images depict a left or right hand, using `F` for left and `J` for right.

## Alignment Notes

| Area | Web Alignment |
|---|---|
| Session plan | Preserves one practice block followed by six test blocks. |
| Trial pool | Preserves hand side, palm/back view, and four orientation labels with canonical rotation degrees. |
| Trial flow | Fixation, rotated hand response window, practice feedback when applicable, then ITI. |
| Response semantics | Correct key is determined by hand side; timeout is recorded when no valid response is captured. |
| Data | Reduced output is one logical trial per row with hand/view/orientation, stimulus id, correct key, response key, RT, correctness, timeout, and feedback kind. |

## Browser Notes

The four grayscale stimuli in [assets/hlj](assets/README.md) are synthetic and presented at 310 × 310 logical pixels. The demo uses the entire 210-trial schedule with 0.2 s fixation and blank interval, 1.5 s response deadline and 0.35 s practice feedback. Human mode uses 2 s fixation, an 8 s response deadline, 0.8 s practice feedback and a 0.5–1 s blank interval. Exclude practice rows when scoring. Timeouts count as incorrect and have no RT. Correct RT is measured in seconds. Each group uses seed 45045 plus 1009 times the zero-based block index.

 Fullscreen, preflight, force quit, and export controls are handled by the shared `psyflow-web` runner. The notification workflow is included and expects `TASKBEACON_ORG_DISPATCH_TOKEN` with access to `TaskBeacon/psyflow-web` and `Contents: Read and write`.

## Run

Open through the shared runner with:

`?task=H000045-hand-laterality-judgment`
