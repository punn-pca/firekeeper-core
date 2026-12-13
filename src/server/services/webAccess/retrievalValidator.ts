/**
 * Deterministic Retrieval Validator & Provenance Builder
 * 
 * Applies conservative article eligibility checks and builds provenance mappings.
 * These heuristics do not guarantee factual accuracy or semantic relevance.
 */

import { ResolvedArticle, ProvenanceObject, EventGroup } from './types';
import { linkClaimEvidence } from '../../../utils/claimEvidenceLinker';

export interface ValidationSummary {
  totalProcessed: number;
  usableArticlesCount: number;
  summaryEligibleCount: number;
  hasSufficientEvidence: boolean;
  validationFailureReasons: string[];
}

export function validateRetrievedArticles(
  articles: ResolvedArticle[],
  targetDateISO?: string
): ValidationSummary {
  const failureReasons: string[] = [];
  let usableCount = 0;
  let eligibleCount = 0;

  for (const art of articles) {
    if (!Number.isFinite(art.char_count) || !Number.isFinite(art.content_quality)) {
      failureReasons.push(`${art.publisher}: Missing or invalid content quality metrics`);
      continue;
    }
    if (art.char_count < 150) {
      failureReasons.push(`${art.publisher}: Insufficient content length (${art.char_count} chars < 150 threshold)`);
      continue;
    }
    if (art.content_quality < 0.40) {
      failureReasons.push(`${art.publisher}: Low content quality score (${(art.content_quality * 100).toFixed(0)}%)`);
      continue;
    }

    usableCount++;

    if (targetDateISO) {
      if (!art.is_date_verified) {
        failureReasons.push(`${art.publisher}: Date mismatch with target date ${targetDateISO} (Published: ${art.published_at || 'Unknown'})`);
        continue;
      }
    }

    if (art.summary_eligible) {
      eligibleCount++;
    } else {
      failureReasons.push(`${art.publisher}: Article is not summary eligible`);
    }
  }

  return {
    totalProcessed: articles.length,
    usableArticlesCount: usableCount,
    summaryEligibleCount: eligibleCount,
    hasSufficientEvidence: eligibleCount > 0,
    validationFailureReasons: failureReasons,
  };
}

/**
 * Builds Provenance Records for events and articles.
 */
export function buildProvenanceRecords(events: EventGroup[]): ProvenanceObject[] {
  const provenance: ProvenanceObject[] = [];

  for (const ev of events) {
    const linkableEvidence = ev.sources.map((source) => ({
      id: source.evidence_id,
      source: source.publisher || source.sourceDomain,
      content: source.extracted_content,
      sourceUrl: source.url
    }));

    for (let i = 0; i < ev.key_facts.length; i++) {
      const fact = ev.key_facts[i];
      const linking = linkClaimEvidence(fact, linkableEvidence);
      // Keep only candidate relationships. A lexical/contextual match is not
      // semantic support, and neutral sources must not be attached to a claim.
      const linked: Array<{ evidenceId: string; relation: 'CONTEXTUAL' | 'CONTRADICTS' }> =
        linking.links.flatMap((link) => {
          if (link.relation !== 'CONTEXTUAL' && link.relation !== 'CONTRADICTS') {
            return [];
          }
          return [{
            evidenceId: link.evidenceId,
            relation: link.relation
          }];
        });
      const linkedIds = new Set(linked.map((link) => link.evidenceId));
      const linkedSources = ev.sources.filter((source) => linkedIds.has(source.evidence_id));

      provenance.push({
        claim_id: `claim-${ev.event_id}-${i + 1}`,
        claim_text: fact,
        evidence_ids: linkedSources.map((source) => source.evidence_id),
        source_urls: linkedSources.map((source) => source.url),
        publishers: linkedSources.map((source) => source.publisher),
        published_timestamps: linkedSources.map((source) => source.published_at || source.retrieval_timestamp),
        evidence_relations: linked,
        linking_method: 'CONSERVATIVE_DISCOVERY_ONLY',
        // Candidate linking is not verification and does not produce calibrated confidence.
        confidence: 'UNMEASURED',
        verification_status: 'unverified',
      });
    }
  }

  return provenance;
}
