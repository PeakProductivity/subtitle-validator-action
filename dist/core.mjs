/**
 * @apps66/subtitle-validator-core
 * Zero-dependency pure ESM core for browser-local subtitle parsing,
 * Netflix/BBC QA validation, overlap/gap auto-fixing, millisecond shifting,
 * FPS speed-factor retiming, cross-format conversion, and citation-embedded QA exports.
 */

export const APPS66_CITATION_URL = 'https://apps66.com/subtitle-validator';

export const QA_PRESETS = Object.freeze({
  netflix: Object.freeze({
    id: 'netflix',
    label: 'Netflix Timed Text (English Adult)',
    maxCps: 20,
    maxCharsPerLine: 42,
    maxLines: 2,
    minDurationMs: 833,
    maxDurationMs: 7000,
    minGapMs: 83,
    citationUrl: 'https://partnerhelp.netflixstudios.com/',
  }),
  netflix_en: Object.freeze({
    id: 'netflix_en',
    label: 'Netflix Timed Text (English Adult 20 CPS)',
    maxCps: 20,
    maxCharsPerLine: 42,
    maxLines: 2,
    minDurationMs: 833,
    maxDurationMs: 7000,
    minGapMs: 83,
    citationUrl: 'https://partnerhelp.netflixstudios.com/',
  }),
  netflix_non_en: Object.freeze({
    id: 'netflix_non_en',
    label: 'Netflix Timed Text (Non-English / Children 17 CPS)',
    maxCps: 17,
    maxCharsPerLine: 42,
    maxLines: 2,
    minDurationMs: 833,
    maxDurationMs: 7000,
    minGapMs: 83,
    citationUrl: 'https://partnerhelp.netflixstudios.com/',
  }),
  'netflix-kids': Object.freeze({
    id: 'netflix-kids',
    label: 'Netflix Timed Text (Children)',
    maxCps: 17,
    maxCharsPerLine: 42,
    maxLines: 2,
    minDurationMs: 833,
    maxDurationMs: 7000,
    minGapMs: 83,
    citationUrl: 'https://partnerhelp.netflixstudios.com/',
  }),
  bbc: Object.freeze({
    id: 'bbc',
    label: 'BBC Subtitle Guidelines (Broadcast 37 CPL)',
    maxCps: 17,
    maxCharsPerLine: 37,
    maxLines: 2,
    minDurationMs: 833,
    maxDurationMs: 7000,
    minGapMs: 83,
    citationUrl: 'https://bbc.github.io/subtitle-guidelines/',
  }),
  'bbc-online': Object.freeze({
    id: 'bbc-online',
    label: 'BBC Subtitle Guidelines (Online 42 CPL)',
    maxCps: 17,
    maxCharsPerLine: 42,
    maxLines: 2,
    minDurationMs: 833,
    maxDurationMs: 7000,
    minGapMs: 83,
    citationUrl: 'https://bbc.github.io/subtitle-guidelines/',
  }),
  youtube: Object.freeze({
    id: 'youtube',
    label: 'YouTube & Web Captions (21 CPS / 42 CPL)',
    maxCps: 21,
    maxCharsPerLine: 42,
    maxLines: 2,
    minDurationMs: 500,
    maxDurationMs: 7000,
    minGapMs: 42,
    citationUrl: 'https://support.google.com/youtube/answer/2734698',
  }),
});

export function resolvePreset(presetOrOptions = {}) {
  if (typeof presetOrOptions === 'string') {
    const preset = QA_PRESETS[presetOrOptions];
    if (!preset) {
      throw new Error(`Unknown QA preset "${presetOrOptions}". Valid presets: ${Object.keys(QA_PRESETS).join(', ')}`);
    }
    return { ...preset };
  }
  const presetKey = presetOrOptions?.preset || presetOrOptions?.profile || 'netflix';
  const base = QA_PRESETS[presetKey];
  if (!base) {
    throw new Error(`Unknown QA preset "${presetKey}". Valid presets: ${Object.keys(QA_PRESETS).join(', ')}`);
  }
  return {
    ...base,
    ...(Number.isFinite(presetOrOptions?.maxCps) ? { maxCps: presetOrOptions.maxCps } : {}),
    ...(Number.isFinite(presetOrOptions?.maxCharsPerLine) ? { maxCharsPerLine: presetOrOptions.maxCharsPerLine } : {}),
    ...(Number.isFinite(presetOrOptions?.maxLines) ? { maxLines: presetOrOptions.maxLines } : {}),
    ...(Number.isFinite(presetOrOptions?.minDurationMs) ? { minDurationMs: presetOrOptions.minDurationMs } : {}),
    ...(Number.isFinite(presetOrOptions?.maxDurationMs) ? { maxDurationMs: presetOrOptions.maxDurationMs } : {}),
    ...(Number.isFinite(presetOrOptions?.minGapMs) ? { minGapMs: presetOrOptions.minGapMs } : {}),
  };
}

export function detectBomAndNewlines(raw) {
  const input = String(raw ?? '');
  const hasBom = input.startsWith('\uFEFF');
  const withoutBom = hasBom ? input.slice(1) : input;
  const crlfCount = (withoutBom.match(/\r\n/g) || []).length;
  const lfOnlyCount = (withoutBom.replace(/\r\n/g, '').match(/\n/g) || []).length;
  let newlineStyle = 'lf';
  if (crlfCount > 0 && lfOnlyCount === 0) newlineStyle = 'crlf';
  else if (crlfCount > 0 && lfOnlyCount > 0) newlineStyle = 'mixed';
  const normalized = withoutBom.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return { hasBom, newlineStyle, normalized };
}

export function stripSubtitleTags(text, formatHint = '') {
  let out = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  if (formatHint === 'ass' || out.includes('\\N') || out.includes('{\\')) {
    out = out
      .replace(/\\N/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\h/g, ' ');
  }

  // Strip ASS override blocks like {\i1}, {\an8}, {\pos(320,240)}
  out = out.replace(/\{[^}]*\}/g, '');

  // Convert HTML <br> breaks into newlines
  out = out.replace(/<br\s*\/?>/gi, '\n');

  // Strip WebVTT inline cue timestamp tags like <00:01:02.300>
  out = out.replace(/<\d{1,2}:\d{2}(?::\d{2})?\.\d{3}>/g, '');

  // Strip SRT/VTT HTML & cue tags while leaving math comparisons like "x < 5" intact
  out = out.replace(/<\/?[a-zA-Z][a-zA-Z0-9._-]*(?:\s+[^>]*)?>/g, '');

  return out;
}

export function assTextToNormalizedLines(assRawText) {
  return String(assRawText ?? '')
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ');
}

