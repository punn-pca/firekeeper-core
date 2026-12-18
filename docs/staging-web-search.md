# Optional Tavily web search on Staging

Use the Tavily **Researcher** plan with pay-as-you-go disabled. Add
`TAVILY_API_KEY` as an encrypted Worker secret on **firekeeper-core-staging**
only. Do not put the key in source, wrangler variables, browser settings, or
chat. Production must remain unconfigured until separately approved.

FIRE KEEPER sends the current search text (with pasted HTTP(S) URLs stripped
and length bounded), not attached files, retrieved documents, memory, or chat
history. Do not enable web search for confidential questions. The Worker calls
Tavily only when the account has web-search access and the toggle is on.
The request uses Basic depth (one credit), no automatic depth increase, no
extraction, and no retry. It never fetches result URLs itself. Thai queries boost Thai-language results.
Explicit requests for original evidence from recognized Thai agencies prefer
those official domains without excluding other sources or making a second API call.

When Tavily is configured, Wikipedia is the fallback if Tavily returns
no usable evidence or fails. Google News RSS is not called in that mode.
Known provider status and whether Wikipedia was used are recorded separately
in the search audit; it does not certify the accuracy of any source.

To verify, use a public Thai query on Staging (for example,
`พยากรณ์อากาศประเทศไทย กรมอุตุนิยมวิทยา`). Verify a non-Wikipedia result,
that its link leads to its source, and that the trace marks Tavily as retrieved.
Repeat with web search off and confirm no external results or provider calls.
Test quota exhaustion using mocks, not by spending real credits.
