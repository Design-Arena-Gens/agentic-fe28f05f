'use client';

import { useCallback, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import styles from './ai-blueprint-organizer.module.css';

type KCSRawEntry =
  | string
  | number
  | boolean
  | null
  | { [key: string]: KCSRawEntry }
  | KCSRawEntry[];

type KCSChunk = {
  id: string;
  sourceId: string;
  order: number;
  content: string;
  charCount: number;
  tokenEstimate: number;
  tags: string[];
  metadata: Record<string, unknown>;
};

const CHUNK_SIZE = 600;

const normaliseLine = (line: string) => line.trim();

const autoMarkdown = (input: string) => {
  const lines = input.split(/\r?\n/).map(normaliseLine).filter(Boolean);
  if (!lines.length) return '';
  if (lines.length === 1) {
    return lines[0];
  }
  return lines.map((line) => {
    if (/^[*-]\s/.test(line)) return line;
    if (/^\d+\.\s/.test(line)) return line;
    return `- ${line}`;
  }).join('\n');
};

const flattenEntry = (entry: KCSRawEntry): string => {
  if (entry === null || entry === undefined) return '';
  if (typeof entry === 'string') return entry;
  if (typeof entry === 'number' || typeof entry === 'boolean') return String(entry);
  if (Array.isArray(entry)) {
    return entry.map((value) => flattenEntry(value)).filter(Boolean).join('\n');
  }
  if (entry && typeof entry === 'object') {
    const parts: string[] = [];
    const objectEntry = entry as Record<string, KCSRawEntry>;
    for (const [key, value] of Object.entries(objectEntry)) {
      if (value === null || value === undefined) continue;
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        parts.push(`${key}: ${value}`);
      } else {
        const nested = flattenEntry(value);
        if (nested) {
          parts.push(`${key} -> ${nested}`);
        }
      }
    }
    return parts.join('\n');
  }
  return '';
};

const inferTags = (entry: KCSRawEntry): string[] => {
  if (typeof entry === 'string') return ['text'];
  if (typeof entry === 'number') return ['numeric'];
  if (typeof entry === 'boolean') return ['boolean'];
  if (entry === null) return ['null'];
  if (Array.isArray(entry)) return ['list'];
  if (entry && typeof entry === 'object') {
    const keys = Object.keys(entry as Record<string, KCSRawEntry>);
    if (!keys.length) return ['empty'];
    return keys.slice(0, 4);
  }
  return ['misc'];
};

const chunkText = (content: string) => {
  const chunks: { content: string; start: number; end: number }[] = [];
  let pointer = 0;
  while (pointer < content.length) {
    const slice = content.slice(pointer, pointer + CHUNK_SIZE);
    const safeBreak = slice.lastIndexOf('\n\n');
    if (safeBreak > 120) {
      const chunkContent = slice.slice(0, safeBreak);
      chunks.push({
        content: chunkContent.trim(),
        start: pointer,
        end: pointer + safeBreak
      });
      pointer += safeBreak;
    } else {
      chunks.push({
        content: slice.trim(),
        start: pointer,
        end: pointer + slice.length
      });
      pointer += slice.length;
    }
  }
  return chunks;
};

const estimateTokens = (content: string) => Math.max(1, Math.round(content.split(/\s+/).length));

const dedupe = (values: string[]) => Array.from(new Set(values.map((value) => value.toLowerCase())));

const parseKCSInput = (raw: string): KCSRawEntry[] => {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed as KCSRawEntry[];
    return [parsed as KCSRawEntry];
  } catch {
    const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const entries: KCSRawEntry[] = [];
    for (const line of lines) {
      try {
        entries.push(JSON.parse(line));
      } catch {
        entries.push(line);
      }
    }
    return entries;
  }
};

const createChunks = (entries: KCSRawEntry[]) => {
  const chunks: KCSChunk[] = [];
  entries.forEach((entry, entryIndex) => {
    const sourceId = `entry-${entryIndex + 1}`;
    const baseText = flattenEntry(entry);
    const tags = inferTags(entry);
    const chunked = chunkText(baseText);
    chunked.forEach((chunk, chunkIndex) => {
      const id = `${sourceId}-chunk-${chunkIndex + 1}`;
      const metadata: Record<string, unknown> = {
        chunkIndex,
        entryIndex,
        startOffset: chunk.start,
        endOffset: chunk.end,
        sourceTags: tags
      };
      chunks.push({
        id,
        sourceId,
        order: chunks.length + 1,
        content: chunk.content,
        charCount: chunk.content.length,
        tokenEstimate: estimateTokens(chunk.content),
        tags: dedupe([...tags, chunk.content.length > 400 ? 'long-form' : 'snippet']),
        metadata
      });
    });
  });
  return chunks;
};

const downloadFile = (filename: string, content: string) => {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
};