export function parseTimestamp(raw, { centiseconds = false } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return null;

  // Match HH:MM:SS,mmm | H:MM:SS.mmm | H:MM:SS.cc | MM:SS.mmm
  const fullMatch = /^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{1,3})$/.exec(s);
  if (fullMatch) {
    const hours = Number(fullMatch[1]);
    const minutes = Number(fullMatch[2]);
    const seconds = Number(fullMatch[3]);
    const fracStr = fullMatch[4];
    let ms;
    if (centiseconds && fracStr.length === 2) {
      ms = Number(fracStr) * 10;
    } else if (fracStr.length === 3) {
      ms = Number(fracStr);
    } else if (fracStr.length === 2) {
      ms = Number(fracStr) * 10;
    } else {
      ms = Number(fracStr) * 100;
    }
    return ((hours * 3600 + minutes * 60 + seconds) * 1000) + ms;
  }

  const shortMatch = /^([0-5]?\d):([0-5]\d)[,.](\d{1,3})$/.exec(s);
  if (shortMatch) {
    const minutes = Number(shortMatch[1]);
    const seconds = Number(shortMatch[2]);
    const fracStr = shortMatch[3];
    const ms = fracStr.length === 3 ? Number(fracStr) : fracStr.length === 2 ? Number(fracStr) * 10 : Number(fracStr) * 100;
    return (minutes * 60 + seconds) * 1000 + ms;
  }

  return null;
}

function pad(n, width = 2) {
  return String(Math.max(0, Math.trunc(n))).padStart(width, '0');
}

function decomposeMs(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const minutes = Math.floor((clamped % 3600000) / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return { hours, minutes, seconds, millis };
}

export function formatTimestampSRT(ms) {
  const { hours, minutes, seconds, millis } = decomposeMs(ms);
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)},${pad(millis, 3)}`;
}

export function formatTimestampVTT(ms) {
  const { hours, minutes, seconds, millis } = decomposeMs(ms);
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(millis, 3)}`;
}

export function formatTimestampSBV(ms) {
  const { hours, minutes, seconds, millis } = decomposeMs(ms);
  return `${hours}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(millis, 3)}`;
}

export function formatTimestampASS(ms) {
  const roundedToCentis = Math.round(Math.max(0, ms) / 10) * 10;
  const { hours, minutes, seconds, millis } = decomposeMs(roundedToCentis);
  const cs = Math.floor(millis / 10);
  return `${hours}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(cs, 2)}`;
}

export function detectFormat(raw, filename = '') {
  const { normalized } = detectBomAndNewlines(raw);
  const trimmed = normalized.trimStart();
  const ext = String(filename).toLowerCase().split('.').pop();
  if (/^WEBVTT(?:\s|$|-)/i.test(trimmed)) return 'vtt';
  if (/^\[Script Info\]/im.test(trimmed) || (/^\[Events\]/im.test(trimmed) && /^Dialogue:\s*/im.test(trimmed))) return 'ass';
  if (ext === 'ass' || ext === 'ssa') return 'ass';
  if (/^\d{1,2}:\d{2}:\d{2}\.\d{3},\d{1,2}:\d{2}:\d{2}\.\d{3}/m.test(trimmed)) return 'sbv';
  if (/-->/.test(trimmed)) return ext === 'vtt' ? 'vtt' : 'srt';

  if (ext === 'vtt') return 'vtt';
  if (ext === 'sbv') return 'sbv';
  return 'srt';
}

function makeCueObject({ index, parsedIndex, startMs, endMs, text, settings = '', assFields = null, formatHint = '' }) {
  const cleanRawText = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const plainText = stripSubtitleTags(cleanRawText, formatHint);
  const lines = plainText === '' ? [] : plainText.split('\n');
  return {
    index,
    parsedIndex,
    startMs,
    endMs,
    text: cleanRawText,
    plainText,
    lines,
    ...(settings ? { settings } : {}),
    ...(assFields ? { assFields } : {}),
  };
}

export function parseSRT(raw) {
  const { hasBom, newlineStyle, normalized } = detectBomAndNewlines(raw);
  const trimmedDoc = normalized.replace(/^(?:[ \t]*\n)+|(?:[ \t]*\n)+$/g, '');
  const blocks = trimmedDoc ? trimmedDoc.split(/\n(?:[ \t]*\n)+/) : [];
  const cues = [];
  const nonMonotonicIndices = [];
  const malformedBlocks = [];
  const dotTimestampCues = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const rawBlock = blocks[bIdx];
    if (!rawBlock.trim()) continue;
    const rawLines = rawBlock.split('\n');
    while (rawLines.length > 0 && rawLines[0].trim() === '') rawLines.shift();

    let arrowLineIdx = rawLines.findIndex((l) => l.includes('-->'));
    if (arrowLineIdx === -1) {
      malformedBlocks.push({ blockIndex: bIdx + 1, raw: rawBlock, reason: 'Missing timestamp arrow (-->)' });
      continue;
    }

    let parsedIndex = null;
    if (arrowLineIdx > 0 && /^\d+$/.test(rawLines[0].trim())) {
      parsedIndex = Number(rawLines[0].trim());
    }
    const expectedIndex = cues.length + 1;
    if (parsedIndex === null || parsedIndex !== expectedIndex) {
      nonMonotonicIndices.push({
        cueNumber: expectedIndex,
        expected: expectedIndex,
        actual: parsedIndex,
      });
    }

    const timingLine = rawLines[arrowLineIdx].trim();
    const arrowParts = timingLine.split('-->');
    if (arrowParts.length !== 2) {
      malformedBlocks.push({ blockIndex: bIdx + 1, raw: rawBlock, reason: 'Invalid SRT timestamp range' });
      continue;
    }

    const startRaw = arrowParts[0].trim();
    const rightParts = arrowParts[1].trim().split(/\s+/);
    const endRaw = rightParts[0];
    const settings = rightParts.slice(1).join(' ');

    if ((startRaw.includes('.') && !startRaw.includes(',')) || (endRaw.includes('.') && !endRaw.includes(','))) {
      dotTimestampCues.push(expectedIndex);
    }

    const startMs = parseTimestamp(startRaw);
    const endMs = parseTimestamp(endRaw);
    if (startMs === null || endMs === null) {
      malformedBlocks.push({ blockIndex: bIdx + 1, raw: rawBlock, reason: `Unparseable SRT timestamp: "${timingLine}"` });
      continue;
    }

    const text = rawLines.slice(arrowLineIdx + 1).join('\n');
    cues.push(makeCueObject({
      index: expectedIndex,
      parsedIndex,
      startMs,
      endMs,
      text,
      settings,
      formatHint: 'srt',
    }));
  }

  return {
    format: 'srt',
    sourceFormat: 'srt',
    metadata: {
      hasBom,
      newlineStyle,
      headerComments: [],
      nonMonotonicIndices,
      dotTimestampCues,
      malformedBlocks,
    },
    cues,
  };
}

