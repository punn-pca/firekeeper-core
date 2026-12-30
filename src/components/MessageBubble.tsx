import { getPublishedTurnSources } from '../utils/publicationSources';
import type { HumanDecisionFollowupReference } from '../shared/contracts/humanDecisionFollowup';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import 'katex/dist/katex.min.css';
import { User, Flame, ChevronDown, ChevronUp, Clock, ShieldCheck, Activity, Timer, Paperclip, FileText, FileCode, Database, Eye, X, Printer, Cpu, Copy, Check, Info, Zap, Globe2, Loader2, ExternalLink } from 'lucide-react';
import { AttachedFile, ConversationTurn, PCAState, ความมั่นใจCalibration } from '../types';
import { formatFileSize, getFileCategory, copyToClipboard } from '../utils/fileUtils';
import { markdownToPlainText } from '../utils/markdownToPlainText';
import { estimateTokenCount, calculateTokenCostTHB, calculateActualTokenCost } from '../utils/tokenUtils';
import { getUnfinishedAnswer } from '../utils/readAnalysisStream';
import { preprocessMarkdown } from '../utils/markdownPreprocessor';
import { exportToHtmlReport } from '../utils/exportUtils';
import { CHAT_EXPORT_FORMATS, chatExportBaseName, downloadChatTextExport, type ChatExportFormat } from '../utils/chatFileExport';
import { AndroidTextReportUnavailable } from '../utils/androidReportExport';
import { loadRecordedTurnTrace } from '../utils/offlineTurnTrace';
import { generateการตัดสินใจExecutionTrace, sha256 } from '../utils/executionTraceEngine';
import { InlineExecutionTrace } from './ExecutionTraceModal';
import { TraceJsonExportButton } from './TraceJsonExportButton';
import { useTheme } from '../context/ThemeContext';
import { useModel } from '../context/ModelContext';
import { formatModelTag } from '../utils/modelUtils';
import { recordedModelLabel, measuredDuration } from '../utils/recordedTurnMetrics';
import { getTaxonomyMeta, normalizeTaxonomyType } from '../utils/taxonomyTokens';
import { classifyEvidenceValidity, mapHypothesesForDecision } from '../utils/executiveAnalysis';
import { publicWebUrl } from '../utils/publicWebUrl';
import { HumanDecisionGate } from './HumanDecisionGate';
import { TeamTurnReviewButton } from './TeamTurnReviewButton';
import { WORKSPACE_TURN_REVIEW_SCHEMA } from '../shared/contracts/workspaceTurnReview';
import { fetchWithAuthorization } from '../config/authFetch';

interface MessageBubbleProps {
  turn: ConversationTurn;
  turnIndex?: number;
  previousTurn?: ConversationTurn;
  isAdmin?: boolean;
  reviewActorId?: string;
  teamReviewConversationId?: string;
  onInvestigate?: (notes: string, reference: HumanDecisionFollowupReference) => void;
}

export interface StreamingMessageBubbleProps {
  streamingStage?: string;
  streamingText?: string;
  streamingTokens?: number;
  isTokenEstimated?: boolean;
  onCancel?: () => void;
  onยกเลิก?: () => void;
  modelName?: string;
}

