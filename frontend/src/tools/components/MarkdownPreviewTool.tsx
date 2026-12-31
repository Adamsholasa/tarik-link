import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Download } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText, triggerBlobDownload } from '../utils/browserHelpers';

const SAMPLE_MARKDOWN = `# Catatan Rilis Tarik-Link

Aplikasi ini mendukung **Downloader** dan *20 Tools Client-Side* langsung di browser.

> Semua catatan diproses secara aman tanpa eksekusi HTML mentah.

## Fitur Utama

* Analisis tautan cepat dengan \`POST /api/inspect\`
* Tautan aman [Kunjungi Situs](https://tarik-link.vercel.app)

\`\`\`ts
const status = "siap digunakan";
console.log(status);
\`\`\`
`;

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\n]+\))/g;
  let lastIndex = 0;
  let idx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }

    const raw = match[0];
    const key = `${keyPrefix}-${idx}`;
    idx += 1;

    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={key}
          className="font-mono-tabular rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[0.88em] text-[var(--text-primary)]"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(<strong key={key}>{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(<em key={key}>{raw.slice(1, -1)}</em>);
    } else if (raw.startsWith('[')) {
      const linkMatch = raw.match(/^\[([^\]\n]+)\]\(([^)\n]+)\)$/);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        tokens.push(
          <a
            key={key}
            href={linkMatch[2].trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[var(--accent)] underline underline-offset-2 hover:text-[var(--accent-hover)]"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        tokens.push(raw);
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

function renderSafeMarkdownBlocks(source: string): ReactNode[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      blocks.push(
        <pre
          key={`code-${i}`}
          className="font-mono-tabular overflow-x-auto rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-3 text-xs leading-relaxed text-[var(--text-primary)]"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInlineMarkdown(headingMatch[2], `h-${i}`);
      if (level === 1) {
        blocks.push(
          <h3 key={`h1-${i}`} className="text-xl font-bold text-[var(--text-primary)]">
            {content}
          </h3>,
        );
      } else if (level === 2) {
        blocks.push(
          <h4 key={`h2-${i}`} className="text-lg font-bold text-[var(--text-primary)]">
            {content}
          </h4>,
        );
      } else {
        blocks.push(
          <h5 key={`h3-${i}`} className="text-base font-bold text-[var(--text-primary)]">
            {content}
          </h5>,
        );
      }
      i += 1;
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="border-[var(--border-soft)]" />);
      i += 1;
      continue;
    }

    if (line.trimStart().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-4 border-[var(--accent)] bg-[var(--bg-subtle)] px-3.5 py-2 text-sm italic text-[var(--text-primary)]"
        >
          {quoteLines.map((q, qIdx) => (
            <Fragment key={qIdx}>
              {qIdx > 0 && <br />}
              {renderInlineMarkdown(q, `bq-${i}-${qIdx}`)}
            </Fragment>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5 text-sm text-[var(--text-primary)]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-5 text-sm text-[var(--text-primary)]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !lines[i].trimStart().startsWith('>') &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="text-sm leading-relaxed text-[var(--text-primary)]">
        {renderInlineMarkdown(paraLines.join(' '), `p-${i}`)}
      </p>,
    );
  }

  return blocks;
}

export default function MarkdownPreviewTool() {
  const [markdown, setMarkdown] = useState(SAMPLE_MARKDOWN);
  const [mobileTab, setMobileTab] = useState<'write' | 'preview'>('write');
  const [copied, setCopied] = useState(false);

  const renderedBlocks = useMemo(() => renderSafeMarkdownBlocks(markdown), [markdown]);

  const handleCopy = async () => {
    if (!markdown.trim()) {
      return;
    }
    if (await copyPlainText(markdown)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  const handleDownloadMd = () => {
    triggerBlobDownload(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), 'dokumen.md');
  };

  return (
    <SpotlightCard className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Mode editor Markdown mobile" className="flex gap-2 lg:hidden">
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'write'}
            onClick={() => setMobileTab('write')}
            className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold ${
              mobileTab === 'write'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
            }`}
          >
            Tulis
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'preview'}
            onClick={() => setMobileTab('preview')}
            className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold ${
              mobileTab === 'preview'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
            }`}
          >
            Pratinjau
          </button>
        </div>

        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!markdown.trim()}
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>Salin Markdown</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh .md</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={mobileTab === 'write' ? 'block' : 'hidden lg:block'}>
          <label
            htmlFor="md-editor-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Sumber Markdown
          </label>
          <textarea
            id="md-editor-input"
            rows={14}
            spellCheck={false}
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            placeholder="Tulis Markdown di sini..."
            className="font-mono-tabular w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
          />
        </div>

        <div className={mobileTab === 'preview' ? 'block' : 'hidden lg:block'}>
          <p className="mb-1.5 text-sm font-semibold text-[var(--text-primary)]">
            Pratinjau Aman (Anti-XSS)
          </p>
          <div
            aria-label="Pratinjau hasil Markdown"
            className="min-h-[320px] space-y-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4"
          >
            {renderedBlocks.length > 0 ? (
              renderedBlocks
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">
                Ketik Markdown di editor untuk melihat pratinjau.
              </p>
            )}
          </div>
        </div>
      </div>
    </SpotlightCard>
  );
}