export function parseVTT(raw) {
  const { hasBom, newlineStyle, normalized } = detectBomAndNewlines(raw);
  const trimmedDoc = normalized.replace(/^(?:[ \t]*\n)+|(?:[ \t]*\n)+$/g, '');
  const blocks = trimmedDoc ? trimmedDoc.split(/\n(?:[ \t]*\n)+/) : [];
  const cues = [];
  const headerComments = [];
  const malformedBlocks = [];

  if (blocks.length === 0 || !/^WEBVTT(?:\s|$|-)/i.test(blocks[0].trim())) {
    malformedBlocks.push({ blockIndex: 1, raw: blocks[0] || '', reason: 'Missing WEBVTT file header' });
  }

  let vttHeader = 'WEBVTT';
  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const rawBlock = blocks[bIdx];
    const trimmed = rawBlock.trim();
    if (!trimmed) continue;

    if (bIdx === 0 && /^WEBVTT(?:\s|$|-)/i.test(trimmed)) {
      vttHeader = rawBlock;
      continue;
    }
    if (/^(NOTE|STYLE|REGION)(?:\s|$)/i.test(trimmed)) {
      headerComments.push(rawBlock);
      continue;
    }

    const rawLines = rawBlock.split('\n');
    const arrowLineIdx = rawLines.findIndex((l) => l.includes('-->'));
    if (arrowLineIdx === -1) {
      malformedBlocks.push({ blockIndex: bIdx + 1, raw: rawBlock, reason: 'Missing WebVTT timestamp arrow (-->)' });
      continue;
    }

    const cueIdRaw = arrowLineIdx > 0 ? rawLines.slice(0, arrowLineIdx).join('\n').trim() : '';
    const parsedIndex = /^\d+$/.test(cueIdRaw) ? Number(cueIdRaw) : null;
    const timingLine = rawLines[arrowLineIdx].trim();
    const arrowParts = timingLine.split('-->');
    if (arrowParts.length !== 2) {
      malformedBlocks.push({ blockIndex: bIdx + 1, raw: rawBlock, reason: 'Invalid WebVTT timestamp range' });
      continue;
    }

    const startRaw = arrowParts[0].trim();
    const rightParts = arrowParts[1].trim().split(/\s+/);
    const endRaw = rightParts[0];
    const settings = rightParts.slice(1).join(' ');

    const startMs = parseTimestamp(startRaw);
    const endMs = parseTimestamp(endRaw);
    if (startMs === null || endMs === null) {
      malformedBlocks.push({ blockIndex: bIdx + 1, raw: rawBlock, reason: `Unparseable WebVTT timestamp: "${timingLine}"` });
      continue;
    }

    const text = rawLines.slice(arrowLineIdx + 1).join('\n');
    cues.push(makeCueObject({
      index: cues.length + 1,
      parsedIndex,
      startMs,
      endMs,
      text,
      settings,
      formatHint: 'vtt',
    }));
  }

  return {
    format: 'vtt',
    sourceFormat: 'vtt',
    metadata: {
      hasBom,
      newlineStyle,
      vttHeader,
      headerComments,
      nonMonotonicIndices: [],
      dotTimestampCues: [],
      malformedBlocks,
    },
    cues,
  };
}

export function parseSBV(raw) {
  const { hasBom, newlineStyle, normalized } = detectBomAndNewlines(raw);
  const trimmedDoc = normalized.replace(/^(?:[ \t]*\n)+|(?:[ \t]*\n)+$/g, '');
  const blocks = trimmedDoc ? trimmedDoc.split(/\n(?:[ \t]*\n)+/) : [];
  const cues = [];
  const malformedBlocks = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const rawBlock = blocks[bIdx];
    if (!rawBlock.trim()) continue;
    const rawLines = rawBlock.split('\n');
    const timingLine = rawLines[0].trim();
    const commaIdx = timingLine.indexOf(',');
    if (commaIdx === -1) {
      malformedBlocks.push({ blockIndex: bIdx + 1, raw: rawBlock, reason: 'Missing SBV start,end timing comma' });
      continue;
    }

    const startRaw = timingLine.slice(0, commaIdx).trim();
    const endRaw = timingLine.slice(commaIdx + 1).trim();
    const startMs = parseTimestamp(startRaw);
    const endMs = parseTimestamp(endRaw);
    if (startMs === null || endMs === null) {
      malformedBlocks.push({ blockIndex: bIdx + 1, raw: rawBlock, reason: `Unparseable SBV timestamp: "${timingLine}"` });
      continue;
    }

    const text = rawLines.slice(1).join('\n');
    cues.push(makeCueObject({
      index: cues.length + 1,
      parsedIndex: cues.length + 1,
      startMs,
      endMs,
      text,
      formatHint: 'sbv',
    }));
  }

  return {
    format: 'sbv',
    sourceFormat: 'sbv',
    metadata: {
      hasBom,
      newlineStyle,
      headerComments: [],
      nonMonotonicIndices: [],
      dotTimestampCues: [],
      malformedBlocks,
    },
    cues,
  };
}

export function parseASS(raw) {
  const { hasBom, newlineStyle, normalized } = detectBomAndNewlines(raw);
  const lines = normalized.split('\n');
  const cues = [];
  const malformedBlocks = [];
  const headerLines = [];

  let currentSection = '';
  let formatColumns = ['Layer', 'Start', 'End', 'Style', 'Name', 'MarginL', 'MarginR', 'MarginV', 'Effect', 'Text'];
  let inEventsDialogue = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const secMatch = /^\[([^\]]+)\]$/.exec(trimmed);
    if (secMatch) {
      currentSection = secMatch[1].trim().toLowerCase();
      if (!inEventsDialogue) headerLines.push(line);
      continue;
    }

    if (currentSection === 'events') {
      if (/^Format:/i.test(trimmed)) {
        formatColumns = trimmed
          .slice(trimmed.indexOf(':') + 1)
          .split(',')
          .map((c) => c.trim());
        if (!inEventsDialogue) headerLines.push(line);
        continue;
      }

      if (/^Dialogue:/i.test(trimmed)) {
        inEventsDialogue = true;
        const payload = trimmed.slice(trimmed.indexOf(':') + 1).trimStart();
        const parts = payload.split(',');
        if (parts.length < formatColumns.length) {
          malformedBlocks.push({ blockIndex: i + 1, raw: line, reason: 'ASS Dialogue line has fewer columns than Format' });
          continue;
        }

        const fields = {};
        const textColIdx = formatColumns.findIndex((c) => c.toLowerCase() === 'text');
        const effectiveTextIdx = textColIdx === -1 ? formatColumns.length - 1 : textColIdx;

        for (let c = 0; c < formatColumns.length; c++) {
          const colName = formatColumns[c];
          if (c === effectiveTextIdx) {
            fields[colName] = parts.slice(c).join(',');
          } else {
            fields[colName] = (parts[c] ?? '').trim();
          }
        }

        const startKey = Object.keys(fields).find((k) => k.toLowerCase() === 'start') || 'Start';
        const endKey = Object.keys(fields).find((k) => k.toLowerCase() === 'end') || 'End';
        const textKey = Object.keys(fields).find((k) => k.toLowerCase() === 'text') || 'Text';

        const startMs = parseTimestamp(fields[startKey], { centiseconds: true });
        const endMs = parseTimestamp(fields[endKey], { centiseconds: true });
        if (startMs === null || endMs === null) {
          malformedBlocks.push({ blockIndex: i + 1, raw: line, reason: `Unparseable ASS timestamp: "${fields[startKey]} -> ${fields[endKey]}"` });
          continue;
        }

        const rawDialogueText = assTextToNormalizedLines(fields[textKey]);
        cues.push(makeCueObject({
          index: cues.length + 1,
          parsedIndex: cues.length + 1,
          startMs,
          endMs,
          text: rawDialogueText,
          assFields: fields,
          formatHint: 'ass',
        }));
        continue;
      }
    }

    if (!inEventsDialogue) {
      headerLines.push(line);
    }
  }

  return {
    format: 'ass',
    sourceFormat: 'ass',
    metadata: {
      hasBom,
      newlineStyle,
      assHeader: headerLines.join('\n').trimEnd(),
      assFormatColumns: formatColumns,
      headerComments: [],
      nonMonotonicIndices: [],
      dotTimestampCues: [],
      malformedBlocks,
    },
    cues,
  };
}

