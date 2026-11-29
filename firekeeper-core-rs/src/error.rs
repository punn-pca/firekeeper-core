use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum CoreError {
    #[error("claim id must not be empty")]
    EmptyClaimId,
    #[error("evidence id must not be empty")]
    EmptyEvidenceId,
}
