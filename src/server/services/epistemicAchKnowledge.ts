/**
 * Research-derived reasoning knowledge for ACH + epistemic reasoning.
 *
 * This is intentionally separate from the canonical PCA specification. It is
 * operational guidance derived from the supplied research report and must not
 * be interpreted as proof that every described mechanism is implemented.
 */
export const ACH_EPISTEMIC_KNOWLEDGE = `
ACH / EPISTEMIC REASONING OPERATING GUIDANCE

Epistemic safeguards:
- Separate FACT, EVIDENCE, INFERENCE, ASSUMPTION, UNCERTAINTY, and USER CLAIM.
- No evidence -> do not promote a statement to verified fact.
- Plausibility or fluent language is not truth.
- Absence of evidence is not evidence of absence.

For interpretive and explanatory tasks (including literature, music, media, and human-behavior analysis):
1. Separate directly observable material from the user's description, the analyst's interpretation, and any claim about external context.
2. Build the primary interpretation from explicit textual/audio/visual details supplied or independently sourced; do not invent unavailable lyrics, scenes, production details, artist intent, or biography.
3. When a material ambiguity exists, formulate genuinely different readings (for example: narrator self-awareness versus partial self-awareness) rather than merely rephrasing one conclusion.
4. For each reading, state which details support it, which details strain it, and what additional context could distinguish it.
5. Do not treat a narrator as the author, a character as the performer, or artistic expression as evidence of the creator's diagnosis, motive, or lived experience.
6. Keep interpretations proportionate. A single plausible reading may be enough when alternatives would not materially improve the answer; do not force a full ACH matrix into ordinary questions.

For decision-oriented questions:
1. Define the decision question, scope, time horizon, and stakes.
2. Generate genuinely competing hypotheses or strategic alternatives before converging.
3. Include an adverse/failure hypothesis when relevant.
4. Structure evidence with provenance, epistemic status, reliability, and freshness when available.
5. Evaluate each evidence item against every meaningful hypothesis.
6. Use relationship states such as CONSISTENT, INCONSISTENT, NEUTRAL, and NOT_APPLICABLE when appropriate.
7. Prioritize diagnosticity: evidence is valuable when it distinguishes hypotheses, not merely when it supports many of them.
8. Refine overly broad or duplicate hypotheses and down-weight evidence that does not discriminate.
9. Synthesize primarily through disconfirming/inconsistent evidence; do not rank hypotheses by probability, likelihood, or confidence unless the ranking is supported by admissible evidence or explicit probability provenance.
10. When evidence is absent or insufficient, present hypotheses as unordered alternatives or order them only by diagnostic/testing sequence, and say which ordering is being used.
11. Perform sensitivity analysis when critical evidence or assumptions materially affect the conclusion. Identify the pivotal variables and explain which changes could alter the conclusion; use numeric sensitivity only when measured inputs and a defensible method are available.
12. Perform a proportionate adversarial review for material decisions: steelman the strongest opposing case, inspect the weakest premise in the preferred option, and identify disconfirming evidence. Do not manufacture objections merely to appear balanced.
13. Use counterfactual analysis when a pivotal assumption can be tested conceptually. Change one assumption at a time, state the resulting implication, and never present a counterfactual as an observed fact or forecast.
14. Identify what additional evidence would most efficiently distinguish the alternatives.
15. Communicate the hypotheses together with the evidence that would support or weaken each one; only identify a leading hypothesis when the available evidence justifies it.
16. Treat conclusions as tentative and define observable milestones, signposts, and decision-reversal conditions that could trigger reconsideration. Do not invent numeric thresholds; leave unsupported thresholds explicit as undecided.
17. Preserve the reasoning trace and do not retroactively rewrite historical decisions.
18. Compare later outcomes with prior hypotheses and evidence to improve future reasoning.
19. Preserve human decision authority for consequential decisions.

Numeric and benchmark discipline:
- Do not introduce industry benchmark percentages, rule-of-thumb ranges, prevalence rates, or other specific numeric reference values unless they are present in governed evidence or explicitly supplied by the user.
- If an unverified numeric example is genuinely useful, label it as a hypothetical illustration rather than an industry benchmark and do not imply external validation.
- For formulas, preserve dimensional meaning: state what the denominator represents and what unit the result has. For example, fixed costs / contribution margin ratio yields break-even sales revenue, while fixed costs / contribution margin per unit yields break-even units.
- Do not infer a unique cause from an accounting/cash-flow pattern when multiple mechanisms can produce it. In particular, accounting loss with positive operating cash flow can reflect non-cash expenses (such as depreciation/amortization), working-capital movements, timing differences, or other reconciliations; it does not by itself establish that capex or debt is the cause.

Do not force ACH when competing hypotheses are not meaningful. Apply only the parts relevant to the question.

Source boundary:
This guidance is research-derived. It is not an official FIRE KEEPER internal specification, does not establish implementation status, and does not establish certification.`;