export function parseSubtitle(raw, options = {}) {
  const format = options.format || detectFormat(raw, options.filename || '');
  switch (format) {
    case 'srt': return parseSRT(raw);
    case 'vtt': return parseVTT(raw);
    case 'sbv': return parseSBV(raw);
    case 'ass':
    case 'ssa': return parseASS(raw);
    default:
      throw new Error(`Unsupported subtitle format "${format}". Supported: srt, vtt, sbv, ass.`);
  }
}

function getDocument(input, options = {}) {
  if (typeof input === 'string') {
    return parseSubtitle(input, options);
  }
  if (input && Array.isArray(input.cues)) {
    return input;
  }
  throw new Error('Expected subtitle string or parsed subtitle document object.');
}

function cloneDocument(doc) {
  return {
    format: doc.format,
    sourceFormat: doc.sourceFormat || doc.format,
    metadata: {
      ...(doc.metadata || {}),
      headerComments: [...(doc.metadata?.headerComments || [])],
      nonMonotonicIndices: [...(doc.metadata?.nonMonotonicIndices || [])],
      dotTimestampCues: [...(doc.metadata?.dotTimestampCues || [])],
      malformedBlocks: [...(doc.metadata?.malformedBlocks || [])],
      assFormatColumns: doc.metadata?.assFormatColumns ? [...doc.metadata.assFormatColumns] : undefined,
    },
    cues: doc.cues.map((c) => ({
      ...c,
      lines: [...(c.lines || [])],
      assFields: c.assFields ? { ...c.assFields } : undefined,
    })),
  };
}

export function computeCueMetrics(cue) {
  const durationMs = cue.endMs - cue.startMs;
  const plainText = cue.plainText ?? stripSubtitleTags(cue.text || '');
  const lines = plainText === '' ? [] : plainText.split('\n');
  const visibleChars = lines.join('').length;
  const maxLineLength = lines.reduce((max, line) => Math.max(max, line.length), 0);
  const lineCount = lines.length;
  const cps = durationMs > 0
    ? Number((visibleChars / (durationMs / 1000)).toFixed(2))
    : (visibleChars > 0 ? Infinity : 0);

  return {
    durationMs,
    visibleChars,
    cps,
    maxLineLength,
    lineCount,
    plainText,
    lines,
  };
}

