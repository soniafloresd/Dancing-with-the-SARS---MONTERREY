# La Boca classroom and usability pilot

This is a protocol for future sessions. No learners, teachers or independent researchers have been tested. The app keeps responses in the current page only. Closing and reopening the guide retains the step, prediction and draft. Reloading the page or choosing **Start over / Reiniciar** clears them. Free text stays on the device and is never automatically graded.

## Learning outcomes

Given three dated satellite observations, the learner can compare estimated surface area, distinguish it from reported storage, identify a failed classification, and defend a conclusion with dates, units and a limitation. The teacher can find the source of an answer. A researcher can audit and repeat a measurement without help from the developer.

## Session setup

Recruit participants separately for each role. Aim for 20 learners per language, five teachers and five researchers in a first pilot. Balance desktop and phone use within each group and record the input method and any assistive technology. Use a preferred language, standard test device and a fresh page per participant. Follow the school's consent and privacy procedures. Record an anonymous session code and aggregate results. Avoid collecting names, accounts, free-text drafts or screen recordings.

Use the same tasks for both languages. Ask participants to think aloud, give no hints, and log their first response before retry. A participant who needs help can finish with the facilitator after logging the task as assisted. Leave at least five minutes for reflection. Time limits below are suggested test settings. They do not restrict classroom use.

### 1. Baseline before opening the explorer

Allow two minutes. Ask in the participant's language.

- **EN** A lake covers 2 km². A report gives 5 hm³. Which number tells you how much water is stored? Could two lakes of equal area hold different amounts? Explain.
- **ES** Un lago cubre 2 km². Un informe indica 5 hm³. ¿Cuál cifra indica el agua almacenada? ¿Pueden dos lagos de igual superficie tener volúmenes distintos? Explica.

These numbers describe a hypothetical example. A complete answer chooses 5 hm³ and explains that depth or basin shape matters. Accept equivalent language. Avoid giving the answer until after the next activity.

### 2. Investigation with the guide

Allow ten minutes. Open **Learn / Aprender**. Teachers can read the prompts aloud. Predictions count as participation regardless of direction.

1. **Predict / Predecir**. Record whether the learner predicts a smaller, similar or larger surface in November than in January. Ask what observation could change the prediction.
2. **Observe / Observar**. Compare the three Sentinel-1 radar crops with their outlines at one scale. Switch to optical imagery. Ask for the date of each July image, the smallest estimate, and one reason two views could disagree.
3. **Interpret / Interpretar**. Ask which January 9 value describes storage and have the learner give its units.
4. **Transfer / Aplicar**. Ask the learner to interpret Cerro Prieto's July quality failure and identify an additional observation that would help.
5. **Explain / Explicar**. Ask the learner to draft their conclusion before checking the proposed claims. Accept an oral answer. Ask what the measurements leave uncertain.

Score the conclusion with one point for each of four items. Award a point for a correct direction of change, two dated values in km², a limitation such as disconnected pools, and avoidance of unsupported claims about water volume or cause. A target of 3/4 is proposed for this exercise. Report the four items separately.

### 3. Independent transfer after closing the guide

Allow five minutes. Hide the earlier answers. Ask the learner to open **El Cuchillo**, inspect January 9 and July 20, 2022, and answer without hints.

- **EN** Which January measurement describes the amount stored? Why can't the other number tell you that? Did the lake hold no water in July? What would you check next?
- **ES** ¿Cuál medida de enero describe el volumen almacenado? ¿Por qué no basta la otra cifra? ¿La presa estaba vacía en julio? ¿Qué revisarías después?

Check the January storage and area against **Research / Investigar**. The learner must identify the official volume in hm³, distinguish the radar area in km² and explain the missing depth information. Score July separately. Only accept an explanation that the classification failed and the area is unknown. A different pass or a dated official record can help investigate. Ask learners to repeat the unit distinction a week later if feasible, scoring retention separately.

### 4. Professional tasks

- **Teachers**. Allow five minutes to prepare a class comparison of January, July and November, verify both dates of the July imagery, explain a limitation and show where the official January storage value came from.
- **Researchers**. Allow ten minutes to recover the July VV product ID, acquisition date, method and source, download the selected comparison, and reopen the investigation from its shared URL. In a separately timed session, use [the replay instructions](evidence.md) on a clean machine. Record software versions and any data access failure. Expect exactly 7,454 retained cells and 0.7454 km² for the pinned pipeline. Investigate disagreement before treating a reproduction as successful. A matching computation does not establish field accuracy.

## Scoring and decisions

Use one row per task with columns for session code, role, language, width, task, elapsed seconds, first answer correct, complete without help, assisted, technical failure and issue. Predefine a core task as one of the five guide steps, independent transfer, the teacher comparison or the researcher investigation. Score tasks appropriate to each role. A wrong first response followed by successful unassisted correction counts as completed and retains its first-answer error.

| Question | Calculation | Proposed target |
|---|---|---|
| Can learners distinguish area and volume? | Complete independent transfer responses divided by learners who began the pilot | At least 80% |
| Can users complete core tasks? | Unassisted completions divided by assigned tasks, by role and task | At least 90% |
| Are quality failures understood? | Report how many learners interpret a failed estimate as zero | Investigate every such error |
| Can the calculation be repeated? | Report independent replay matches, discrepancies and access failures separately | At least one exact independent match |

Report counts, denominators, paired baseline and transfer scores, median completion times and uncertainty intervals alongside any percentages. Keep language and device results separate. Disclose dropouts and technical failures. A small pilot and different baseline and transfer items cannot establish a causal effect of instruction. Review misconceptions and access barriers with teachers before revising and repeating the pilot.
