import React, { useState } from 'react';
import { BookIcon, ClockIcon } from './Icons';

// Render inline bold, italic, and inline code safely as React nodes
function renderInlineMarkdown(text) {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-[#f1f5ef] text-[#0f2d1e] font-mono text-[0.9em] border border-[#dce6d8]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#0f2317]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

// Parse markdown blocks (headings, code blocks, lists, blockquotes, paragraphs)
function parseMarkdownBlocks(markdown) {
  const lines = (markdown || '').split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: 'code', content: codeLines.join('\n') });
      i += 1;
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Headings
    if (line.startsWith('### ')) {
      blocks.push({ type: 'h3', content: line.slice(4).trim() });
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push({ type: 'h2', content: line.slice(3).trim() });
      i += 1;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push({ type: 'h1', content: line.slice(2).trim() });
      i += 1;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('> ')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push({ type: 'quote', content: quoteLines.join(' ') });
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (combine consecutive plain lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('> ') &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'p', content: paraLines.join(' ') });
  }

  return blocks;
}

export default function ArticleReaderViewport({
  title = 'Reading Material',
  content = '',
  durationMinutes = 5
}) {
  const [textSize, setTextSize] = useState('base'); // 'sm' | 'base' | 'lg'

  const effectiveContent =
    content && content.trim().length > 0
      ? content
      : `# ${title}\n\nWelcome to this reading lesson. Instructors can author rich markdown notes, key takeaways, and reference code blocks.\n\n## Key Concepts\n- Structured curriculum delivery helps retain concepts longer.\n- Practice each concept immediately after reading.\n\n> Take notes as you read to strengthen recall before moving to the next lesson.`;

  const wordCount = effectiveContent.trim().split(/\s+/).filter(Boolean).length;
  const estimatedReadMinutes = Math.max(1, Math.ceil(wordCount / 200));
  const blocks = parseMarkdownBlocks(effectiveContent);

  const proseSizeClass =
    textSize === 'sm'
      ? 'text-sm leading-relaxed'
      : textSize === 'lg'
      ? 'text-lg leading-loose'
      : 'text-base leading-relaxed';

  return (
    <div className="bg-white">
      {/* Top Reader Metadata & Typography Controls */}
      <div className="px-6 sm:px-10 py-4 bg-[#fbfcfb] border-b border-[#edf2ea] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#354d3e]">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#eaf4ec] text-[#164e33] font-bold">
            <BookIcon className="w-3.5 h-3.5" />
            <span>Article Reader</span>
          </span>
          <span className="inline-flex items-center gap-1 text-gray-500">
            <ClockIcon className="w-3.5 h-3.5" />
            <span>{estimatedReadMinutes} min read</span>
          </span>
          <span className="text-gray-300">·</span>
          <span className="text-gray-500">{wordCount} words</span>
          {durationMinutes > 0 && (
            <>
              <span className="text-gray-300">·</span>
              <span className="text-gray-500">{durationMinutes}m module target</span>
            </>
          )}
        </div>

        {/* Font Size Comfort Switcher */}
        <div className="inline-flex items-center gap-1 bg-[#f4f7f2] p-1 rounded-full">
          {[
            { id: 'sm', label: 'A-' },
            { id: 'base', label: 'A' },
            { id: 'lg', label: 'A+' }
          ].map((sz) => (
            <button
              key={sz.id}
              type="button"
              onClick={() => setTextSize(sz.id)}
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                textSize === sz.id
                  ? 'bg-[#0f2d1e] text-[#c3f53c]'
                  : 'text-[#55695b] hover:text-[#0f2317]'
              }`}
            >
              {sz.label}
            </button>
          ))}
        </div>
      </div>

      {/* Formatted Typography Body */}
      <article className={`px-6 sm:px-12 py-8 sm:py-10 max-w-3xl mx-auto text-[#263d2f] space-y-5 ${proseSizeClass}`}>
        {blocks.map((block, idx) => {
          if (block.type === 'h1') {
            return (
              <h1
                key={idx}
                className="text-2xl sm:text-3xl font-extrabold text-[#0f2317] tracking-tight pt-2"
              >
                {renderInlineMarkdown(block.content)}
              </h1>
            );
          }
          if (block.type === 'h2') {
            return (
              <h2
                key={idx}
                className="text-xl sm:text-2xl font-bold text-[#0f2317] tracking-tight pt-3 border-b border-[#edf2ea] pb-2"
              >
                {renderInlineMarkdown(block.content)}
              </h2>
            );
          }
          if (block.type === 'h3') {
            return (
              <h3 key={idx} className="text-lg font-bold text-[#164e33] pt-2">
                {renderInlineMarkdown(block.content)}
              </h3>
            );
          }
          if (block.type === 'quote') {
            return (
              <blockquote
                key={idx}
                className="border-l-4 border-[#c3f53c] bg-[#f4faee] px-5 py-3.5 rounded-r-2xl italic text-[#164e33] font-medium"
              >
                {renderInlineMarkdown(block.content)}
              </blockquote>
            );
          }
          if (block.type === 'code') {
            return (
              <pre
                key={idx}
                className="bg-[#0c251b] text-[#e2f5ce] rounded-2xl p-4 sm:p-5 overflow-x-auto text-xs sm:text-sm font-mono leading-relaxed"
              >
                <code>{block.content}</code>
              </pre>
            );
          }
          if (block.type === 'ul') {
            return (
              <ul key={idx} className="list-disc pl-6 space-y-2 marker:text-[#164e33]">
                {block.items.map((item, lIdx) => (
                  <li key={lIdx}>{renderInlineMarkdown(item)}</li>
                ))}
              </ul>
            );
          }
          if (block.type === 'ol') {
            return (
              <ol key={idx} className="list-decimal pl-6 space-y-2 marker:font-bold marker:text-[#164e33]">
                {block.items.map((item, lIdx) => (
                  <li key={lIdx}>{renderInlineMarkdown(item)}</li>
                ))}
              </ol>
            );
          }
          return <p key={idx}>{renderInlineMarkdown(block.content)}</p>;
        })}
      </article>
    </div>
  );
}