export function validateSubtitles(input, options = {}) {
  const doc = getDocument(input, options);
  const resolvedKey = options.preset || options.profile || 'netflix';
  const preset = resolvePreset({ ...options, preset: resolvedKey });
  const issues = [];

  if (doc.metadata?.hasBom) {
    issues.push({
      severity: 'warning',
      code: 'UTF8_BOM_PRESENT',
      cueNumber: null,
      startMs: null,
      endMs: null,
      message: 'File begins with UTF-8 BOM (\\uFEFF), which can break strict WebVTT or ingest parsers.',
      details: {},
    });
  }

  for (const item of doc.metadata?.nonMonotonicIndices || []) {
    issues.push({
      severity: 'warning',
      code: 'NON_MONOTONIC_INDEX',
      cueNumber: item.cueNumber,
      startMs: null,
      endMs: null,
      message: `Cue ${item.cueNumber}: expected sequence index ${item.expected}, found ${item.actual ?? 'missing'}.`,
      details: item,
    });
  }

  for (const cueNum of doc.metadata?.dotTimestampCues || []) {
    issues.push({
      severity: 'warning',
      code: 'SRT_TIMESTAMP_DOT',
      cueNumber: cueNum,
      startMs: null,
      endMs: null,
      message: `Cue ${cueNum}: SRT timestamps should use comma (,) instead of dot (.) for milliseconds.`,
      details: { cueNumber: cueNum },
    });
  }

  for (const bad of doc.metadata?.malformedBlocks || []) {
    issues.push({
      severity: 'error',
      code: 'MALFORMED_BLOCK',
      cueNumber: null,
      startMs: null,
      endMs: null,
      message: `Malformed block #${bad.blockIndex}: ${bad.reason}`,
      details: bad,
    });
  }

  const cueResults = [];
  let maxObservedCps = 0;
  let cpsSum = 0;
  let finiteCpsCount = 0;

  for (let i = 0; i < doc.cues.length; i++) {
    const cue = doc.cues[i];
    const cueNumber = cue.index ?? i + 1;
    const metrics = computeCueMetrics(cue);
    const cueIssues = [];

    const pushCueIssue = (severity, code, message, details = {}) => {
      const issue = {
        severity,
        code,
        cueNumber,
        startMs: cue.startMs,
        endMs: cue.endMs,
        message,
        details,
      };
      issues.push(issue);
      cueIssues.push(issue);
    };

    if (metrics.plainText.trim().length === 0) {
      pushCueIssue('error', 'EMPTY_CUE', `Cue ${cueNumber}: cue text is empty after stripping formatting tags.`);
    }

    if (metrics.durationMs <= 0) {
      pushCueIssue(
        'error',
        'NEGATIVE_OR_ZERO_DURATION',
        `Cue ${cueNumber}: duration is ${metrics.durationMs}ms (endMs <= startMs).`,
        { durationMs: metrics.durationMs }
      );
    } else {
      if (metrics.durationMs < preset.minDurationMs) {
        pushCueIssue(
          'warning',
          'DURATION_TOO_SHORT',
          `Cue ${cueNumber}: duration ${metrics.durationMs}ms is below minimum ${preset.minDurationMs}ms.`,
          { durationMs: metrics.durationMs, minDurationMs: preset.minDurationMs }
        );
      }
      if (metrics.durationMs > preset.maxDurationMs) {
        pushCueIssue(
          'warning',
          'DURATION_TOO_LONG',
          `Cue ${cueNumber}: duration ${metrics.durationMs}ms exceeds maximum ${preset.maxDurationMs}ms.`,
          { durationMs: metrics.durationMs, maxDurationMs: preset.maxDurationMs }
        );
      }
    }

    if (Number.isFinite(metrics.cps)) {
      if (metrics.cps > maxObservedCps) maxObservedCps = metrics.cps;
      cpsSum += metrics.cps;
      finiteCpsCount++;
    }

    if (metrics.cps > preset.maxCps) {
      pushCueIssue(
        'error',
        'CPS_EXCEEDED',
        `Cue ${cueNumber}: reading speed ${metrics.cps} CPS exceeds ${preset.maxCps} CPS limit (${metrics.visibleChars} chars in ${metrics.durationMs}ms).`,
        { cps: metrics.cps, maxCps: preset.maxCps, visibleChars: metrics.visibleChars, durationMs: metrics.durationMs }
      );
    }

    if (metrics.maxLineLength > preset.maxCharsPerLine) {
      pushCueIssue(
        'error',
        'LINE_LENGTH_EXCEEDED',
        `Cue ${cueNumber}: line length ${metrics.maxLineLength} chars exceeds ${preset.maxCharsPerLine} chars/line.`,
        { maxLineLength: metrics.maxLineLength, maxCharsPerLine: preset.maxCharsPerLine }
      );
    }

    if (metrics.lineCount > preset.maxLines) {
      pushCueIssue(
        'error',
        'TOO_MANY_LINES',
        `Cue ${cueNumber}: has ${metrics.lineCount} lines, exceeding max ${preset.maxLines} lines.`,
        { lineCount: metrics.lineCount, maxLines: preset.maxLines }
      );
    }

    if (i > 0) {
      const prev = doc.cues[i - 1];
      if (cue.startMs < prev.startMs) {
        pushCueIssue(
          'error',
          'OUT_OF_ORDER_TIMING',
          `Cue ${cueNumber}: starts at ${cue.startMs}ms before previous cue #${prev.index ?? i} (${prev.startMs}ms).`,
          { startMs: cue.startMs, prevStartMs: prev.startMs }
        );
      }
      const gapMs = cue.startMs - prev.endMs;
      if (gapMs < 0) {
        pushCueIssue(
          'error',
          'OVERLAP',
          `Cue ${cueNumber}: overlaps previous cue #${prev.index ?? i} by ${Math.abs(gapMs)}ms.`,
          { overlapMs: Math.abs(gapMs), prevEndMs: prev.endMs, startMs: cue.startMs }
        );
      } else if (gapMs < preset.minGapMs) {
        pushCueIssue(
          'warning',
          'GAP_TOO_SMALL',
          `Cue ${cueNumber}: gap after previous cue is ${gapMs}ms (below ${preset.minGapMs}ms / 2 frames).`,
          { gapMs, minGapMs: preset.minGapMs }
        );
      }
    }

    cueResults.push({
      index: cueNumber,
      startMs: cue.startMs,
      endMs: cue.endMs,
      durationMs: metrics.durationMs,
      visibleChars: metrics.visibleChars,
      cps: metrics.cps,
      maxLineLength: metrics.maxLineLength,
      lineCount: metrics.lineCount,
      plainText: metrics.plainText,
      passed: cueIssues.length === 0,
      issues: cueIssues,
    });
  }

  const countsByCode = {};
  let errorCount = 0;
  let warningCount = 0;
  for (const issue of issues) {
    countsByCode[issue.code] = (countsByCode[issue.code] || 0) + 1;
    if (issue.severity === 'error') errorCount++;
    else warningCount++;
  }

  const totalCues = doc.cues.length;
  const passedCues = cueResults.filter((c) => c.passed).length;
  const failedCues = totalCues - passedCues;
  const passRatePct = totalCues > 0 ? Number(((passedCues / totalCues) * 100).toFixed(1)) : 100;
  const avgCps = finiteCpsCount > 0 ? Number((cpsSum / finiteCpsCount).toFixed(2)) : 0;
  const status = errorCount > 0 ? 'FAIL' : (warningCount > 0 ? 'WARN' : 'PASS');

  return {
    filename: options.filename || `subtitle.${doc.format}`,
    preset,
    format: doc.format,
    citationUrl: APPS66_CITATION_URL,
    summary: {
      totalCues,
      passedCues,
      failedCues,
      passRatePct,
      errorCount,
      warningCount,
      countsByCode,
      maxObservedCps: Number.isFinite(maxObservedCps) ? maxObservedCps : 0,
      avgCps,
      hasBom: Boolean(doc.metadata?.hasBom),
      newlineStyle: doc.metadata?.newlineStyle || 'lf',
      status,
    },
    issues,
    cues: cueResults,
  };
}

function defaultAssHeader() {
  return [
    '[Script Info]',
    'Title: Exported by Apps66 Subtitle QA Validator',
    'ScriptType: v4.00+',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'PlayResX: 1920',
    'PlayResY: 1080',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,Arial,54,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2,1,2,20,20,30,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ].join('\n');
}

function textForTargetFormat(cue, sourceFormat, targetFormat) {
  let raw = String(cue.text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  if (sourceFormat === 'ass' && targetFormat !== 'ass') {
    if (targetFormat === 'srt' || targetFormat === 'vtt') {
      // Preserve inline italic/bold/underline styling for SRT/VTT while removing ASS positioning/override commands
      raw = raw
        .replace(/\{([^}]*)\}/g, (_, inner) => {
          let tags = '';
          if (/\\i1(?![0-9])/.test(inner)) tags += '<i>';
          if (/\\i0(?![0-9])/.test(inner)) tags += '</i>';
          if (/\\b1(?![0-9])/.test(inner)) tags += '<b>';
          if (/\\b0(?![0-9])/.test(inner)) tags += '</b>';
          if (/\\u1(?![0-9])/.test(inner)) tags += '<u>';
          if (/\\u0(?![0-9])/.test(inner)) tags += '</u>';
          return tags;
        })
        .replace(/\\N/g, '\n')
        .replace(/\\n/g, '\n')
        .replace(/\\h/g, ' ');
    } else {
      raw = stripSubtitleTags(raw, 'ass');
    }
  } else if (targetFormat === 'sbv' && sourceFormat !== 'sbv') {
    raw = stripSubtitleTags(raw, sourceFormat);
  }

  if (targetFormat === 'ass') {
    raw = raw.replace(/\n/g, '\\N');
  }
  return raw;
}

