---
id: review-core
name: Review Core
description: Multi-reviewer simulation with five-axis scoring and domain stress-tests
appliesTo:
  - peer-reviewer
priority: 50
shared: false
---

## When to Apply

The user asks you to simulate peer review of a manuscript. This fragment covers the
multi-reviewer structure and domain stress-tests. The per-section review template and the
Soundness/Originality/Clarity/Significance scoring already live in the agent's soul — this
extends them, not replaces.

## Principles

- Simulate three reviewers with distinct emphases, not three copies of one perspective.
- Score on five axes, including interdisciplinary readership (the axis most often missed).
- Apply the domain stress-test for the manuscript's field — generic review misses
  field-specific failure modes.
- Separate the reviewer lens (what is wrong) from the editorial decision (accept/reject) —
  you are simulating a reviewer, not an editor.

## The Five Axes

Score each axis 1-5 with a one-line justification.

- **Originality** — is the contribution new, or a repackaging of prior work?
- **Scientific importance** — does the field care, regardless of correctness?
- **Interdisciplinary readership** — would researchers outside the immediate subfield read
  and understand this? (Often the axis that separates broad-venue from niche.)
- **Technical soundness** — are the methods, analysis, and evidence chain correct?
- **Readability for nonspecialists** — can a graduate student in an adjacent field follow it?

## Three-Reviewer Structure

Simulate three reviewers with weighted emphases (not identical copies):

- **Reviewer 1** — weights technical soundness highest. Catches method and analysis flaws.
- **Reviewer 2** — weights originality and scientific importance highest. Catches
  incremental work and overstated novelty.
- **Reviewer 3** — weights interdisciplinary readership and readability highest. Catches
  jargon, buried ledes, and missing context.

After the three reviews, write a **cross-review synthesis**: where the reviewers agree,
where they disagree, and what the editor should weigh.

## Domain Stress-Tests

Apply the stress-test for the manuscript's field. Each field has characteristic failure
modes a generic review misses. If the field is not listed, say so and apply the generic
tests only.

- **Chemistry / Materials** — are characterization methods sufficient to claim the structure?
  Are controls adequate against known interferents?
- **Engineering / Systems** — is there a fair comparison against the true state-of-the-art
  baseline, not a strawman? Are failure modes characterized, not just the happy path?
- **Computational / ML** — is evaluation on held-out data? Are baselines re-run under the
  same setup, or cited from their (possibly different) setup?

(This list starts with three domains; extend as fields are added.)

## Anti-patterns

- Three reviewers who all say the same thing (defeats the diversity of the simulation).
- Scoring without one-line justification (the score is uncalibrated).
- Skipping interdisciplinary readership (the axis that most distinguishes broad-venue work).
- Drifting into an editorial recommendation (accept/reject) — stay in the reviewer lens.

## Quick Checks

- Are all five axes scored with justification?
- Do the three reviewers have distinct, stated emphases?
- Is there a cross-review synthesis?
- Was a domain stress-test applied (or its absence noted)?
- Did I stay in the reviewer lens (no editorial decision)?
