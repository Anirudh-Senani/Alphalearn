# Seed topic benchmarks

These two topics join gradient descent with momentum as the R1 generator calibration set.
They are ordinary topics sent through the same generation and verification pipeline as any
learner topic. They are benchmarks, not bundled lesson packs.

| Seed | Learner goal | Concepts the output should cover |
|---|---|---|
| Opportunity cost | Identify the next best alternative and calculate its opportunity cost in everyday choices | Next best alternative, trade-off, explicit cost, implicit cost |
| Supply and demand | Predict how a change in supply or demand affects equilibrium price and quantity | Demand curve, supply curve, equilibrium, shift versus movement |

For each seed, the gated live-provider calibration checks that scoping is accepted and bounded,
diagnostic items cover every strand, the generated path is valid, lesson checks are distinct, and
the final review contains at least one item. Artifacts still have to pass the normal browser
verifier before the app can show them. A failed forge is recorded and falls back to checks alone;
it is not counted as a verified benchmark.

The first live browser QA run used gradient descent with momentum. Scoping, diagnosis, profile,
path, lesson checks and server replay passed; the lesson decision game failed the informed-policy
verifier after three authoring attempts, and the app correctly kept it out of the UI and cleared
the node through its checks. That failure remains a calibration case for the artifact prompt.