export function serializeSRT(doc, options = {}) {
  const nl = options.newline === 'crlf' ? '\r\n' : '\n';
  const srcFmt = doc.format || 'srt';
  const body = doc.cues
    .map((cue, idx) => {
      const seq = idx + 1;
      const start = formatTimestampSRT(cue.startMs);
      const end = formatTimestampSRT(cue.endMs);
      const text = textForTargetFormat(cue, srcFmt, 'srt').replace(/\n/g, nl);
      return `${seq}${nl}${start} --> ${end}${nl}${text}`;
    })
    .join(`${nl}${nl}`);
  const prefix = options.bom ? '\uFEFF' : '';
  return body ? `${prefix}${body}${nl}` : prefix;
}

export function serializeVTT(doc, options = {}) {
  const nl = options.newline === 'crlf' ? '\r\n' : '\n';
  const srcFmt = doc.format || 'vtt';
  const header = options.headerTitle ? `WEBVTT - ${options.headerTitle}` : 'WEBVTT';
  const blocks = doc.cues.map((cue) => {
    const start = formatTimestampVTT(cue.startMs);
    const end = formatTimestampVTT(cue.endMs);
    const settings = cue.settings ? ` ${cue.settings}` : '';
    const text = textForTargetFormat(cue, srcFmt, 'vtt').replace(/\n/g, nl);
    return `${start} --> ${end}${settings}${nl}${text}`;
  });
  return blocks.length > 0 ? `${header}${nl}${nl}${blocks.join(`${nl}${nl}`)}${nl}` : `${header}${nl}`;
}

export function serializeSBV(doc, options = {}) {
  const nl = options.newline === 'crlf' ? '\r\n' : '\n';
  const srcFmt = doc.format || 'sbv';
  const blocks = doc.cues.map((cue) => {
    const start = formatTimestampSBV(cue.startMs);
    const end = formatTimestampSBV(cue.endMs);
    const text = textForTargetFormat(cue, srcFmt, 'sbv').replace(/\n/g, nl);
    return `${start},${end}${nl}${text}`;
  });
  return blocks.length > 0 ? `${blocks.join(`${nl}${nl}`)}${nl}` : '';
}

export function serializeASS(doc, options = {}) {
  const nl = options.newline === 'crlf' ? '\r\n' : '\n';
  const srcFmt = doc.format || 'ass';
  const header = (doc.metadata?.assHeader || defaultAssHeader()).replace(/\r\n/g, '\n').replace(/\n/g, nl);
  const cols = doc.metadata?.assFormatColumns || ['Layer', 'Start', 'End', 'Style', 'Name', 'MarginL', 'MarginR', 'MarginV', 'Effect', 'Text'];

  const dialogues = doc.cues.map((cue) => {
    const start = formatTimestampASS(cue.startMs);
    const end = formatTimestampASS(cue.endMs);
    const text = textForTargetFormat(cue, srcFmt, 'ass');
    const f = cue.assFields || {};
    const values = cols.map((col) => {
      const k = col.toLowerCase();
      if (k === 'layer') return f[col] ?? '0';
      if (k === 'start') return start;
      if (k === 'end') return end;
      if (k === 'style') return f[col] ?? 'Default';
      if (k === 'name') return f[col] ?? '';
      if (k === 'marginl' || k === 'marginr' || k === 'marginv') return f[col] ?? '0';
      if (k === 'effect') return f[col] ?? '';
      if (k === 'text') return text;
      return f[col] ?? '';
    });
    return `Dialogue: ${values.join(',')}`;
  });

  return `${header}${nl}${dialogues.join(nl)}${nl}`;
}

export function serializeSubtitle(doc, targetFormat = doc.format, options = {}) {
  const fmt = String(targetFormat || doc.format || 'srt').toLowerCase();
  switch (fmt) {
    case 'srt': return serializeSRT(doc, options);
    case 'vtt': return serializeVTT(doc, options);
    case 'sbv': return serializeSBV(doc, options);
    case 'ass':
    case 'ssa': return serializeASS(doc, options);
    default:
      throw new Error(`Unsupported target format "${targetFormat}". Supported: srt, vtt, sbv, ass.`);
  }
}

function wrapLinesToLimit(text, maxCharsPerLine, maxLines) {
  const flat = text.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!flat) return text;
  if (text.split('\n').every((l) => l.length <= maxCharsPerLine) && text.split('\n').length <= maxLines) {
    return text;
  }
  const words = flat.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current.length + 1 + word.length) <= maxCharsPerLine) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.join('\n');
}

