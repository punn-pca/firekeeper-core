/** Reference sent by the chat UI; the Worker validates it before linking an audit. */
export interface HumanDecisionFollowupReference {
  executionId: string;
  auditHash: string;
  responseHash: string;
  decisionHash: string;
  version: number;
}
