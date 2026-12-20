import { sanitizeErrorForLog } from '../security/sanitizeError';
import { performWebSearch } from './webSearch';
import { deepWebRetrieve } from './webAccess';
import { getCurrentDateISO, isTemporallyRelevantSource, calculateSourceAuthorityScore, type TemporalDetectionResult, type TemporalRetrievalResult } from '../../shared/governance/temporalGrounding';
import type { EvidenceItem } from '../../types';
export * from '../../shared/governance/temporalGrounding';

/**
 * External authoritative retrieval for temporal-sensitive queries
 */
export async function retrieveCurrentAuthoritativeEvidence(
  query: string,
  detection: TemporalDetectionResult,
  options?: { searchEnabled?: boolean }
): Promise<TemporalRetrievalResult> {
  const nowISO = getCurrentDateISO();
  const nowFull = new Date().toISOString();
  const searchEnabled = options?.searchEnabled ?? true;

  if (!searchEnabled) {
    return {
      success: false,
      verified: false,
      retrievedAt: nowFull,
      confidence: 'UNVERIFIED',
      statusMessage: 'Search Mode ปิดอยู่: ข้ามการตรวจสอบสถานะปัจจุบันจากแหล่งข้อมูลภายนอกตามการตั้งค่าของผู้ใช้'
    };
  }

  if (!detection.isTemporalSensitive) {
    return {
      success: false,
      verified: false,
      retrievedAt: nowFull,
      confidence: 'UNVERIFIED',
      statusMessage: 'คำถามไม่จัดอยู่ในกลุ่มอ่อนไหวต่อเวลา ไม่จำเป็นต้องบังคับค้นหาสด'
    };
  }

  const searchTerm = detection.suggestedSearchQuery || query;

  try {
    // 1. First attempt Deep Web Access (Fetches destination article body, verifies dates & sources)
    if (options?.searchEnabled !== false) {
      const deepResult = await deepWebRetrieve(searchTerm, {
        maxSearchResults: 5,
        maxArticlesToFetch: 3,
        targetDateISO: detection.targetDate,
        maxPublicationAgeDays: 7,
        forceFresh: true,
      });

      if (deepResult.hasSummaryEligibleEvidence && deepResult.articles.length > 0) {
        const topArt = deepResult.articles.find((a) => a.summary_eligible) || deepResult.articles[0];
        const authorityScore = calculateSourceAuthorityScore(topArt.title, topArt.canonical_url);
        const isRecent = isTemporallyRelevantSource(topArt.published_at, detection.targetDate);

        const evidenceItem: EvidenceItem = {
          id: `EV-TEMP-LIVE-${Date.now()}`,
          source: `${topArt.publisher} - ${topArt.title}`,
          content: topArt.body.slice(0, 800) || topArt.snippet,
          // Content quality is a retrieval-quality signal, not measured evidence
          // credibility. Temporal freshness also does not establish verification.
          credibilityScore: undefined,
          reliabilityScore: undefined,
          strength: undefined,
          type: 'Empirical',
          sourceUrl: topArt.canonical_url,
          citationQuote: topArt.snippet.slice(0, 150),
          locator: `Deep Web Grounding: ${topArt.title} [${topArt.publisher}]`,
        };

        return {
          success: true,
          verified: isRecent,
          evidence: evidenceItem,
          sourceTitle: topArt.title,
          sourceUrl: topArt.canonical_url,
          publishedAt: topArt.published_at,
          retrievedAt: nowFull,
          snippet: topArt.snippet,
          confidence: 'UNVERIFIED',
          statusMessage: `พบหลักฐานสดจากเว็บจริงและตรวจสอบความใหม่แล้ว แต่ยังไม่ถือว่า VERIFIED จนกว่าจะผ่าน evidence verification: ${topArt.title} (${topArt.publisher})`,
          authorityScore,
        };
      }
    }

    // Fallback attempt multi-source live Web Search snippets
    const webResult = await performWebSearch(searchTerm, { maxResults: 5 });
    const topWeb = webResult.results.find((item) => isTemporallyRelevantSource(item.publishedAt, detection.targetDate));
    if (topWeb) {
      const authorityScore = calculateSourceAuthorityScore(topWeb.title, topWeb.url);
      const isRecent = isTemporallyRelevantSource(topWeb.publishedAt, detection.targetDate);

      const evidenceItem: EvidenceItem = {
        id: `EV-TEMP-LIVE-${Date.now()}`,
        source: `${topWeb.sourceDomain} - ${topWeb.title}`,
        content: topWeb.snippet,
        // Search ranking/domain authority must not become evidence credibility.
        credibilityScore: undefined,
        reliabilityScore: undefined,
        strength: undefined,
        type: 'Empirical',
        sourceUrl: topWeb.url,
        citationQuote: topWeb.snippet.slice(0, 150),
        locator: `Web Grounding: ${topWeb.title} [${topWeb.sourceDomain}]`
      };

      return {
        success: true,
        verified: isRecent,
        evidence: evidenceItem,
        sourceTitle: topWeb.title,
        sourceUrl: topWeb.url,
        publishedAt: topWeb.publishedAt,
        retrievedAt: nowFull,
        snippet: topWeb.snippet,
        confidence: 'UNVERIFIED',
        statusMessage: `พบผลค้นหาสดและตรวจสอบความใหม่แล้ว แต่ search snippet ยังไม่ถือว่า VERIFIED: ${topWeb.title} (${topWeb.sourceDomain})`,
        authorityScore
      };
    }

    // 2. Fallback to Wikipedia OpenSearch
    const openSearchUrl = `https://th.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(searchTerm)}&limit=3&namespace=0&format=json`;
    const searchRes = await fetch(openSearchUrl, {
      headers: { 'User-Agent': 'FireKeeperCognitiveArchitecture/3.0 (temporal-grounding; punn.firekeeper@proton.me)' },
      signal: AbortSignal.timeout(4000)
    });

    if (searchRes.ok) {
      const searchData = await searchRes.json();
      const titles: string[] = searchData[1] || [];
      const urls: string[] = searchData[3] || [];

      if (titles.length > 0) {
        const topTitle = titles[0];
        const pageUrl = urls[0] || `https://th.wikipedia.org/wiki/${encodeURIComponent(topTitle)}`;

        const summaryUrl = `https://th.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle)}`;
        const summaryRes = await fetch(summaryUrl, {
          headers: { 'User-Agent': 'FireKeeperCognitiveArchitecture/3.0 (temporal-grounding; punn.firekeeper@proton.me)' },
          signal: AbortSignal.timeout(4000)
        });

        if (summaryRes.ok) {
          const summaryData = await summaryRes.json();
          const extract = summaryData.extract || '';
          const timestamp = summaryData.timestamp || '';

          if (extract.trim().length > 20) {
            // A revision timestamp indicates page activity, not the publication date of its claims.
            const authorityScore = calculateSourceAuthorityScore('Wikipedia (TH)', pageUrl);

            const evidenceItem: EvidenceItem = {
              id: `EV-TEMP-LIVE-${Date.now()}`,
              source: `Wikipedia (TH) - ${topTitle}`,
              content: extract,
              // Retrieval from Wikipedia establishes provenance only; claim-level
              // credibility/strength remain unmeasured until verification.
              credibilityScore: undefined,
              strength: undefined,
              type: 'Empirical',
              sourceUrl: pageUrl,
              citationQuote: extract.slice(0, 150),
              locator: `Wikipedia: ${topTitle} [Revision: ${timestamp || 'unknown'}]`
            };

            return {
              success: true,
              // A Wikipedia revision timestamp does not verify the current claim.
              verified: false,
              evidence: evidenceItem,
              sourceTitle: `สารานุกรมวิกิพีเดียไทย: ${topTitle}`,
              sourceUrl: pageUrl,
              publishedAt: timestamp || undefined,
              retrievedAt: nowFull,
              snippet: extract,
              confidence: 'UNVERIFIED',
              statusMessage: `ตรวจสอบพบแหล่งข้อมูลเปิด: ${topTitle} (แก้ไขล่าสุด: ${timestamp || 'ไม่ระบุ'})`,
              authorityScore
            };
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Temporal Grounding] External search failed or timed out:', sanitizeErrorForLog(err));
  }

  return {
    success: false,
    verified: false,
    retrievedAt: nowFull,
    confidence: 'UNVERIFIED',
    statusMessage: `ไม่พบหลักฐานภายนอกที่เป็นปัจจุบัน (${nowISO}) สำหรับประเด็นดังกล่าว จึงต้องระบุเป็น [UNVERIFIED]`
  };
}