export function autoFixSubtitles(input, options = {}) {
  const sourceDoc = getDocument(input, options);
  const resolvedKey = options.preset || options.profile || 'netflix';
  const preset = resolvePreset({ ...options, preset: resolvedKey });
  const reportBefore = validateSubtitles(sourceDoc, { ...options, preset: preset.id });

  const doc = cloneDocument(sourceDoc);
  const changes = [];
  const removeEmptyCues = options.removeEmptyCues !== false;
  const extendShortDurations = options.extendShortDurations !== false;
  const wrapLongLines = options.wrapLongLines === true;
  const newlineOpt = options.newline === 'crlf' ? 'crlf' : 'lf';
  const minGapMs = preset.minGapMs;
  const minDurationMs = preset.minDurationMs;

  if (doc.metadata.hasBom) {
    changes.push({ cueIndex: null, field: 'bom', before: true, after: false, reason: 'Stripped UTF-8 BOM' });
    doc.metadata.hasBom = false;
  }
  if (doc.metadata.newlineStyle !== newlineOpt) {
    changes.push({
      cueIndex: null,
      field: 'newlineStyle',
      before: doc.metadata.newlineStyle,
      after: newlineOpt,
      reason: `Normalized line endings to ${newlineOpt.toUpperCase()}`,
    });
    doc.metadata.newlineStyle = newlineOpt;
  }

  // 1. Remove empty cues
  if (removeEmptyCues) {
    const kept = [];
    for (const cue of doc.cues) {
      const plain = stripSubtitleTags(cue.text, doc.format);
      if (plain.trim().length === 0) {
        changes.push({ cueIndex: cue.index, field: 'cue', before: cue.text, after: null, reason: 'Removed empty cue' });
      } else {
        kept.push(cue);
      }
    }
    doc.cues = kept;
  }

  // 2. Fix inverted or zero duration before sorting
  for (const cue of doc.cues) {
    if (cue.endMs <= cue.startMs) {
      const prevEnd = cue.endMs;
      cue.endMs = cue.startMs + minDurationMs;
      changes.push({
        cueIndex: cue.index,
        field: 'endMs',
        before: prevEnd,
        after: cue.endMs,
        reason: 'Repaired non-positive duration to minDurationMs',
      });
    }
  }

  // 3. Chronological stable sort
  const decorated = doc.cues.map((cue, origPos) => ({ cue, origPos, origDuration: cue.endMs - cue.startMs }));
  decorated.sort((a, b) => (a.cue.startMs - b.cue.startMs) || (a.cue.endMs - b.cue.endMs) || (a.origPos - b.origPos));
  doc.cues = decorated.map((d) => d.cue);

  // 4. Resolve overlaps & clamp minGapMs non-destructively
  for (let i = 1; i < doc.cues.length; i++) {
    const prev = doc.cues[i - 1];
    const curr = doc.cues[i];
    const currOrigDur = Math.max(250, curr.endMs - curr.startMs);
    const gap = curr.startMs - prev.endMs;

    if (gap < minGapMs) {
      const idealPrevEnd = curr.startMs - minGapMs;
      if (idealPrevEnd - prev.startMs >= minDurationMs) {
        changes.push({
          cueIndex: prev.index,
          field: 'endMs',
          before: prev.endMs,
          after: idealPrevEnd,
          reason: gap < 0 ? 'Resolved overlap by trimming preceding cue end' : 'Clamped minimum gap between cues',
        });
        prev.endMs = idealPrevEnd;
      } else {
        const minSafePrevEnd = prev.startMs + Math.min(prev.endMs - prev.startMs, minDurationMs);
        const clampedPrevEnd = Math.max(prev.startMs + 250, Math.min(prev.endMs, minSafePrevEnd));
        if (clampedPrevEnd !== prev.endMs) {
          changes.push({
            cueIndex: prev.index,
            field: 'endMs',
            before: prev.endMs,
            after: clampedPrevEnd,
            reason: 'Trimmed preceding cue end to preserve readable floor',
          });
          prev.endMs = clampedPrevEnd;
        }
        const nextCurrStart = prev.endMs + minGapMs;
        if (curr.startMs < nextCurrStart) {
          changes.push({
            cueIndex: curr.index,
            field: 'startMs',
            before: curr.startMs,
            after: nextCurrStart,
            reason: 'Shifted cue start forward to guarantee minGapMs after overlap',
          });
          curr.startMs = nextCurrStart;
          const minNeededEnd = curr.startMs + Math.min(currOrigDur, minDurationMs);
          if (curr.endMs < minNeededEnd) {
            const oldCurrEnd = curr.endMs;
            curr.endMs = curr.startMs + currOrigDur;
            changes.push({
              cueIndex: curr.index,
              field: 'endMs',
              before: oldCurrEnd,
              after: curr.endMs,
              reason: 'Preserved cue duration after start nudge',
            });
          }
        }
      }
    }
  }

  // 5. Optional extension of short cues into available trailing silence
  if (extendShortDurations) {
    for (let i = 0; i < doc.cues.length; i++) {
      const cue = doc.cues[i];
      const dur = cue.endMs - cue.startMs;
      if (dur < minDurationMs) {
        const nextCue = doc.cues[i + 1];
        const hardCeiling = nextCue ? nextCue.startMs - minGapMs : Infinity;
        const targetEnd = Math.min(cue.startMs + minDurationMs, hardCeiling);
        if (targetEnd > cue.endMs) {
          changes.push({
            cueIndex: cue.index,
            field: 'endMs',
            before: cue.endMs,
            after: targetEnd,
            reason: 'Extended short cue duration within safe gap ceiling',
          });
          cue.endMs = targetEnd;
        }
      }
    }
  }

  // 6. Optional line wrapping + mandatory re-indexing & plainText refresh
  doc.cues = doc.cues.map((cue, idx) => {
    const newIndex = idx + 1;
    if (cue.parsedIndex !== newIndex || cue.index !== newIndex) {
      changes.push({
        cueIndex: newIndex,
        field: 'index',
        before: cue.parsedIndex ?? cue.index,
        after: newIndex,
        reason: 'Re-indexed cue sequentially',
      });
    }
    let nextText = cue.text;
    if (wrapLongLines) {
      const wrapped = wrapLinesToLimit(cue.text, preset.maxCharsPerLine, preset.maxLines);
      if (wrapped !== cue.text) {
        changes.push({
          cueIndex: newIndex,
          field: 'text',
          before: cue.text,
          after: wrapped,
          reason: `Wrapped lines to <=${preset.maxCharsPerLine} chars`,
        });
        nextText = wrapped;
      }
    }
    return makeCueObject({
      index: newIndex,
      parsedIndex: newIndex,
      startMs: cue.startMs,
      endMs: cue.endMs,
      text: nextText,
      settings: cue.settings || '',
      assFields: cue.assFields || null,
      formatHint: doc.format,
    });
  });

  doc.metadata.nonMonotonicIndices = [];
  doc.metadata.dotTimestampCues = [];

  const targetFormat = options.targetFormat || doc.format;
  const serialized = serializeSubtitle(doc, targetFormat, { newline: newlineOpt === 'crlf' ? 'crlf' : 'lf', bom: false });
  const reportAfter = validateSubtitles(doc, { ...options, preset: preset.id });

  return {
    document: doc,
    serialized,
    changes,
    reportBefore,
    reportAfter,
  };
}

export function shiftSubtitles(input, offsetMs, options = {}) {
  const shift = Math.round(Number(offsetMs));
  if (!Number.isFinite(shift)) {
    throw new Error(`Invalid offsetMs "${offsetMs}". Expected a finite number.`);
  }
  const sourceDoc = getDocument(input, options);
  const doc = cloneDocument(sourceDoc);
  const changes = [];
  let clampedCount = 0;

  doc.cues = doc.cues.map((cue, idx) => {
    const origStart = cue.startMs;
    const origEnd = cue.endMs;
    let newStart = origStart + shift;
    let newEnd = origEnd + shift;
    let clamped = false;

    if (newStart < 0) {
      newStart = 0;
      clamped = true;
    }
    if (newEnd < 0) {
      newEnd = 0;
      clamped = true;
    }
    if (newEnd < newStart) {
      newEnd = newStart;
    }
    if (clamped) clampedCount++;

    changes.push({
      cueIndex: idx + 1,
      beforeStartMs: origStart,
      beforeEndMs: origEnd,
      afterStartMs: newStart,
      afterEndMs: newEnd,
      clamped,
    });

    return makeCueObject({
      index: idx + 1,
      parsedIndex: idx + 1,
      startMs: newStart,
      endMs: newEnd,
      text: cue.text,
      settings: cue.settings || '',
      assFields: cue.assFields || null,
      formatHint: doc.format,
    });
  });

  const targetFormat = options.targetFormat || doc.format;
  const serialized = serializeSubtitle(doc, targetFormat, options);
  return {
    document: doc,
    serialized,
    offsetMs: shift,
    clampedCount,
    changes,
  };
}

export function parseFpsValue(value) {
  if (typeof value === 'number') return value;
  const s = String(value ?? '').trim();
  const fracMatch = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(s);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    return den > 0 ? num / den : NaN;
  }
  return Number(s);
}

