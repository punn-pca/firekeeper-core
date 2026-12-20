/** Text-only inspection. Labels and trace presence are not verification, calibration or certification. */
export function inspectGovernanceText(content: string, executionTrace: unknown) {
  const count = (pattern: RegExp) => (content.match(pattern) || []).length;
  return {
    inspectionStatus: 'TEXT_INSPECTION_ONLY' as const,
    inputLength: content.length,
    wordCount: content.trim().split(/\s+/).length,
    epistemicTaxonomy: {
      factAnchors: count(/\[FACT\]/gi),
      inferenceNodes: count(/\[INFERENCE\]/gi),
      unknownFlags: count(/\[UNKNOWN\]/gi),
      quarantinedClaims: count(/\[QUARANTINE\]/gi),
    },
    compliance: {
      iso42001Compliant: null,
      nistAiRmfVerifiable: null,
      epistemicQuarantineEnforced: null,
      antiFabricationPassed: null,
      assessmentStatus: 'NOT_ASSESSED' as const,
    },
    qualityScore: {
      overallScore: null,
      evidenceGrounding: 'NOT_ASSESSED' as const,
      calibrationStatus: 'NOT_CALIBRATED' as const,
    },
    traceProvided: Boolean(executionTrace),
  };
}