export const AIBlueprintOrganizer = () => {
  const [irInput, setIrInput] = useState('');
  const [irMarkdown, setIrMarkdown] = useState('');
  const [kcsInput, setKcsInput] = useState('');
  const [kcsChunks, setKcsChunks] = useState<KCSChunk[]>([]);
  const [kcsEntries, setKcsEntries] = useState<KCSRawEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleIrSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const markdown = autoMarkdown(irInput);
    setIrMarkdown(markdown);
  };

  const handleKcsProcess = useCallback(
    (source: string) => {
      try {
        const entries = parseKCSInput(source);
        const chunks = createChunks(entries);
        setKcsEntries(entries);
        setKcsChunks(chunks);
        setError(null);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to process KCS payload.';
        setError(message);
        setKcsEntries([]);
        setKcsChunks([]);
      }
    },
    []
  );

  const handleKcsSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handleKcsProcess(kcsInput);
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setKcsInput(text);
    handleKcsProcess(text);
  };

  const exportJson = () => {
    downloadFile(
      'kcs-chunks.json',
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          chunkCount: kcsChunks.length,
          entries: kcsChunks
        },
        null,
        2
      )
    );
  };

  const exportJsonl = () => {
    const payload = kcsChunks.map((chunk) => JSON.stringify(chunk)).join('\n');
    downloadFile('kcs-chunks.jsonl', payload);
  };

  const kcsSummary = useMemo(() => {
    if (!kcsChunks.length) return null;
    const totalTokens = kcsChunks.reduce((sum, chunk) => sum + chunk.tokenEstimate, 0);
    const averageTokens = Math.round(totalTokens / kcsChunks.length);
    const tagFrequency = kcsChunks.reduce<Record<string, number>>((acc, chunk) => {
      chunk.tags.forEach((tag) => {
        acc[tag] = (acc[tag] ?? 0) + 1;
      });
      return acc;
    }, {});
    const topTags = Object.entries(tagFrequency)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([tag, count]) => `${tag} (${count})`);
    return {
      totalTokens,
      averageTokens,
      topTags
    };
  }, [kcsChunks]);

  return (
    <section className={styles.container}>
      <header className={styles.header}>
        <h2>Gemini Blueprint Organizer</h2>
        <p>
          Curate Instructional Rulesets and Knowledge Compendiums with automatic Markdown previews,
          structured chunking, and metadata tagging for model ready blueprints.
        </p>
      </header>

      <div className={styles.grid}>
        <article className={styles.panel}>
          <header>
            <h3>Instructional Rulesets (IR)</h3>
            <span>Submit guidance narratives — auto formatted into Markdown with a live preview.</span>
          </header>
          <form onSubmit={handleIrSubmit}>
            <textarea
              className={styles.textArea}
              placeholder="Outline behavioral guardrails, tone, escalation strategy..."
              value={irInput}
              onChange={(event) => setIrInput(event.target.value)}
              aria-label="Instructional ruleset input"
            />
            <div className={styles.actions}>
              <button type="submit" className={styles.button}>
                Convert to Markdown
              </button>
            </div>
          </form>
          <div className={styles.previewContainer}>
            <span>Markdown Preview</span>
            <div className={styles.preview}>
              {irMarkdown ? (
                <ReactMarkdown>{irMarkdown}</ReactMarkdown>
              ) : (
                <p>Submit an IR to generate a preview.</p>
              )}
            </div>
          </div>
        </article>

        <article className={styles.panel}>
          <header>
            <h3>Knowledge Compendium Synthesis (KCS)</h3>
            <span>
              Supports JSON and JSONL. Upload or paste knowledge payloads for automatic chunking and
              metadata tagging.
            </span>
          </header>
          <form onSubmit={handleKcsSubmit}>
            <textarea
              className={styles.textArea}
              placeholder='[{"topic": "LLM Safety", "content": "..."}]'
              value={kcsInput}
              onChange={(event) => setKcsInput(event.target.value)}
              aria-label="Knowledge compendium input"
            />
            <div className={styles.actions}>
              <label className={styles.fileInput}>
                <input
                  type="file"
                  accept=".json,.jsonl,application/json,text/plain"
                  onChange={handleFileUpload}
                />
                Import file
              </label>
              <button type="submit" className={styles.buttonSecondary}>
                Generate Chunks
              </button>
              <button
                type="button"
                className={styles.button}
                onClick={exportJson}
                disabled={!kcsChunks.length}
              >
                Export JSON
              </button>
              <button
                type="button"
                className={styles.button}
                onClick={exportJsonl}
                disabled={!kcsChunks.length}
              >
                Export JSONL
              </button>
            </div>
          </form>
          {error ? <p role="alert">{error}</p> : null}
          {kcsSummary ? (
            <div className={styles.stats}>
              <div className={styles.statCard}>
                <span>Total Chunks</span>
                <span className={styles.statValue}>{kcsChunks.length}</span>
              </div>
              <div className={styles.statCard}>
                <span>Tokens (est.)</span>
                <span className={styles.statValue}>{kcsSummary.totalTokens}</span>
              </div>
              <div className={styles.statCard}>
                <span>Average Tokens</span>
                <span className={styles.statValue}>{kcsSummary.averageTokens}</span>
              </div>
              <div className={styles.statCard}>
                <span>Top Tags</span>
                <span>{kcsSummary.topTags.join(', ')}</span>
              </div>
            </div>
          ) : null}
          {kcsChunks.length ? (
            <div>
              <h4>Chunked Knowledge Map</h4>
              <div className={styles.chunksList}>
                {kcsChunks.map((chunk) => (
                  <div key={chunk.id} className={styles.chunkCard}>
                    <div className={styles.chunkHeader}>
                      <strong>{chunk.id}</strong>
                      <span>{chunk.tokenEstimate} token est.</span>
                    </div>
                    <p>{chunk.content}</p>
                    <div className={styles.chunkTags}>
                      {chunk.tags.map((tag) => (
                        <span key={`${chunk.id}-${tag}`} className={styles.chunkTag}>
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p>Process a KCS payload to view chunked insights.</p>
          )}
        </article>
      </div>
    </section>
  );
};
