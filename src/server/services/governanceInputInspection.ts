/**
 * Honest, non-authoritative inspection for the legacy governance verification endpoint.
 * Marker presence is not evidence verification, standards assessment, or calibration.
 */
export function inspectGovernanceInput(text: string, executionTraceProvided: boolean) {
  const count = (pattern: RegExp) => (text.match(pattern) || []).length;

  return {
    scope: 'TEXT_MARKER_INSPECTION_ONLY',
    status: 'NOT_VERIFIED',
    inputLength: text.length,
    wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
    markers: {
      fact: count(/\[FACT\]/gi),
      inference: count(/\[INFERENCE\]/gi),
      unknown: count(/\[UNKNOWN\]/gi),
      quarantine: count(/\[QUARANTINE\]/gi),
    },
    checks: {
      evidenceSourceVerification: 'NOT_PERFORMED',
      claimEvidenceLinkage: 'NOT_PERFORMED',
      executionTraceIntegrity: executionTraceProvided ? 'NOT_PERFORMED' : 'NOT_PROVIDED',
      isoIec42001Assessment: 'NOT_ASSESSED',
      nistAiRmfAssessment: 'NOT_ASSESSED',
      probabilityCalibration: 'NOT_ASSESSED',
    },
    executionTraceProvided,
  };
}