const formatDisplayTime = (isoOrEpoch?: string | number) => {
  if (!isoOrEpoch) return '';
  const d = new Date(isoOrEpoch);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const formatFullDateTime = (isoOrEpoch?: string | number) => {
  if (!isoOrEpoch) return '';
  const d = new Date(isoOrEpoch);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('th-TH', { 
    year: 'numeric', 
    month: 'short', 
    day: 'numeric', 
    hour: '2-digit', 
    minute: '2-digit', 
    second: '2-digit' 
  });
};

const formatDuration = (ms?: number) => {
  if (ms === undefined || ms === null || isNaN(ms) || ms < 0) return '';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(2)} วินาที`;
  const minutes = Math.floor(seconds / 60);
  const remainingSecs = (seconds % 60).toFixed(1);
  return `${minutes} นาที ${remainingSecs} วินาที`;
};

const TAXONOMY_TAG_PATTERN = /(\[[A-Za-z][A-Za-z0-9 _-]*\])/g;

const renderTaxonomyBadges = (children: React.ReactNode, isLight: boolean): React.ReactNode => {
  // Badge only text leaves here. Do not recurse into React elements: parent
  // Markdown components (p/li/td/etc.) and child components (strong/em/a)
  // are rendered separately, and recursive cloning caused the same taxonomy
  // token to be wrapped more than once (nested borders).
  return React.Children.map(children, (child, childIndex) => {
    if (typeof child !== 'string') return child;

    return child.split(TAXONOMY_TAG_PATTERN).map((part, index) => {
      const meta = getTaxonomyMeta(part);
      if (!meta) return part;
      const palette = isLight
        ? {
            color: meta.hex.lightText,
            backgroundColor: meta.hex.lightBg,
            borderColor: meta.hex.lightBorder,
            WebkitTextFillColor: meta.hex.lightText,
          }
        : {
            color: meta.hex.darkText,
            backgroundColor: meta.hex.darkBg,
            borderColor: meta.hex.darkBorder,
            WebkitTextFillColor: meta.hex.darkText,
          };

      return (
        <span
          key={`taxonomy-${childIndex}-${meta.name}-${index}`}
          className="inline-flex items-center rounded-md border px-1.5 py-0.5 mx-0.5 font-mono text-[0.78em] font-bold tracking-wide align-baseline whitespace-nowrap"
          style={palette}
        >
          {meta.type === 'CONTRADICTION' && <span aria-hidden="true" className="mr-1 inline-block h-[.72em] w-[.72em] shrink-0 bg-current [clip-path:polygon(50%_0,100%_100%,0_100%)]" />}
          {meta.label}
        </span>
      );
    });
  });
};

const createMarkdownComponents = (isLight: boolean) => ({
  // Render taxonomy tags at the Markdown leaf nodes too. ReactMarkdown resolves
  // nested formatting (especially **strong**) after the parent component, so
  // relying only on p/li recursion can leave tags unstyled.
  strong: ({ children, node, ...props }: any) => (
    <strong {...props}>{renderTaxonomyBadges(children, isLight)}</strong>
  ),
  em: ({ children, node, ...props }: any) => (
    <em {...props}>{renderTaxonomyBadges(children, isLight)}</em>
  ),
  a: ({ children, node, href, ...props }: any) => {
    // rehype-autolink-headings creates same-page fragment links (href="#...").
    // Keep those links transparent so their parent heading retains its amber palette.
    if (typeof href === 'string' && href.startsWith('#')) {
      return (
        <a {...props} href={href} className="!text-inherit no-underline hover:underline">
          {renderTaxonomyBadges(children, isLight)}
        </a>
      );
    }
    const safeHref = typeof href === 'string' && /^https?:\/\//i.test(href) ? href : undefined;
    return safeHref ? (
      <a
        {...props}
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event: any) => {
          // Keep external links tappable in iOS/iPadOS webviews even when the
          // surrounding chat surface participates in gesture/scroll handling.
          event.stopPropagation();
        }}
        className={`relative z-[1] inline break-all underline underline-offset-2 transition-colors pointer-events-auto cursor-pointer touch-manipulation ${
          isLight ? 'text-sky-700 hover:text-sky-900' : 'text-sky-300 hover:text-sky-200'
        }`}
      >
        {renderTaxonomyBadges(children, isLight)}
        <ExternalLink className="ml-1 inline h-3 w-3 align-baseline" aria-hidden="true" />
      </a>
    ) : (
      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
        {renderTaxonomyBadges(children, isLight)}
      </span>
    );
  },
  table: ({ children, node, ...props }: any) => (
    <div className={`table-responsive-wrapper my-4 sm:my-5 rounded-xl border shadow-md overflow-x-auto max-w-full ${
      isLight ? 'border-slate-300 bg-white shadow-sm' : 'border-slate-700/80 bg-slate-950/90 shadow-lg'
    }`}>
      <table className={`w-full text-left text-xs sm:text-sm border-collapse table-auto min-w-[560px] sm:min-w-full ${
        isLight ? 'text-slate-900' : 'text-slate-200'
      }`} {...props}>
        {children}
      </table>
    </div>
  ),
  thead: ({ children, node, ...props }: any) => (
    <thead className={`font-bold border-b text-xs tracking-wider ${
      isLight ? 'bg-slate-100/90 text-slate-900 border-slate-300' : 'bg-slate-800 text-amber-300 border-slate-600'
    }`} {...props}>
      {children}
    </thead>
  ),
  tbody: ({ children, node, ...props }: any) => (
    <tbody className={`divide-y ${
      isLight ? 'divide-slate-200 bg-white' : 'divide-slate-700 bg-slate-900'
    }`} {...props}>
      {children}
    </tbody>
  ),
  tr: ({ children, node, ...props }: any) => (
    <tr className={`transition-colors ${
      isLight ? 'hover:bg-slate-50' : 'odd:bg-slate-900 even:bg-slate-800/70 hover:bg-slate-700/80'
    }`} {...props}>
      {children}
    </tr>
  ),
  th: ({ children, node, ...props }: any) => (
    <th className={`px-3.5 sm:px-4 py-3 sm:py-3.5 font-bold align-top text-xs uppercase tracking-wider border-r last:border-r-0 whitespace-normal ${
      isLight ? 'text-slate-900 bg-slate-100/90 border-slate-200' : 'text-slate-100 bg-slate-800 border-slate-600'
    }`} {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </th>
  ),
  td: ({ children, node, ...props }: any) => (
    <td className={`px-3.5 sm:px-4 py-3 sm:py-3.5 align-top leading-relaxed text-xs sm:text-sm border-r last:border-r-0 ${
      isLight ? 'text-slate-800 border-slate-200 bg-white' : 'text-slate-100 border-slate-700 bg-transparent'
    }`} {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </td>
  ),
  h1: ({ children, node, ...props }: any) => (
    <h1 className={`text-lg sm:text-xl font-bold mt-5 sm:mt-7 mb-2.5 sm:mb-3 pb-1.5 border-b flex items-center gap-2 ${
      isLight ? 'text-amber-600 border-slate-200' : 'text-amber-400 border-slate-800'
    }`} {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </h1>
  ),
  h2: ({ children, node, ...props }: any) => (
    <h2 className={`text-base sm:text-lg font-bold mt-4 sm:mt-6 mb-2 sm:mb-2.5 flex items-center gap-2 ${
      isLight ? 'text-amber-700' : 'text-amber-300'
    }`} {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </h2>
  ),
  h3: ({ children, node, ...props }: any) => (
    <h3 className={`text-sm sm:text-base font-semibold mt-3.5 sm:mt-5 mb-1.5 sm:mb-2 flex items-center gap-1.5 ${
      isLight ? 'text-sky-700' : 'text-sky-300'
    }`} {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </h3>
  ),
  h4: ({ children, node, ...props }: any) => (
    <h4 className={`text-xs sm:text-sm font-semibold mt-3 sm:mt-4 mb-1.5 ${
      isLight ? 'text-slate-800' : 'text-slate-200'
    }`} {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </h4>
  ),
  p: ({ children, node, ...props }: any) => (
    <p className={`my-2 leading-relaxed text-xs sm:text-base break-words ${
      isLight ? 'text-slate-800' : 'text-slate-200'
    }`} {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </p>
  ),
  ul: ({ children, node, ...props }: any) => (
    <ul className={`my-2 pl-4 sm:pl-5 list-disc space-y-1 text-xs sm:text-base ${
      isLight ? 'text-slate-800' : 'text-slate-200'
    }`} {...props}>
      {children}
    </ul>
  ),
  ol: ({ children, node, ...props }: any) => (
    <ol className={`my-2 pl-4 sm:pl-5 list-decimal space-y-1 text-xs sm:text-base ${
      isLight ? 'text-slate-800' : 'text-slate-200'
    }`} {...props}>
      {children}
    </ol>
  ),
  li: ({ children, node, ...props }: any) => (
    <li className="leading-relaxed" {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </li>
  ),
  blockquote: ({ children, node, ...props }: any) => (
    <blockquote className={`my-2.5 sm:my-3 border-l-4 border-amber-500 pl-3 sm:pl-4 py-1.5 sm:py-2 rounded-r-lg italic text-xs sm:text-sm ${
      isLight ? 'bg-amber-50 border border-amber-200/80 border-l-amber-500 text-amber-900' : 'bg-amber-950/20 text-amber-200/90'
    }`} {...props}>
      {renderTaxonomyBadges(children, isLight)}
    </blockquote>
  ),
  pre: ({ children, node, ...props }: any) => <pre {...props}>{children}</pre>,
  code: ({ node, inline, className, children, ...props }: any) => {
    const match = /language-(\w+)/.exec(className || '');
    const isInline = inline || (!match && typeof children === 'string' && !children.includes('\n'));
    return isInline ? (
      <code className={`px-1.5 py-0.5 rounded font-mono text-[11px] sm:text-xs border break-all ${
        isLight ? 'bg-slate-100 text-amber-800 border-slate-300' : 'bg-slate-800 text-amber-300 border-slate-700'
      }`} {...props}>
        {renderTaxonomyBadges(children, isLight)}
      </code>
    ) : (
      <div className={`my-2.5 sm:my-3 rounded-xl overflow-hidden border max-w-full ${
        isLight ? 'border-slate-300 bg-slate-900' : 'border-slate-800 bg-slate-950'
      }`}>
        <div className="bg-slate-800/80 px-3 py-1 text-[10px] sm:text-[11px] font-mono text-slate-400 border-b border-slate-700 flex justify-between items-center">
          <span>{match ? match[1].toUpperCase() : 'Code Block'}</span>
        </div>
        <div className="p-2.5 sm:p-3 text-[11px] sm:text-xs font-mono text-emerald-300 overflow-x-auto whitespace-pre font-normal max-w-full">
          <code>{children}</code>
        </div>
      </div>
    );
  },
  hr: ({ node, ...props }: any) => <hr className={`my-4 sm:my-5 ${isLight ? 'border-slate-200' : 'border-slate-800'}`} {...props} />,
});


type ExecutiveAnalysisPanelProps = {
  pcaState: NonNullable<ConversationTurn['pcaState']>;
  isLight: boolean;
};

/** Structured executive view backed only by persisted PCA decision data. */
const ExecutiveAnalysisPanel: React.FC<ExecutiveAnalysisPanelProps> = ({ pcaState, isLight }) => {
  const decision = pcaState.decisionObject || pcaState.decision_governance;
  if (!decision) return null;

  const surface = isLight ? 'border-slate-200 bg-white' : 'border-slate-700/80 bg-slate-900';
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const primary = isLight ? 'text-slate-900' : 'text-slate-100';
  const panel = isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-700/70 bg-slate-800/50';
  const evidenceItems = Array.isArray(pcaState.evidence_explorer) ? pcaState.evidence_explorer : [];
  const status = pcaState.evidence_validity_status || classifyEvidenceValidity(evidenceItems);
  const hypotheses = decision.hypotheses?.length ? decision.hypotheses : mapHypothesesForDecision(pcaState.hypotheses_v2 || []);
  const confidenceLabel = decision.confidence?.label || 'UNKNOWN';
  const recommendation = decision.recommendation
    ? decision.options.find((option) => option.id === decision.recommendation?.optionId)
    : undefined;
  const approvalStatus = decision.human_decision?.status || pcaState.human_decision?.status ||
    (decision.escalation_required ? 'HUMAN_REVIEW_REQUIRED' : 'ADVISORY_ONLY');
  const factClaims = Array.isArray(pcaState.fact_claims) ? pcaState.fact_claims : [];
  const decisionGaps = [
    ...(Array.isArray(pcaState.missing_info) ? pcaState.missing_info : []),
    ...(Array.isArray(pcaState.uncertainty) ? pcaState.uncertainty : []),
  ].filter(Boolean);

  const tagTone = (tag: string, verified = false) => {
    const value = String(tag || '').toUpperCase();
    if (['FACT', 'EVIDENCE'].includes(value) && verified) return isLight ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
    if (['FACT', 'EVIDENCE'].includes(value)) return isLight ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-amber-500/40 bg-amber-500/10 text-amber-300';
    if (['USER_CLAIM', 'MODEL_KNOWLEDGE', 'UNVERIFIED'].includes(value)) return isLight ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-sky-500/40 bg-sky-500/10 text-sky-300';
    if (['INFERENCE', 'HYPOTHESIS', 'SCENARIO'].includes(value)) return isLight ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-violet-500/40 bg-violet-500/10 text-violet-300';
    if (value === 'CONTRADICTION') return isLight ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-rose-500/40 bg-rose-500/10 text-rose-300';
    return isLight ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-amber-500/40 bg-amber-500/10 text-amber-300';
  };
  const severityTone = (severity: string) => {
    const value = String(severity || '').toUpperCase();
    if (value === 'HIGH' || value === 'CRITICAL') return isLight ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-rose-500/40 bg-rose-500/10 text-rose-300';
    if (value === 'MEDIUM') return isLight ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-amber-500/40 bg-amber-500/10 text-amber-300';
    return isLight ? 'border-slate-300 bg-slate-100 text-slate-700' : 'border-slate-600 bg-slate-700/60 text-slate-300';
  };

  return (
    <section aria-label="Executive analysis" className={'mb-4 overflow-hidden rounded-2xl border shadow-lg ' + surface}>
      <div className={'flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 ' + (isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-700 bg-slate-950/60')}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold tracking-wide text-amber-500">
            {pcaState.execution_trace?.execution_id || ('DEC-' + String(pcaState.question || pcaState.user_input || 'ANALYSIS').replace(/\s+/g, '').slice(0, 8).toUpperCase())}
          </span>
          <span className={'rounded-md border px-2 py-1 font-mono text-[10px] font-bold ' + (status === 'FULLY_VALID' ? severityTone('LOW') : status === 'PARTIALLY_VALID' ? severityTone('MEDIUM') : severityTone('HIGH'))}>{status}</span>
          <span className={'rounded-md border px-2 py-1 font-mono text-[10px] ' + panel + ' ' + muted}>{pcaState.reasoning_profile || 'PCA ANALYSIS'}</span>
        </div>
        <div className={'text-[10px] font-mono ' + muted}>CONFIDENCE: <strong className={primary}>{confidenceLabel}</strong></div>
      </div>

      <div className="space-y-4 p-4">
        {decision.question && <p className={'text-sm font-semibold leading-relaxed ' + primary}>{decision.question}</p>}

        {factClaims.length > 0 && (
          <div className="space-y-2">
            <h4 className={'text-[10px] font-bold uppercase tracking-widest ' + muted}>Epistemic Classification</h4>
            <div className="space-y-2">
              {factClaims.slice(0, 12).map((claim, index) => (
                <div key={String(claim.classification) + '-' + index} className="flex items-start gap-2">
                  <span className={'shrink-0 rounded border px-1.5 py-1 font-mono text-[9px] font-bold ' + tagTone(claim.classification, claim.verified)}>[{claim.classification}{claim.classification === 'FACT' && !claim.verified ? ' · UNVERIFIED' : ''}]</span>
                  <p className={'min-w-0 text-xs leading-relaxed ' + primary}>{claim.claim}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {(hypotheses.length > 0 || decision.risks?.length > 0) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {hypotheses.length > 0 && (
              <div className={'rounded-xl border p-3 ' + panel}>
                <h4 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-violet-400">Competing Hypotheses</h4>
                <div className="space-y-3">
                  {hypotheses.map((hypothesis, index) => (
                    <div key={hypothesis.id || 'hypothesis-' + index}>
                      <div className="flex items-start gap-2">
                        <strong className="shrink-0 font-mono text-xs text-amber-500">{hypothesis.id || 'H' + (index + 1)}</strong>
                        <p className={'text-xs leading-relaxed ' + primary}>{hypothesis.claim}</p>
                      </div>
                      {hypothesis.qualitativeBasis && <p className={'mt-1 pl-7 text-[10px] leading-relaxed ' + muted}>{hypothesis.qualitativeBasis}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {decision.risks?.length > 0 && (
              <div className={'rounded-xl border p-3 ' + panel}>
                <h4 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-rose-400">Analytical Risk</h4>
                <div className="space-y-3">
                  {decision.risks.map((risk, index) => (
                    <div key={risk.id || 'risk-' + index} className="flex items-start gap-2">
                      <span className={'shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold ' + severityTone(risk.severity)}>{risk.severity}</span>
                      <p className={'text-xs leading-relaxed ' + primary}>{risk.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}


        {evidenceItems.length > 0 && (
          <div className="space-y-2">
            <h4 className={'text-[10px] font-bold uppercase tracking-widest ' + muted}>Evidence &amp; Provenance</h4>
            <div className="space-y-2">
              {evidenceItems.slice(0, 8).map((item, index) => {
                const verified = item.evidence_status === 'VERIFIED' && Boolean(item.source) && Boolean(item.content) && Boolean(item.sourceUrl || item.url || item.locator);
                const itemStatus = verified ? 'VERIFIED' : (item.evidence_status || 'UNVERIFIED');
                return (
                  <div key={item.id || 'evidence-' + index} className={'rounded-lg border p-2 ' + panel}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={'text-xs font-medium ' + primary}>{item.source || 'Unspecified source'}</span>
                      <span className={'rounded border px-1.5 py-0.5 font-mono text-[9px] ' + severityTone(verified ? 'LOW' : itemStatus === 'CONFLICTING' ? 'HIGH' : 'MEDIUM')}>{itemStatus}</span>
                    </div>
                    <p className={'mt-1 text-xs leading-relaxed ' + muted}>{item.content}</p>
                    {(item.sourceUrl || item.url || item.locator) && <p className={'mt-1 break-all text-[10px] ' + muted}>{item.sourceUrl || item.url || item.locator}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {decisionGaps.length > 0 && (
          <div className={'rounded-xl border p-3 ' + panel}>
            <h4 className={'mb-2 text-[10px] font-bold uppercase tracking-widest ' + muted}>Uncertainty &amp; Decision Gaps</h4>
            <ul className={'list-disc space-y-1 pl-4 text-xs leading-relaxed ' + primary}>
              {decisionGaps.slice(0, 8).map((gap, index) => <li key={'gap-' + index}>{gap}</li>)}
            </ul>
          </div>
        )}

        {decision.recommendation && (
          <div className={'rounded-xl border p-3 ' + (isLight ? 'border-amber-300 bg-amber-50/70' : 'border-amber-500/40 bg-amber-500/5')}>
            <h4 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-amber-500">Recommendation</h4>
            {recommendation
              ? <p className={'text-sm font-semibold ' + primary}>{recommendation.text}</p>
              : <p className={'text-xs ' + muted}>Recommendation references an option that is not present in this decision record.</p>}
            <p className={'mt-1 text-xs leading-relaxed ' + primary}>{decision.recommendation.rationale}</p>
          </div>
        )}

        {!decision.recommendation && pcaState.decision && (
          <div className={'rounded-xl border p-3 ' + panel}>
            <h4 className={'mb-2 text-[10px] font-bold uppercase tracking-widest ' + muted}>Decision Posture · Advisory Only</h4>
            <p className={'text-xs leading-relaxed ' + primary}>{pcaState.decision}</p>
            <p className={'mt-1 text-[10px] ' + muted}>ยังไม่มีตัวเลือกที่ถูกระบุเป็น Recommendation ใน DecisionObject จึงไม่เลือกแทนระบบ</p>
          </div>
        )}

        <div className={'rounded-xl border p-3 ' + (isLight ? 'border-amber-400/70 bg-slate-50' : 'border-amber-500/40 bg-slate-950/50')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[10px] font-bold uppercase tracking-widest text-amber-500">Human Authority · AI Assists, Humans Decide</h4>
            <span className={'rounded-md border px-2 py-1 font-mono text-[9px] font-bold ' + (approvalStatus === 'ACCEPTED' ? severityTone('LOW') : severityTone('MEDIUM'))}>{approvalStatus}</span>
          </div>
          <p className={'mt-2 text-xs leading-relaxed ' + muted}>
            {decision.human_decision?.notes || pcaState.human_agency_audit?.summary || 'ข้อเสนอแนะจาก AI ไม่ใช่การอนุมัติ การตัดสินใจยังคงเป็นอำนาจของมนุษย์'}
          </p>
          <p className={'mt-2 text-[10px] ' + muted}>
            {decision.escalation_required ? 'ต้องได้รับการทบทวนจากผู้มีอำนาจก่อนดำเนินการ' : 'ระบบแสดงผลเชิงคำแนะนำเท่านั้น ไม่มีการอนุมัติอัตโนมัติ'}
          </p>
        </div>
      </div>
    </section>
  );
};

export const StreamingMessageBubble: React.FC<StreamingMessageBubbleProps> = (props) => {
  const {
    streamingStage,
    streamingText,
    onCancel,
    onยกเลิก,
  } = props;

  const handleCancel = onยกเลิก || onCancel;
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const statusLabel = streamingText ? 'กำลังเขียนคำตอบ…' : 'กำลังวิเคราะห์…';

  return (
    <div className="my-4 w-full max-w-3xl mx-auto">
      <div className={`rounded-2xl border px-4 py-3 sm:px-5 ${
        isLight ? 'border-slate-200 bg-white text-slate-900' : 'border-slate-800 bg-slate-950/60 text-slate-100'
      }`}>
        <div className="flex items-center justify-between gap-3">
          <span role="status" aria-atomic="true" className={`text-sm font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
            {statusLabel}
          </span>
          {handleCancel && (
            <button
              type="button"
              onClick={handleCancel}
              className={`shrink-0 rounded-md px-2 py-1 text-xs transition-colors ${
                isLight ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-800' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              หยุด
            </button>
          )}
        </div>
        <div
          className={`mt-3 h-1.5 overflow-hidden rounded-full ${isLight ? 'bg-slate-100' : 'bg-slate-800'}`}
          role="progressbar"
          aria-label="ความคืบหน้าการวิเคราะห์"
          aria-valuetext={streamingStage || statusLabel}
        >
          <div className={`analysis-progress-segment h-full w-1/3 rounded-full ${isLight ? 'bg-amber-500' : 'bg-amber-400'}`} />
        </div>
        {streamingText && (
          <div className="mt-4 max-w-full whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed">
            {streamingText}
          </div>
        )}
      </div>
    </div>
  );
};

export const MessageBubble: React.FC<MessageBubbleProps> = React.memo((props) => {
  const { turn } = props;
  const unfinished = turn.role === 'assistant' && !turn.pcaState && getUnfinishedAnswer(turn.content);
  if (!unfinished) return <RecordedMessageBubble {...props} />;
  return (
    <div className="my-4 mx-auto w-full max-w-3xl rounded-2xl border border-amber-500/35 px-4 py-3">
      <p className="text-sm font-semibold">{unfinished.label}</p>
      <p data-answer-content="true" className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed">{unfinished.text}</p>
    </div>
  );
});

const RecordedMessageBubble: React.FC<MessageBubbleProps> = ({ turn, turnIndex, previousTurn, isAdmin = false, reviewActorId, teamReviewConversationId, onInvestigate }) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const markdownComponents = useMemo(() => createMarkdownComponents(isLight), [isLight]);

  const isUser = turn.role === 'user';
  const reviewReference = turn.pcaState as (typeof turn.pcaState & { execution_id?: string; integrity_hash?: string; published_response_sha256?: string; human_decision_followup?: { execution_id: string; version: number; decision_hash: string } });
  const paneId = React.useId();
  const [answerPane, setAnswerPane] = useState<'answer' | 'evidence' | 'trace'>('answer');
  const [restoredTrace, setRestoredTrace] = useState<{ key: string; state?: Partial<PCAState>; missing?: boolean } | null>(null);
  const [traceRetry, setTraceRetry] = useState(0);
  const hasPublicationState = Array.isArray(turn.pcaState?.claim_evidence_matrix) && Array.isArray(turn.pcaState?.publication_sources) && Array.isArray(turn.pcaState?.trace);
  const executionId = reviewReference?.execution_id;
  const auditHash = reviewReference?.integrity_hash;
  const publishedHash = reviewReference?.published_response_sha256;
  const traceKey = !isUser && reviewActorId && executionId && auditHash && publishedHash
    ? JSON.stringify([reviewActorId, executionId, auditHash, publishedHash]) : '';
  const publishedMatches = useMemo(() => !publishedHash || sha256(turn.content) === publishedHash, [publishedHash, turn.content]);
  const needsRestore = Boolean(traceKey && !hasPublicationState && !turn.pcaState?.execution_trace);
  const restoreResult = restoredTrace?.key === traceKey ? restoredTrace : null;
  const showRecordedPanels = answerPane !== 'answer';
  useEffect(() => {
    if (!needsRestore || !publishedMatches || !showRecordedPanels || restoreResult?.state || !executionId || !auditHash || !publishedHash) return;
    const controller = new AbortController();
    async function restore() {
      try {
        const state = await loadRecordedTurnTrace(turn, fetchWithAuthorization, controller.signal);
        if (!state) throw new Error('TRACE_UNAVAILABLE');
        if (!controller.signal.aborted) setRestoredTrace({ key: traceKey, state });
      } catch {
        if (!controller.signal.aborted) setRestoredTrace({ key: traceKey, missing: true });
      }
    }
    void restore();
    return () => controller.abort();
  }, [needsRestore, publishedMatches, showRecordedPanels, executionId, auditHash, publishedHash, traceKey, traceRetry, restoreResult?.state]);
  const traceState = useMemo(() => restoreResult?.state
    ? { ...turn.pcaState, ...restoreResult.state, execution_id: executionId } as PCAState
    : turn.pcaState, [turn.pcaState, restoreResult?.state, executionId]);
  const recordedDataPending = needsRestore && !restoreResult?.state;
  const recordedDataUnavailable = !publishedMatches || recordedDataPending;
  const auditPanelNotice = recordedDataUnavailable && (
    <div className="mt-2 text-sm opacity-80" role="status">
      {!publishedMatches ? 'คำตอบไม่ตรงกับฉบับที่บันทึก จึงไม่แสดง Trace หรือหลักฐานว่าเป็นของคำตอบนี้'
        : restoreResult?.missing ? 'ไม่พบบันทึกต้นทางของคำตอบนี้ หรือบันทึกหมดอายุแล้ว'
        : 'กำลังโหลดบันทึกของคำตอบนี้…'}
      {publishedMatches && restoreResult?.missing && <button type="button" className="ml-2 underline" onClick={() => { setRestoredTrace(null); setTraceRetry(n => n + 1); }}>ลองอีกครั้ง</button>}
    </div>
  );
  const [activePreviewFile, setActivePreviewFile] = useState<AttachedFile | null>(null);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState<ChatExportFormat | null>(null);
  const [exportError, setExportError] = useState('');
  const [viewMode, setViewMode] = useState<'clean' | 'audit'>('clean');
  const [showEpistemicTags, setShowEpistemicTags] = useState(true);
  const [isPublishingAnswer, setIsPublishingAnswer] = useState(false);
  const [publishStatus, setPublishStatus] = useState('');

  const displayContent = useMemo(() => {
    if (isUser || showEpistemicTags) return turn.content || '';

    // Tags are presentation metadata only. Strip the bracketed label while
    // preserving every word around it, including governance/audit sections.
    return (turn.content || '').replace(/\[([^\]\n]+)\]\s*/g, (match, rawTag) =>
      normalizeTaxonomyType(rawTag) ? '' : match
    );
  }, [isUser, showEpistemicTags, turn.content]);

  const handlePublishAnswer = async () => {
    if (isUser || !isAdmin || !turn.content?.trim()) return;
    // Mobile Safari/iPad can make native prompt/confirm dialogs unreliable in
    // installed/PWA-style sessions. The admin-only Post button is already an
    // explicit publish action, so derive the title from the preceding question
    // and publish directly instead of depending on blocking browser dialogs.
    const title = (previousTurn?.role === 'user' ? previousTurn.content : 'บทวิเคราะห์จาก FIREKEEPER')
      .replace(/[#*_>`]/g, '').trim().slice(0, 120) || 'บทวิเคราะห์จาก FIREKEEPER';
    setIsPublishingAnswer(true);
    setPublishStatus('กำลังเผยแพร่…');
    try {
      const response = await fetchWithAuthorization('/api/admin/articles/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, markdown: turn.content, source: 'firekeeper-chat-response' })
      });
      const data: { publicUrl?: string; message?: string; error?: string; issues?: unknown[] } = await response.json();
      if (!response.ok) {
        const details = Array.isArray(data.issues) && data.issues.length ? `: ${data.issues.map(String).join(' • ')}` : '';
        throw new Error(`${data.message || data.error || 'เผยแพร่ไม่สำเร็จ'}${details}`);
      }
      setPublishStatus(data.publicUrl ? `เผยแพร่แล้ว: ${data.publicUrl}` : 'เผยแพร่แล้ว');
    } catch (error: any) {
      setPublishStatus(error?.message || 'เผยแพร่ไม่สำเร็จ');
    } finally {
      setIsPublishingAnswer(false);
    }
  };

  const handleCopy = async () => {
    const success = await copyToClipboard(markdownToPlainText(turn.content));
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const outputTokensVal = turn.pcaState?.telemetry?.outputTokens ?? turn.pcaState?.executive_dashboard?.tokenUsage?.completionTokens ?? null;
  const inputTokensVal = turn.pcaState?.telemetry?.inputTokens ?? turn.pcaState?.executive_dashboard?.tokenUsage?.promptTokens ?? null;
  const calculatedTokens = turn.pcaState?.telemetry?.totalTokens ?? turn.pcaState?.executive_dashboard?.tokenUsage?.totalTokens ?? (inputTokensVal !== null && outputTokensVal !== null ? inputTokensVal + outputTokensVal : 0);
  const isEstimated = turn.isTokenEstimated ?? false;

  const analysisSeqNum = typeof turnIndex === 'number' ? Math.floor(turnIndex / 2) + 1 : ((turn.pcaState as any)?.cycle_count || 1);
  const turnElementId = `turn-container-${typeof turnIndex === 'number' ? `idx-${turnIndex}` : turn.timestamp || 'current'}`;

  const turnTime = turn.timestamp || (turn.pcaState as any)?.end_time || (turn.pcaState as any)?.start_time;
  const displayTime = formatDisplayTime(turnTime);
  const fullDateTime = formatFullDateTime(turnTime);
  const recordedTraceModel = traceState?.execution_trace?.response_text === turn.content
    ? traceState?.execution_trace?.model_name : undefined;
  const assistantModelName = recordedModelLabel(recordedTraceModel || traceState?.llm_model || turn.pcaState?.llm_model || turn.model);

  // Calculate timing & latency between user question and assistant answer
  const userQuestionTime = !isUser 
    ? (turn.userSentTimestamp || (previousTurn?.role === 'user' ? previousTurn.timestamp : undefined) || (turn.pcaState as any)?.start_time)
    : turn.timestamp;
  const displayUserQuestionTime = formatDisplayTime(userQuestionTime);
  const fullUserQuestionTime = formatFullDateTime(userQuestionTime);

  // Browser round trip and Worker analysis interval are different metrics.
  // Historical duration fields may lack source metadata, so label the measured basis.
  const clientDuration = measuredDuration(turn.durationMs);
  const workerDuration = measuredDuration(turn.pcaState?.execution_time_ms);
  const elapsedFromTimestamps = !isUser && userQuestionTime && turnTime
    ? measuredDuration(new Date(turnTime).getTime() - new Date(userQuestionTime).getTime()) : null;
  const responseDurationMs = clientDuration ?? elapsedFromTimestamps ?? workerDuration;
  const durationLabel = clientDuration !== null ? 'เวลาตอบที่บันทึก'
    : elapsedFromTimestamps !== null ? 'ช่วงเวลาถาม–ตอบ'
      : workerDuration !== null ? 'เวลาวิเคราะห์ที่ Worker บันทึก' : 'เวลาตอบ';
  const formattedDuration = responseDurationMs === null ? 'N/A' : formatDuration(responseDurationMs);

  // Prefer the current answer's recorded state. A timestamp supplied by the
  // browser identifies the turn, not Worker processing time.
  const executionTrace = useMemo(() => {
    if (isUser || recordedDataUnavailable) return null;
    if (traceState?.execution_trace && traceState.execution_trace.response_text === turn.content) {
      return traceState.execution_trace;
    }
    return generateการตัดสินใจExecutionTrace({
      userInput: previousTurn?.role === 'user' ? previousTurn.content : traceState?.question || '',
      assistantOutput: turn.content,
      pcaState: traceState,
      modelName: traceState?.llm_model || turn.pcaState?.llm_model || turn.model,
      totalDurationMs: traceState?.execution_time_ms,
      startTimeIso: traceState?.start_time,
      endTimeIso: traceState?.end_time,
    });
  }, [isUser, recordedDataUnavailable, traceState, turn.content, previousTurn, turn.model, turn.pcaState?.llm_model]);

  // Resolve ความมั่นใจ for assistant message using authoritative backend state
  const confidenceData: ความมั่นใจCalibration | null = useMemo(() => {
    if (isUser) return null;
    if (turn.pcaState?.confidence_calibration) {
      return turn.pcaState.confidence_calibration;
    }
    return null;
  }, [isUser, turn.pcaState]);

  // Use the canonical backend execution trace for user-visible provenance.
  // This keeps the chat UI aligned with the immutable audit lineage and avoids
  // re-running claim/evidence linking in the browser.
  const provenanceItems = useMemo(() => {
    if (isUser || recordedDataUnavailable) return [];

    const matrix = traceState?.claim_evidence_matrix ?? executionTrace?.claim_evidence_matrix ?? [];
    const evidence = getPublishedTurnSources(traceState) ?? traceState?.evidence_explorer ?? [];
    const evidenceById = new Map<string, (typeof evidence)[number]>(evidence.map((item) => [item.id, item] as const));

    return matrix.map((claim: any) => {
      const links = Array.isArray(claim?.evidence_links) ? claim.evidence_links : [];
      const sources = links.map((link: any) => {
        const item = evidenceById.get(link?.evidence_id);
        const locator = String(
          link?.source_url_or_locator || item?.sourceUrl || (item && 'locator' in item ? item.locator : '') || (item && 'documentId' in item ? item.documentId : '') || ''
        ).trim();
        return {
          evidenceId: String(link?.evidence_id || item?.id || ''),
          source: String(item?.source || link?.source_name || link?.source || 'แหล่งข้อมูล'),
          locator,
          sourceUrl: String(item?.sourceUrl || (/^https?:\/\/[^\s]+$/i.test(locator) ? locator : '')).trim(),
          citationQuote: String(link?.citation_quote || (item && 'citationQuote' in item ? item.citationQuote : '') || ''),
        };
      }).filter((source: any) => source.evidenceId || source.locator);

      return {
        id: String(claim?.claim_id || ''),
        text: String(claim?.claim_text || ''),
        tag: String(claim?.epistemic_tag || claim?.category || ''),
        status: String(claim?.status || 'UNVERIFIED'),
        rationale: String(claim?.verification_rationale || ''),
        sources,
      };
    }).filter((claim: any) => claim.text);
  }, [isUser, recordedDataUnavailable, executionTrace, traceState]);

  // Retrieved links not cited on a particular claim stay in their own group.
  const traceableProvenanceItems = useMemo(() => {
    if (isUser || recordedDataUnavailable) return [];
    const state = traceState as any;
    const cited = new Set(provenanceItems.flatMap(claim => claim.sources.map(source => source.evidenceId)));
    const seenUrls = new Set(provenanceItems.flatMap(claim => claim.sources.map(source => source.sourceUrl).filter(Boolean)));
    const candidates = getPublishedTurnSources(traceState) ?? (Array.isArray(state?.evidence_explorer) ? state.evidence_explorer : []);
    const unlinked = candidates.flatMap((item: any) => {
      const evidenceId = String(item?.id || item?.evidence_id || '');
      const locator = String(item?.sourceUrl || (item && 'locator' in item ? item.locator : '') || (item && 'documentId' in item ? item.documentId : '') || '').trim();
      const sourceUrl = publicWebUrl(item?.sourceUrl) || publicWebUrl(locator) || '';
      if (!locator || cited.has(evidenceId) || (sourceUrl && seenUrls.has(sourceUrl))) return [];
      if (sourceUrl) seenUrls.add(sourceUrl);
      return [{ evidenceId, locator, sourceUrl, source: String(item?.source || 'แหล่งข้อมูล'),
        citationQuote: String(item?.citationQuote || item?.content || '').slice(0, 200) }];
    });
    return [...provenanceItems, ...(unlinked.length ? [{
      id: 'retrieved-evidence-provenance',
      text: 'แหล่งข้อมูลที่ค้นพบ แต่ยังไม่ผูกกับข้ออ้าง',
      tag: '[EVIDENCE]',
      status: 'UNTESTED',
      rationale: 'เปิดดูต้นฉบับได้ แต่ไม่ได้ถือว่าแหล่งเหล่านี้ยืนยันข้ออ้างใด',
      sources: unlinked,
    }] : [])];
  }, [isUser, recordedDataUnavailable, provenanceItems, traceState]);

  return (
    <div
      id={turnElementId}
      data-fire-keeper-turn="true"
      data-message-role={isUser ? 'user' : 'assistant'}
      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} my-3 sm:my-4 w-full max-w-full sm:max-w-4xl mx-auto`}
    >
      {/* File Lightbox / Preview Modal */}
      {activePreviewFile && (
        <div data-export-ignore="true" className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
          <div className={`border rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden ${
            isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700'
          }`}>
            <div className={`p-3.5 sm:p-4 border-b flex items-center justify-between ${
              isLight ? 'bg-slate-100 border-slate-300' : 'bg-slate-800 border-slate-700'
            }`}>
              <div className="flex items-center space-x-2 min-w-0">
                <Paperclip className="w-4 h-4 text-amber-500 shrink-0" />
                <span className={`font-bold text-xs sm:text-sm truncate ${
                  isLight ? 'text-slate-900' : 'text-amber-300'
                }`}>{activePreviewFile.name}</span>
                <span className={`text-[11px] sm:text-xs font-mono shrink-0 ${
                  isLight ? 'text-slate-500' : 'text-slate-400'
                }`}>({formatFileSize(activePreviewFile.size)})</span>
              </div>
              <button
                type="button"
                onClick={() => setActivePreviewFile(null)}
                className={`p-1.5 rounded-lg transition-all ml-2 shrink-0 ${
                  isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className={`p-3 sm:p-4 overflow-auto flex-1 ${isLight ? 'bg-slate-50' : 'bg-slate-950'}`}>
              {getFileCategory(activePreviewFile.type, activePreviewFile.name) === 'image' && activePreviewFile.dataUrl ? (
                <div className="flex justify-center">
                  <img
                    src={activePreviewFile.dataUrl}
                    alt={activePreviewFile.name}
                    className={`max-h-[60vh] object-contain rounded-xl border ${
                      isLight ? 'border-slate-300' : 'border-slate-800'
                    }`}
                  />
                </div>
              ) : activePreviewFile.textContent ? (
                <pre className={`text-[11px] sm:text-xs font-mono whitespace-pre-wrap leading-relaxed p-3 sm:p-4 rounded-xl border overflow-x-auto max-w-full ${
                  isLight ? 'text-slate-900 bg-white border-slate-300' : 'text-emerald-300 bg-slate-900 border-slate-800'
                }`}>
                  {activePreviewFile.textContent}
                </pre>
              ) : (
                <div className={`text-center py-12 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  <FileText className={`w-12 h-12 mx-auto mb-2 ${isLight ? 'text-slate-400' : 'text-slate-600'}`} />
                  <p className="text-sm font-semibold">ไฟล์ประเภท {activePreviewFile.type}</p>
                  <p className={`text-xs mt-1 ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>ได้รับการประมวลผลผ่าน AI Engine ในฝั่งเซิร์ฟเวอร์เรียบร้อยแล้ว</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Role Avatar & Label Header */}
      <div className={`flex items-center space-x-2 mb-1.5 px-1 max-w-full flex-wrap gap-1 ${isUser ? 'flex-row-reverse space-x-reverse' : 'flex-row'}`}>
        <div
          className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
            isUser
              ? isLight ? 'bg-slate-200 text-slate-700 border border-slate-300' : 'bg-slate-700 text-slate-200 border border-slate-600'
              : 'bg-amber-500/10 text-amber-500 border border-amber-500/25'
          }`}
        >
          {isUser ? <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-200" />}
        </div>
        <span className={`text-[11px] sm:text-xs font-semibold ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
          {isUser ? 'คุณ' : 'FIRE KEEPER'}
        </span>

        {!isUser && (
          <button
            type="button"
            onClick={() => setShowEpistemicTags((visible) => !visible)}
            className={`ml-auto px-2 py-0.5 text-[9px] sm:text-[10px] font-mono rounded border transition-colors ${isLight ? 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200' : 'bg-slate-900 text-slate-400 border-slate-700 hover:bg-slate-800'}`}
            title="แสดงหรือซ่อน Epistemic Tags โดยไม่เปลี่ยนเนื้อหาคำตอบ"
          >
            {showEpistemicTags ? 'ซ่อนป้ายกำกับ' : 'แสดงป้ายกำกับ'}
          </button>
        )}

        {/* User Question Timestamp Badge */}
        {isUser && displayTime && (
          <span 
            className={`px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-mono rounded border flex items-center gap-1 ${
              isLight ? 'bg-slate-100 text-slate-700 border-slate-300' : 'bg-slate-800/90 text-slate-300 border-slate-700/80'
            }`}
            title={`เวลาที่ส่งคำถาม: ${fullDateTime}`}
          >
            <Clock className={`w-3 h-3 ${isLight ? 'text-amber-600' : 'text-amber-400'}`} />
            <span>ถามเมื่อ {displayTime}</span>
          </span>
        )}

        {/* Assistant Response Timestamp Badge */}
        {!isUser && displayTime && (
          <span 
            className={`px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-mono rounded border flex items-center gap-1 ${
              isLight ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-slate-800/80 text-slate-300 border-slate-700/70'
            }`}
            title={`เวลาตอบเสร็จสิ้น: ${fullDateTime}`}
          >
            <Clock className="w-3 h-3 text-slate-400" />
            <span>ตอบเมื่อ {displayTime}</span>
          </span>
        )}

        {/* Assistant Response Duration / Latency Badge */}
        {!isUser && formattedDuration && (
          <span 
            className={`px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-mono rounded border flex items-center gap-1 shadow-sm ${
              isLight ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
            }`}
            title="เวลาตอบที่บันทึกหรือช่วงเวลาถาม–ตอบ ไม่ใช่เวลาเฉพาะ LLM; หากมีเฉพาะข้อมูล Worker จะแสดงเวลาวิเคราะห์ของ Worker"
          >
            <Zap className={`w-3 h-3 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} />
            <span>{durationLabel}: {formattedDuration}</span>
          </span>
        )}

        {isUser && (turn.model || calculatedTokens > 0) && (() => {
          const rawModel = turn.model || turn.pcaState?.llm_model;
          const modelLabel = recordedModelLabel(rawModel);
          const modelName = formatModelTag(rawModel, turn.pcaState?.llm_provider);
          const costInfo = calculatedTokens > 0 ? calculateActualTokenCost(modelName, inputTokensVal, outputTokensVal) : null;
          return (
            <span className={`px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-mono rounded border flex items-center gap-1.5 shadow-sm ${
              isLight ? 'bg-slate-100 text-sky-800 border-slate-300' : 'bg-slate-800 text-sky-300 border-slate-700/80'
            }`} title={costInfo ? `ต้นทุน API: ${costInfo.formattedTHB} (${costInfo.formattedUSD}) [Model: ${costInfo.metadata.model}, In: ${inputTokensVal}, Out: ${outputTokensVal}]` : `โมเดลที่ใช้งาน: ${modelLabel}`}>
              <Cpu className={`w-3 h-3 ${isLight ? 'text-sky-600' : 'text-sky-400'}`} />
              <span>{modelLabel}</span>
              {calculatedTokens > 0 && costInfo && (
                <span className="opacity-80">({calculatedTokens.toLocaleString()} tokens{costInfo.costUSD > 0 ? ` • ${costInfo.formattedTHB}` : ''})</span>
              )}
            </span>
          );
        })()}
        {!isUser && isAdmin && (
          <button
            type="button"
            onClick={handlePublishAnswer}
            disabled={isPublishingAnswer}
            aria-label="เผยแพร่คำตอบเป็นบทความ"
            title="เผยแพร่คำตอบนี้เป็นบทความสาธารณะ"
            className={`ml-auto min-h-11 min-w-11 p-2.5 sm:min-w-0 sm:px-3 rounded-lg border text-sm flex items-center justify-center gap-1.5 transition-all ${isLight ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-emerald-950/40 text-emerald-300 border-emerald-700/60'} disabled:opacity-50`}
          >
            {isPublishingAnswer ? <Loader2 className="w-5 h-5 animate-spin" /> : <Globe2 className="w-5 h-5" />}
            <span>{isPublishingAnswer ? 'กำลังเผยแพร่…' : 'โพสต์'}</span>
          </button>
        )}
        {isUser && (
          <button
            type="button"
            onClick={handleCopy}
            title="คัดลอกข้อความ"
            className={`flex items-center space-x-1 px-1.5 sm:px-2 py-0.5 rounded border text-[9px] sm:text-[10px] transition-all cursor-pointer ${
              isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border-slate-300' : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
            }`}
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
            <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
          </button>
        )}
      </div>

      {publishStatus && !isUser && (
        <div role="status" className={`mb-2 px-2 text-xs ${publishStatus.startsWith('เผยแพร่แล้ว') ? 'text-emerald-500' : 'text-rose-500'}`}>{publishStatus}</div>
      )}

      {/* Message Bubble Body */}
      <div
        className={`fk-answer-surface relative max-w-full sm:max-w-3xl fk-clean-bubble rounded-2xl px-3.5 py-3 sm:px-5 sm:py-4 border text-sm sm:text-base leading-relaxed overflow-hidden break-words w-full ${
          isUser
            ? isLight ? 'bg-slate-100 text-slate-900 border-slate-200' : 'bg-[#20242b] text-slate-100 border-white/10'
            : isLight ? 'bg-transparent text-slate-900 border-transparent' : 'bg-transparent text-slate-100 border-transparent'
        }`}
      >
        {/* Render Attached Files if Present */}
        {turn.attachments && (turn.attachments?.length ?? 0) > 0 && (
          <div className={`mb-4 pb-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-700/70'}`}>
            <span className={`text-xs font-semibold mb-2 flex items-center gap-1.5 ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
              <Paperclip className={`w-3.5 h-3.5 ${isLight ? 'text-amber-600' : 'text-amber-400'}`} />
              ไฟล์แนบในข้อความนี้ ({turn.attachments?.length ?? 0} รายการ):
            </span>
            <div className="flex flex-wrap gap-2 mt-1.5">
              {turn.attachments?.map((att) => {
                const category = getFileCategory(att.type, att.name);
                return (
                  <div
                    key={att.id}
                    onClick={() => setActivePreviewFile(att)}
                    className={`flex items-center gap-2.5 border p-2.5 rounded-xl text-xs cursor-pointer transition-all shadow-md group max-w-xs ${
                      isLight 
                        ? 'bg-slate-50 hover:bg-white border-slate-300 hover:border-amber-500' 
                        : 'bg-slate-900/90 hover:bg-slate-900 border-slate-700 hover:border-amber-500/60'
                    }`}
                  >
                    {category === 'image' && att.dataUrl ? (
                      <img
                        src={att.dataUrl}
                        alt={att.name}
                        className={`w-9 h-9 rounded object-cover border shrink-0 ${isLight ? 'border-slate-300' : 'border-slate-700'}`}
                      />
                    ) : (
                      <div className={`w-9 h-9 rounded border flex items-center justify-center shrink-0 ${isLight ? 'bg-slate-100 border-slate-300' : 'bg-slate-800 border-slate-700'}`}>
                        {category === 'pdf' && <FileText className="w-4 h-4 text-rose-500" />}
                        {category === 'code' && <FileCode className="w-4 h-4 text-emerald-500" />}
                        {category === 'data' && <Database className="w-4 h-4 text-amber-500" />}
                        {category === 'doc' && <FileText className="w-4 h-4 text-sky-500" />}
                        {category === 'text' && <FileText className={`w-4 h-4 ${isLight ? 'text-slate-600' : 'text-slate-300'}`} />}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className={`font-bold truncate text-xs transition-colors ${
                        isLight ? 'text-slate-900 group-hover:text-amber-700' : 'text-slate-200 group-hover:text-amber-300'
                      }`}>
                        {att.name}
                      </p>
                      <p className={`text-[10px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {formatFileSize(att.size)} • <span className={`uppercase font-bold ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>{category}</span>
                      </p>
                    </div>
                    <Eye className={`w-3.5 h-3.5 transition-colors shrink-0 ${isLight ? 'text-slate-400 group-hover:text-amber-600' : 'text-slate-400 group-hover:text-amber-400'}`} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!isUser && turn.pcaState && (
          <ExecutiveAnalysisPanel pcaState={turn.pcaState} isLight={isLight} />
        )}

        {!isUser && (
          <div role="group" aria-label="มุมมองผลวิเคราะห์" data-export-ignore="true" className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-current/15 p-1">
            {([
              ['answer', 'คำตอบ', Flame], ['evidence', 'ที่มาและหลักฐาน', Globe2], ['trace', 'Trace', Activity],
            ] as const).map(([pane, label, Icon]) => (
              <button key={pane} type="button" aria-pressed={answerPane === pane} aria-controls={paneId + '-' + pane}
                onClick={() => setAnswerPane(pane)} className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-1 text-xs font-semibold sm:text-sm ${answerPane === pane ? 'border-orange-500/45 bg-orange-500/15' : 'border-transparent hover:bg-current/5'}`}>
                <Icon aria-hidden="true" className="hidden h-4 w-4 shrink-0 text-orange-500 sm:block" />{label}
              </button>
            ))}
          </div>
        )}
        <div id={paneId + '-answer'} data-answer-pane="true" data-answer-content="true" hidden={!isUser && answerPane !== 'answer'}>
        {/* Full Answer (Displayed Directly) */}
        <div className={`markdown-body ${isLight ? 'light' : 'dark'} max-w-full overflow-x-auto overflow-y-visible break-words w-full`}>
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeSlug, rehypeAutolinkHeadings, rehypeKatex]}
            components={markdownComponents}
          >
            {preprocessMarkdown(displayContent)}
          </ReactMarkdown>
        </div>

        {!isUser && reviewReference?.human_decision_followup && (
          <div className="mt-4 rounded-lg border border-amber-500/30 px-3 py-2 text-xs">
            <p className="font-semibold">การวิเคราะห์ต่อจากคำขอข้อมูลเพิ่มเติม</p>
            <p className="break-all">ต้นทาง: {reviewReference.human_decision_followup.execution_id} · เวอร์ชัน {reviewReference.human_decision_followup.version}</p>
            <details><summary className="cursor-pointer">Parent Decision Hash</summary><p className="font-mono break-all">{reviewReference.human_decision_followup.decision_hash}</p></details>
          </div>
        )}

        {!isUser && reviewActorId && turn.pcaState && (reviewReference?.execution_id && reviewReference.integrity_hash && reviewReference.published_response_sha256 ? (
          <HumanDecisionGate key={reviewActorId + ':' + reviewReference.integrity_hash} executionId={reviewReference.execution_id}
            auditHash={reviewReference.integrity_hash} responseHash={reviewReference.published_response_sha256}
            content={turn.content} isLight={isLight} onInvestigate={onInvestigate} />
        ) : (
          <p className="mt-4 rounded-lg border border-current/15 p-3 text-xs">
            ยังบันทึกการตัดสินใจไม่ได้: คำตอบนี้ไม่มีบันทึกตรวจสอบให้ผูกการตัดสินใจ ลองวิเคราะห์ใหม่หากต้องการบันทึกผล
          </p>
        ))}

        </div>

        {!isUser && <div id={paneId + '-evidence'} data-answer-pane="true" hidden={answerPane !== 'evidence'}>
          <h3 className="font-bold">ที่มาและสถานะหลักฐาน</h3>
          <p className="mt-1 text-xs opacity-75">การมีลิงก์ไม่เท่ากับการยืนยันข้ออ้าง ให้ดูสถานะของแต่ละข้อประกอบ</p>
          {auditPanelNotice}
          {!recordedDataUnavailable && traceableProvenanceItems.length === 0 && <p className="mt-3 rounded-xl border border-current/15 p-3 text-sm">คำตอบนี้ไม่มีข้อมูลที่ผูกข้ออ้างกับหลักฐานให้แสดง</p>}
        {!isUser && Array.isArray((turn.pcaState as any)?.external_evidence) && (turn.pcaState as any).external_evidence.length > 0 && (
          <section className={`mt-4 rounded-xl border overflow-hidden ${isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/50'}`}>
            <div className={`px-3.5 py-3 flex items-center gap-2 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
              <Globe2 className="w-4 h-4 text-amber-500 shrink-0" />
              <span className={`text-xs sm:text-sm font-semibold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>หลักฐานจาก X</span>
              <span className={`ml-auto text-[10px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{(turn.pcaState as any).external_evidence.length} โพสต์</span>
            </div>
            <div className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
              {(turn.pcaState as any).external_evidence.map((item: any, index: number) => {
                const sourceUrl = typeof item?.sourceUrl === 'string' && /^https:\/\/(?:www\.)?x\.com\//i.test(item.sourceUrl) ? item.sourceUrl : '';
                return (
                  <article key={item.id || `x-evidence-${index}`} className="px-3.5 py-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>{item.source || 'X post'}</span>
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-mono font-bold ${isLight ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'}`}>[UNVERIFIED]</span>
                      {item.publishedAt && <time className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{formatFullDateTime(item.publishedAt)}</time>}
                    </div>
                    {item.content && <p className={`text-xs sm:text-sm whitespace-pre-wrap break-words ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{item.content}</p>}
                    {sourceUrl ? (
                      <a href={sourceUrl} target="_blank" rel="noopener noreferrer" onClick={(event: any) => event.stopPropagation()} className={`inline-flex items-center gap-1.5 text-xs underline underline-offset-2 pointer-events-auto touch-manipulation ${isLight ? 'text-sky-700' : 'text-sky-300'}`}>
                        เปิดโพสต์ต้นทาง <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    ) : <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>ไม่มี URL ต้นทางที่ใช้เปิดได้</span>}
                  </article>
                );
              })}
            </div>
            <p className={`px-3.5 py-2 text-[10px] ${isLight ? 'text-slate-500 bg-slate-100' : 'text-slate-400 bg-slate-900'}`}>โพสต์ที่ดึงจาก X เป็นข้อมูลที่ยังไม่ยืนยัน ต้องตรวจสอบกับแหล่งข้อมูลต้นทางก่อนใช้อ้างอิงเป็นข้อเท็จจริง</p>
          </section>
        )}

        {!isUser && (turn.pcaState as any)?.web_search_status && (turn.pcaState as any)?.web_search_status !== 'NOT_REQUESTED' && (
          <section className="mt-4 rounded-xl border border-slate-500/30 px-3.5 py-3 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Globe2 className="w-4 h-4 text-sky-500 shrink-0" />
              หลักฐานจากเว็บ
            </div>
            {Array.isArray((turn.pcaState as any)?.web_evidence) && (turn.pcaState as any).web_evidence.length > 0 ? (
              <>
                <ul className="space-y-1 pl-1">
                  {(turn.pcaState as any).web_evidence.map((item: { id: string; source: string; sourceUrl: string }) =>
                    (typeof item?.sourceUrl === 'string' && (/^https:\/\/(?:news\.google\.com|(?:th|en)\.wikipedia\.org)\//i.test(item.sourceUrl) ||
                      (/^tavily-\d+$/.test(item.id) && publicWebUrl(item.sourceUrl)))) ? (
                      <li key={item.id} className="text-xs">
                        <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className={`underline break-words ${isLight ? 'text-sky-700' : 'text-sky-300'}`}>
                          {item.source}
                        </a>
                      </li>
                    ) : null)}
                </ul>
                {(turn.pcaState as any)?.web_search_sources?.tavily && (turn.pcaState as any).web_search_sources.tavily !== 'RETRIEVED' && (
                  <p className="text-xs opacity-80">{(turn.pcaState as any).web_search_sources.tavily === 'QUOTA_EXHAUSTED'
                    ? 'Tavily ถึงขีดจำกัดการค้นหา แสดงผลจาก Wikipedia แทน'
                    : 'การค้นเว็บทั่วไปไม่มีผลที่ใช้ได้ แสดงผลจาก Wikipedia แทน'}</p>
                )}
                <p className="text-[10px] opacity-70">แหล่งที่ค้นพบยังไม่ใช่ข้อเท็จจริงที่ตรวจสอบแล้ว</p>
              </>
            ) : <p className="text-xs opacity-80">
              {(turn.pcaState as any)?.web_search_sources?.tavily === 'QUOTA_EXHAUSTED'
                ? 'Tavily ถึงขีดจำกัดการค้นหา และไม่พบผลจาก Wikipedia'
                : (turn.pcaState as any).web_search_status === 'UNAVAILABLE'
                  ? 'การค้นเว็บบางแหล่งไม่สำเร็จ และยังไม่มีผลที่ใช้ได้'
                  : 'ไม่พบแหล่งข้อมูลเว็บจากการค้นครั้งนี้'}
            </p>}
          </section>
        )}

        {/* Claim-level provenance: rendered from the same canonical lineage stored in the audit trace. */}
        {!isUser && traceableProvenanceItems.length > 0 && (
          <section className={`mt-4 rounded-xl border overflow-hidden ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/50'
          }`}>
            <div className={`px-3.5 py-3 text-xs sm:text-sm font-semibold flex items-center gap-2 ${
              isLight ? 'text-slate-800 hover:bg-slate-100' : 'text-slate-200 hover:bg-slate-900'
            }`}>
              <Globe2 className="w-4 h-4 text-amber-500 shrink-0" />
              <span>ข้ออ้างที่ตรวจย้อนกลับได้</span>
              <span className={`ml-auto text-[10px] font-mono ${
                isLight ? 'text-slate-500' : 'text-slate-400'
              }`}>{provenanceItems.length} ข้ออ้าง</span>
            </div>
            <div className={`border-t divide-y ${
              isLight ? 'border-slate-200 divide-slate-200' : 'border-slate-800 divide-slate-800'
            }`}>
              {traceableProvenanceItems.map((claim: any, claimIndex: number) => (
                <div key={claim.id || `claim-provenance-${claimIndex}`} className="px-3.5 py-3 space-y-2">
                  <div className="flex flex-wrap items-start gap-2">
                    {claim.tag && (
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                        isLight ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                      }`}>{claim.tag}</span>
                    )}
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-mono ${
                      claim.status === 'SUPPORTED' || claim.status === 'VERIFIED'
                        ? (isLight ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300')
                        : claim.status === 'CONTRADICTED' || claim.status === 'CONFLICTING'
                          ? (isLight ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-rose-500/40 bg-rose-500/10 text-rose-300')
                          : (isLight ? 'border-slate-300 bg-white text-slate-600' : 'border-slate-700 bg-slate-900 text-slate-400')
                    }`}>{claim.status}</span>
                    <p className={`min-w-0 flex-1 text-xs sm:text-sm leading-relaxed ${
                      isLight ? 'text-slate-800' : 'text-slate-200'
                    }`}>{claim.text}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {claim.sources.length === 0 && (
                      <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] sm:text-[11px] ${
                        isLight ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      }`}>
                        ยังไม่มีแหล่งข้อมูลที่ผูกกับข้อนี้
                      </span>
                    )}
                    {claim.sources.map((source: any, sourceIndex: number) => {
                      const rawSourceUrl = String(source.sourceUrl || '').trim();
                      const rawLocator = String(source.locator || '').trim();
                      // Navigation and claim verification are separate. Prefer the
                      // canonical retrieval URL whenever the backend supplied one; only
                      // fall back to locator when the locator itself is an explicit URL.
                      const resolvedUrl = publicWebUrl(rawSourceUrl) || publicWebUrl(rawLocator) || '';
                      const label = source.source || source.evidenceId || `Source ${sourceIndex + 1}`;
                      return resolvedUrl ? (
                        <a
                          key={`${source.evidenceId || claimIndex}-${sourceIndex}`}
                          href={resolvedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(event) => event.stopPropagation()}
                          title={source.citationQuote || resolvedUrl}
                          className={`relative z-[1] inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-[10px] sm:text-[11px] transition-colors pointer-events-auto cursor-pointer touch-manipulation ${
                            isLight
                              ? 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                              : 'border-sky-500/30 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
                          }`}
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{label}</span>
                        </a>
                      ) : (
                        <span
                          key={`${source.evidenceId || claimIndex}-${sourceIndex}`}
                          title={source.citationQuote || source.locator}
                          className={`inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-[10px] sm:text-[11px] ${
                            isLight ? 'border-slate-200 bg-white text-slate-600' : 'border-slate-700 bg-slate-900 text-slate-400'
                          }`}
                        >
                          <Database className="w-3 h-3 shrink-0" />
                          <span className="truncate">{label} · ไม่พบต้นฉบับที่ตรวจสอบได้</span>
                        </span>
                      );
                    })}
                  </div>
                  {claim.rationale && (
                    <p className={`text-[10px] sm:text-[11px] leading-relaxed ${
                      isLight ? 'text-slate-500' : 'text-slate-500'
                    }`}>{claim.rationale}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        </div>}

        {!isUser && <div id={paneId + '-trace'} data-answer-pane="true" hidden={answerPane !== 'trace'}>
          <h3 className="font-bold">Execution Trace</h3>
          {auditPanelNotice}
          {!recordedDataUnavailable && !executionTrace?.runtime_stages?.length && (
            <p className="mt-2 text-sm opacity-75">ไม่มีข้อมูลช่วงเวลาที่บันทึกจากการรันจริง: N/A</p>
          )}
          {!recordedDataUnavailable && executionTrace && traceState?.execution_trace !== executionTrace && (
            <p className="mt-2 text-sm opacity-75">ผังนี้สร้างจากคำตอบ ไม่ใช่บันทึกการรันจริง</p>
          )}
          {answerPane === 'trace' && executionTrace && (
            <>
              <div className="mt-3"><TraceJsonExportButton key={executionTrace.execution_id} trace={executionTrace} recorded={traceState?.execution_trace === executionTrace} /></div>
              <InlineExecutionTrace trace={executionTrace} />
            </>
          )}
        </div>}

        {!isUser && teamReviewConversationId && reviewActorId && previousTurn?.role === 'user'
          && executionId && auditHash && publishedHash && publishedMatches && (
          <TeamTurnReviewButton key={reviewActorId + ':' + teamReviewConversationId + ':' + executionId + ':' + publishedHash}
            actorId={reviewActorId} reference={{ schema: WORKSPACE_TURN_REVIEW_SCHEMA,
              conversationId: teamReviewConversationId, executionId, auditHash, responseHash: publishedHash,
              questionHash: sha256(previousTurn.content) }}
            question={previousTurn.content} answer={turn.content} />
        )}
        {/* Assistant Footer & Human Agency ตรวจสอบย้อนหลัง Indicator */}
        {!isUser && (
          <div className={`mt-4 pt-3 border-t flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs w-full ${
            isLight ? 'border-slate-200' : 'border-slate-800/80'
          }`}>
            <div className="flex items-center flex-wrap gap-2 text-[11px] font-mono w-full sm:w-auto">
              <span className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-medium whitespace-nowrap ${
                isLight ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-emerald-950/60 border-emerald-500/30 text-emerald-300'
              }`}>
                🛡️ Human Agency: Advisory
              </span>
              <span className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10.5px] whitespace-nowrap ${
                isLight ? 'bg-slate-100 text-amber-800 border-slate-300' : 'bg-slate-800 text-amber-300 border-slate-700/80'
              }`} title={`โมเดลที่บันทึก: ${assistantModelName}`}>
                <Cpu className={`w-3 h-3 ${isLight ? 'text-amber-600' : 'text-amber-400'}`} />
                <span>{assistantModelName}</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto" data-export-ignore="true">
              {CHAT_EXPORT_FORMATS.map(format => (
                <button
                  key={format}
                  type="button"
                  data-export-ignore="true"
                  disabled={exporting !== null}
                  onClick={async () => {
                    const precedingQuestion = previousTurn?.role === 'user' ? previousTurn : undefined;
                    const snapshot = precedingQuestion ? [precedingQuestion, turn] : [turn];
                    const fetchRecordedTrace = reviewActorId ? fetchWithAuthorization : undefined;
                    setExporting(format);
                    setExportError('');
                    try {
                      if (format === 'html') {
                        await exportToHtmlReport(snapshot, turn.pcaState || null, [], {
                          includeConversation: true, includePcaState: true, includeMemories: false, includeTrace: true,
                          offlineChat: {
                            startIndex: turnIndex === undefined ? undefined : turnIndex - (precedingQuestion ? 1 : 0),
                            fetchRecordedTrace,
                          },
                        }, chatExportBaseName(snapshot, 'turn'), analysisSeqNum);
                      } else {
                        await downloadChatTextExport(snapshot, 'turn', format, fetchRecordedTrace);
                      }
                    } catch (error) {
                      setExportError(error instanceof AndroidTextReportUnavailable
                        ? 'แอป Android รุ่นนี้ยังไม่รองรับ MD/TXT กรุณาเปิดเว็บใน Chrome เพื่อส่งออก'
                        : 'ส่งออกไม่สำเร็จ กรุณาลองใหม่');
                    } finally { setExporting(null); }
                  }}
                  title={'ส่งออกคำถามและคำตอบ ' + format.toUpperCase()}
                  aria-label={'ส่งออกข้อความนี้ ' + format.toUpperCase()}
                  className={`flex items-center justify-center gap-1 px-3 py-2 rounded-lg border transition-all text-xs cursor-pointer min-h-[40px] whitespace-nowrap disabled:opacity-50 ${isLight
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'}`}
                >
                  <FileText className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>{exporting === format ? 'กำลังส่งออก' : format.toUpperCase()}</span>
                </button>
              ))}
              <button
                type="button"
                data-export-ignore="true"
                onClick={handleCopy}
                title="คัดลอกข้อความ"
                className={`flex items-center justify-center space-x-1 px-3 py-2 rounded-lg border transition-all text-xs cursor-pointer min-h-[40px] whitespace-nowrap ${
                  isLight 
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300' 
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                }`}
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Copy className="w-4 h-4 text-slate-400 shrink-0" />}
                <span className="whitespace-nowrap">{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
              </button>
              {exportError && <p role="alert" className="col-span-2 w-full text-amber-600 text-xs whitespace-normal">{exportError}</p>}
            </div>
          </div>
        )}
      </div>

    </div>
  );
};
