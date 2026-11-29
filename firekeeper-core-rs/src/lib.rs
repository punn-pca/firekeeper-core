pub mod evidence;
pub mod error;
pub mod verification;

pub use evidence::{Claim, Evidence, EvidenceLink, EvidenceRelation};
pub use error::CoreError;
pub use verification::{govern_claim, VerificationMethod, VerificationResult, VerificationStatus};