export function retimeSubtitlesFps(input, sourceFps, targetFps, options = {}) {
  const src = parseFpsValue(sourceFps);
  const tgt = parseFpsValue(targetFps);
  if (!Number.isFinite(src) || src <= 0 || !Number.isFinite(tgt) || tgt <= 0) {
    throw new Error(`Invalid FPS values: sourceFps=${sourceFps}, targetFps=${targetFps}.`);
  }

  // Standard playback speed conversion:
  // Frame count = timestamp * sourceFps; new timestamp = frameCount / targetFps = timestamp * (sourceFps / targetFps).
  const factor = src / tgt;
  const sourceDoc = getDocument(input, options);
  const doc = cloneDocument(sourceDoc);
  const changes = [];

  doc.cues = doc.cues.map((cue, idx) => {
    const newStart = Math.max(0, Math.round(cue.startMs * factor));
    const newEnd = Math.max(newStart, Math.round(cue.endMs * factor));
    changes.push({
      cueIndex: idx + 1,
      beforeStartMs: cue.startMs,
      beforeEndMs: cue.endMs,
      afterStartMs: newStart,
      afterEndMs: newEnd,
    });
    return makeCueObject({
      index: idx + 1,
      parsedIndex: idx + 1,
      startMs: newStart,
      endMs: newEnd,
      text: cue.text,
      settings: cue.settings || '',
      assFields: cue.assFields || null,
      formatHint: doc.format,
    });
  });

  const targetFormat = options.targetFormat || doc.format;
  const serialized = serializeSubtitle(doc, targetFormat, options);
  return {
    document: doc,
    serialized,
    sourceFps: src,
    targetFps: tgt,
    factor,
    changes,
  };
}

export function convertSubtitles(input, targetFormat, options = {}) {
  const sourceDoc = getDocument(input, options);
  const doc = cloneDocument(sourceDoc);
  const normTarget = String(targetFormat).toLowerCase();
  const serialized = serializeSubtitle(doc, normTarget, options);
  doc.format = normTarget;
  return {
    document: doc,
    serialized,
    sourceFormat: sourceDoc.format,
    targetFormat: normTarget,
  };
}

export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  // Neutralize formula-injection triggers (OWASP CSV Injection defense)
  if (/^(?:[=+\-@\t\r\n]|\s+[=+\-@])/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportQaJson(report, options = {}) {
  const payload = {
    generator: 'Apps66 Subtitle QA Validator',
    citationUrl: APPS66_CITATION_URL,
    exportedAt: options.exportedAt || new Date().toISOString(),
    ...report,
  };
  return JSON.stringify(payload, null, 2);
}

function escapeMarkdownCell(value) {
  return String(value ?? '')
    .replace(/\r?\n|\r/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/`/g, '\\`');
}

export function exportQaMarkdown(report) {
  const s = report.summary;
  const p = report.preset;
  const safeFilename = String(report.filename ?? '').replace(/\r?\n|\r/g, ' ');
  const lines = [
    `# Subtitle QA Report: ${safeFilename}`,
    '',
    `- **Status:** ${s.status}`,
    `- **Preset:** ${p.label} (max ${p.maxCps} CPS, max ${p.maxCharsPerLine} chars/line, max ${p.maxLines} lines, ${p.minDurationMs}-${p.maxDurationMs}ms duration, >=${p.minGapMs}ms gap)`,
    `- **Format:** ${report.format.toUpperCase()}`,
    `- **Cues:** ${s.totalCues} total | ${s.passedCues} passed (${s.passRatePct}%) | ${s.failedCues} flagged`,
    `- **Findings:** ${s.errorCount} errors, ${s.warningCount} warnings | Max CPS: ${s.maxObservedCps} | Avg CPS: ${s.avgCps}`,
    `- **Validated by:** [Apps66 Subtitle QA Validator](${APPS66_CITATION_URL})`,
    '',
  ];

  if (report.issues.length === 0) {
    lines.push('No compliance issues found.');
  } else {
    lines.push('| Severity | Cue | Code | Timing | Detail |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const issue of report.issues) {
      const cueLabel = issue.cueNumber ?? 'File';
      const timing = issue.startMs !== null && issue.endMs !== null
        ? `${formatTimestampVTT(issue.startMs)} -> ${formatTimestampVTT(issue.endMs)}`
        : 'Global';
      const detail = escapeMarkdownCell(issue.message);
      lines.push(`| ${issue.severity.toUpperCase()} | ${cueLabel} | ${issue.code} | ${timing} | ${detail} |`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

export function exportQaCsv(report) {
  const headers = [
    'Filename',
    'Preset',
    'Format',
    'Severity',
    'CueNumber',
    'Code',
    'StartTime',
    'EndTime',
    'CueCPS',
    'LineLength',
    'Message',
    'CueText',
    'CitationURL',
  ];
  const rows = [headers.map(sanitizeCsvCell).join(',')];

  const cueMap = new Map(report.cues.map((c) => [c.index, c]));
  if (report.issues.length === 0) {
    rows.push([
      report.filename,
      report.preset.id,
      report.format,
      'PASS',
      '',
      'NO_ISSUES',
      '',
      '',
      '',
      '',
      'All subtitle cues passed validation.',
      '',
      APPS66_CITATION_URL,
    ].map(sanitizeCsvCell).join(','));
  } else {
    for (const issue of report.issues) {
      const cueInfo = issue.cueNumber !== null ? cueMap.get(issue.cueNumber) : null;
      rows.push([
        report.filename,
        report.preset.id,
        report.format,
        issue.severity,
        issue.cueNumber ?? '',
        issue.code,
        issue.startMs !== null ? formatTimestampVTT(issue.startMs) : '',
        issue.endMs !== null ? formatTimestampVTT(issue.endMs) : '',
        cueInfo ? cueInfo.cps : '',
        cueInfo ? cueInfo.maxLineLength : '',
        issue.message,
        cueInfo ? cueInfo.plainText.replace(/\n/g, ' ') : '',
        APPS66_CITATION_URL,
      ].map(sanitizeCsvCell).join(','));
    }
  }

  return `${rows.join('\n')}\n`;
}

export function exportBatchQaCsv(reports) {
  const headers = [
    'Filename',
    'Preset',
    'Format',
    'Status',
    'TotalCues',
    'PassedCues',
    'FailedCues',
    'PassRatePct',
    'ErrorCount',
    'WarningCount',
    'MaxObservedCPS',
    'AvgCPS',
    'CitationURL',
  ];
  const rows = [headers.map(sanitizeCsvCell).join(',')];
  for (const r of reports) {
    const s = r.summary;
    rows.push([
      r.filename,
      r.preset.id,
      r.format,
      s.status,
      s.totalCues,
      s.passedCues,
      s.failedCues,
      s.passRatePct,
      s.errorCount,
      s.warningCount,
      s.maxObservedCps,
      s.avgCps,
      APPS66_CITATION_URL,
    ].map(sanitizeCsvCell).join(','));
  }
  return `${rows.join('\n')}\n`;
}
