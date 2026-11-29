use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::{Claim, CoreError, Evidence, EvidenceLink, EvidenceRelation};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum VerificationStatus {
    Verified,
    PartiallyVerified,
    Unverified,
    Conflicting,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum VerificationMethod {
    ExplicitVerifier,
    IndependentCorroboration,
    None,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VerificationResult {
    pub status: VerificationStatus,
    pub reason: String,
}

pub fn govern_claim(
    claim: &Claim,
    evidence: &[Evidence],
    links: &[EvidenceLink],
    method: VerificationMethod,
) -> Result<VerificationResult, CoreError> {
    if claim.id.trim().is_empty() {
        return Err(CoreError::EmptyClaimId);
    }

    for item in evidence {
        if item.id.trim().is_empty() {
            return Err(CoreError::EmptyEvidenceId);
        }
    }

    let linked: Vec<&Evidence> = links
        .iter()
        .filter(|link| link.relation == EvidenceRelation::Supports)
        .filter_map(|link| evidence.iter().find(|item| item.id == link.evidence_id))
        .collect();

    let has_conflict = links.iter().any(|link| {
        link.relation == EvidenceRelation::Contradicts
            && evidence.iter().any(|item| item.id == link.evidence_id)
    });

    if has_conflict {
        return Ok(VerificationResult {
            status: VerificationStatus::Conflicting,
            reason: "claim has explicit contradicting evidence".into(),
        });
    }

    match method {
        VerificationMethod::ExplicitVerifier if !linked.is_empty() => Ok(VerificationResult {
            status: VerificationStatus::Verified,
            reason: "explicit verifier plus supporting evidence".into(),
        }),
        VerificationMethod::IndependentCorroboration => {
            let sources: HashSet<&str> = linked
                .iter()
                .filter_map(|item| item.source_id.as_deref())
                .filter(|id| !id.trim().is_empty())
                .collect();

            if sources.len() >= 2 {
                Ok(VerificationResult {
                    status: VerificationStatus::Verified,
                    reason: "independent corroboration from at least two sources".into(),
                })
            } else if !linked.is_empty() {
                Ok(VerificationResult {
                    status: VerificationStatus::PartiallyVerified,
                    reason: "support exists but independent corroboration is insufficient".into(),
                })
            } else {
                Ok(VerificationResult {
                    status: VerificationStatus::Unverified,
                    reason: "no supporting evidence is linked".into(),
                })
            }
        }
        VerificationMethod::None if !linked.is_empty() => Ok(VerificationResult {
            status: VerificationStatus::PartiallyVerified,
            reason: "support exists without an explicit verification method".into(),
        }),
        _ => Ok(VerificationResult {
            status: VerificationStatus::Unverified,
            reason: "no qualifying verification evidence".into(),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn claim() -> Claim { Claim { id: "c1".into() } }

    fn evidence(id: &str, source_id: Option<&str>) -> Evidence {
        Evidence { id: id.into(), source_id: source_id.map(str::to_owned) }
    }

    fn link(id: &str, relation: EvidenceRelation) -> EvidenceLink {
        EvidenceLink { evidence_id: id.into(), relation }
    }

    #[test]
    fn explicit_verifier_requires_support() {
        let r = govern_claim(&claim(), &[evidence("e1", Some("s1"))], &[], VerificationMethod::ExplicitVerifier).unwrap();
        assert_eq!(r.status, VerificationStatus::Unverified);
    }

    #[test]
    fn explicit_verifier_with_support_is_verified() {
        let r = govern_claim(&claim(), &[evidence("e1", Some("s1"))], &[link("e1", EvidenceRelation::Supports)], VerificationMethod::ExplicitVerifier).unwrap();
        assert_eq!(r.status, VerificationStatus::Verified);
    }

    #[test]
    fn corroboration_requires_two_distinct_sources() {
        let e = vec![evidence("e1", Some("s1")), evidence("e2", Some("s1"))];
        let l = vec![link("e1", EvidenceRelation::Supports), link("e2", EvidenceRelation::Supports)];
        let r = govern_claim(&claim(), &e, &l, VerificationMethod::IndependentCorroboration).unwrap();
        assert_eq!(r.status, VerificationStatus::PartiallyVerified);
    }

    #[test]
    fn corroboration_from_two_sources_is_verified() {
        let e = vec![evidence("e1", Some("s1")), evidence("e2", Some("s2"))];
        let l = vec![link("e1", EvidenceRelation::Supports), link("e2", EvidenceRelation::Supports)];
        let r = govern_claim(&claim(), &e, &l, VerificationMethod::IndependentCorroboration).unwrap();
        assert_eq!(r.status, VerificationStatus::Verified);
    }

    #[test]
    fn contradiction_wins() {
        let e = vec![evidence("e1", Some("s1")), evidence("e2", Some("s2"))];
        let l = vec![link("e1", EvidenceRelation::Supports), link("e2", EvidenceRelation::Contradicts)];
        let r = govern_claim(&claim(), &e, &l, VerificationMethod::ExplicitVerifier).unwrap();
        assert_eq!(r.status, VerificationStatus::Conflicting);
    }

    #[test]
    fn contextual_evidence_does_not_verify() {
        let r = govern_claim(&claim(), &[evidence("e1", Some("s1"))], &[link("e1", EvidenceRelation::Contextual)], VerificationMethod::None).unwrap();
        assert_eq!(r.status, VerificationStatus::Unverified);
    }
}
