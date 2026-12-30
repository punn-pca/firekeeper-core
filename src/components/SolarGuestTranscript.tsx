import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { rehypeTaxonomyBadges } from '../utils/rehypeTaxonomyBadges';
import { solarGuestDemo } from '../content/solarGuestDemo';

export default function SolarGuestTranscript() {
  return (
    <div className="markdown-body mt-3 min-w-0 max-w-full text-sm leading-relaxed [overflow-wrap:anywhere]">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeTaxonomyBadges]}
        components={{
          table: ({ node: _node, ...props }) => (
            <div className="max-w-full overflow-x-auto"><table {...props} /></div>
          ),
        }}
      >{solarGuestDemo.answer}</ReactMarkdown>
    </div>
  );
}
