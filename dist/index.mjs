import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { validateSubtitles } from './core.mjs';

const SUBTITLE_EXTENSIONS = new Set(['.srt', '.vtt', '.sbv', '.ass', '.ssa']);
const DEFAULT_IGNORED_DIRS = new Set(['.git', 'node_modules']);
const VALID_PROFILES = new Set(['netflix', 'netflix_en', 'netflix_non_en', 'netflix-kids', 'bbc', 'bbc-online', 'youtube']);
const VALID_FAIL_ON = new Set(['error', 'warning', 'none']);

export function getInput(name, env = process.env) {
  const key = `INPUT_${name.replace(/ /g, '_').toUpperCase()}`;
  const raw = env[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export function parseBool(value, defaultValue = true) {
  if (value === '') return defaultValue;
  const low = value.toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(low)) return true;
  if (['false', '0', 'no', 'off'].includes(low)) return false;
  throw new Error(`Invalid boolean input value: "${value}"`);
}

export function parseOptionalPositiveNumber(name, raw) {
  if (raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Input "${name}" must be a positive number, received "${raw}"`);
  }
  return n;
}

export function parseOptionalNonNegativeNumber(name, raw) {
  if (raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`Input "${name}" must be a non-negative number, received "${raw}"`);
  }
  return n;
}

export function parseOptionalPositiveInt(name, raw) {
  if (raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`Input "${name}" must be a positive integer, received "${raw}"`);
  }
  return n;
}

export function escapeCommandValue(value) {
  return String(value ?? '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
}

export function escapeCommandProperty(value) {
  return escapeCommandValue(value)
    .replace(/:/g, '%3A')
    .replace(/,/g, '%2C');
}

function escapeMarkdownText(value) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/`/g, '\\`')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

function isWithinDirectory(candidatePath, rootPath) {
  const rel = path.relative(rootPath, candidatePath);
  if (rel === '') return true;
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

function toPosixDisplay(relNative) {
  return path.sep === '\\' ? relNative.split('\\').join('/') : relNative;
}

function globToRegExp(pattern) {
  const norm = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  let out = '^';
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i];
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else if ('.+^$()|[]\\{}'.includes(ch)) {
      out += '\\' + ch;
    } else {
      out += ch;
    }
  }
  out += '$';
  return new RegExp(out);
}

function walkSubtitles(rootDir, realCwd, collected) {
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      if (DEFAULT_IGNORED_DIRS.has(entry.name)) continue;
      walkSubtitles(full, realCwd, collected);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SUBTITLE_EXTENSIONS.has(ext)) {
        const realFile = fs.realpathSync(full);
        if (!isWithinDirectory(realFile, realCwd)) continue;
        const relNative = path.relative(realCwd, realFile);
        collected.push({ absPath: realFile, displayPath: toPosixDisplay(relNative) });
      }
    }
  }
}

export function resolveSubtitleFiles(pathsInput, cwd) {
  const realCwd = fs.realpathSync(cwd);
  const tokens = (pathsInput || '.')
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (tokens.length === 0) tokens.push('.');

  const byRealPath = new Map();
  let allWalked = null;

  const ensureWalked = () => {
    if (allWalked === null) {
      allWalked = [];
      walkSubtitles(realCwd, realCwd, allWalked);
      allWalked.sort((a, b) => a.displayPath.localeCompare(b.displayPath));
    }
    return allWalked;
  };

  for (const token of tokens) {
    if (token.includes('*') || token.includes('?')) {
      const rx = globToRegExp(token);
      for (const item of ensureWalked()) {
        if (rx.test(item.displayPath)) {
          byRealPath.set(item.absPath, item);
        }
      }
      continue;
    }

    const abs = path.resolve(realCwd, token);
    if (!isWithinDirectory(abs, realCwd)) {
      throw new Error(`Path "${token}" escapes the workspace directory.`);
    }
    if (!fs.existsSync(abs)) {
      throw new Error(`Input path does not exist: "${token}"`);
    }
    const lstat = fs.lstatSync(abs);
    if (lstat.isSymbolicLink()) {
      throw new Error(`Refusing symlink input path: "${token}"`);
    }
    const realTarget = fs.realpathSync(abs);
    if (!isWithinDirectory(realTarget, realCwd)) {
      throw new Error(`Resolved path "${token}" escapes the workspace directory via symlink.`);
    }

    if (lstat.isDirectory()) {
      const dirFiles = [];
      walkSubtitles(realTarget, realCwd, dirFiles);
      for (const item of dirFiles) {
        byRealPath.set(item.absPath, item);
      }
    } else if (lstat.isFile()) {
      const relNative = path.relative(realCwd, realTarget);
      byRealPath.set(realTarget, { absPath: realTarget, displayPath: toPosixDisplay(relNative) });
    }
  }

  return [...byRealPath.values()].sort((a, b) => a.displayPath.localeCompare(b.displayPath));
}

function lstatIfPresent(p) {
  try {
    return fs.lstatSync(p);
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

function writeContainedReport(realCwd, reportRelPath, content) {
  const targetAbs = path.resolve(realCwd, reportRelPath);
  if (!isWithinDirectory(targetAbs, realCwd) || targetAbs === realCwd) {
    throw new Error(`json-report path "${reportRelPath}" escapes the workspace directory.`);
  }

  // Walk every path segment from realCwd to targetAbs using lstatSync (catches dangling symlinks too)
  const relSegments = path.relative(realCwd, targetAbs).split(path.sep).filter(Boolean);
  let cursor = realCwd;
  for (let i = 0; i < relSegments.length - 1; i++) {
    cursor = path.join(cursor, relSegments[i]);
    const st = lstatIfPresent(cursor);
    if (st) {
      if (st.isSymbolicLink() || !st.isDirectory()) {
        throw new Error(`Refusing non-directory or symlink parent in json-report path: "${reportRelPath}"`);
      }
      const realParent = fs.realpathSync(cursor);
      if (!isWithinDirectory(realParent, realCwd)) {
        throw new Error(`json-report parent escapes workspace: "${reportRelPath}"`);
      }
    } else {
      fs.mkdirSync(cursor);
    }
  }

  const destStat = lstatIfPresent(targetAbs);
  if (destStat) {
    if (destStat.isSymbolicLink() || destStat.isDirectory()) {
      throw new Error(`Refusing symlink or directory target for json-report: "${reportRelPath}"`);
    }
  }

  // Write to a brand-new O_EXCL temp file inside the validated parent dir, then atomically rename over targetAbs.
  // This guarantees neither existing hardlinks nor dangling symlinks can ever mutate an external target inode.
  const parentDir = path.dirname(targetAbs);
  const tmpName = `.subtitle-qa-${process.pid}-${crypto.randomBytes(8).toString('hex')}.tmp`;
  const tmpPath = path.join(parentDir, tmpName);
  const exclFlags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL;
  const fd = fs.openSync(tmpPath, exclFlags, 0o644);
  try {
    fs.writeFileSync(fd, content, 'utf8');
  } catch (err) {
    try { fs.closeSync(fd); } catch {}
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
  fs.closeSync(fd);
  try {
    fs.renameSync(tmpPath, targetAbs);
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

function appendOutput(filePath, key, value) {
  if (!filePath) return;
  const line = `${key}=${String(value).replace(/[\r\n]+/g, ' ')}\n`;
  fs.appendFileSync(filePath, line, 'utf8');
}

function buildSummaryMarkdown(results, profile, totals, passed) {
  const lines = [
    `## Subtitle QA Report (${passed ? 'PASS' : 'FAIL'})`,
    '',
    `- **Profile:** \`${escapeMarkdownText(profile)}\``,
    `- **Files checked:** ${results.length}`,
    `- **Errors:** ${totals.errors} | **Warnings:** ${totals.warnings}`,
    '',
    '| File | Format | Cues | Errors | Warnings | Max CPS | Status |',
    '| :--- | :--- | ---: | ---: | ---: | ---: | :---: |',
  ];
  for (const item of results) {
    const status = item.errors === 0 ? (item.warnings === 0 ? 'PASS' : 'WARN') : 'FAIL';
    const maxCps = Number.isFinite(item.maxObservedCps) ? item.maxObservedCps.toFixed(1) : '0.0';
    lines.push(
      `| ${escapeMarkdownText(item.file)} | ${escapeMarkdownText(item.format)} | ${item.cues} | ${item.errors} | ${item.warnings} | ${maxCps} | ${status} |`
    );
  }
  lines.push('');
  return lines.join('\n');
}

export function decodeSubtitleBuffer(buf, displayPath = '<buffer>') {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    if ((buf.length - 2) % 2 !== 0) {
      throw new Error(`Invalid odd-byte-length UTF-16 LE subtitle file: "${displayPath}"`);
    }
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    if ((buf.length - 2) % 2 !== 0) {
      throw new Error(`Invalid odd-byte-length UTF-16 BE subtitle file: "${displayPath}"`);
    }
    const swapped = Buffer.alloc(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString('utf16le');
  }
  return buf.toString('utf8');
}

export function runAction({ env = process.env, cwd = process.cwd(), stdout = process.stdout } = {}) {
  const realCwd = fs.realpathSync(cwd);
  const pathsInput = getInput('paths', env) || '.';
  const profile = (getInput('profile', env) || 'netflix_en').toLowerCase();
  if (!VALID_PROFILES.has(profile)) {
    throw new Error(`Unsupported profile "${profile}". Expected one of: ${[...VALID_PROFILES].join(', ')}`);
  }

  const failOn = (getInput('fail-on', env) || 'error').toLowerCase();
  if (!VALID_FAIL_ON.has(failOn)) {
    throw new Error(`Unsupported fail-on value "${failOn}". Expected error, warning, or none.`);
  }

  const annotate = parseBool(getInput('annotate', env), true);
  const writeSummary = parseBool(getInput('summary', env), true);
  const jsonReportPath = getInput('json-report', env);

  const overrides = {};
  const maxCps = parseOptionalPositiveNumber('max-cps', getInput('max-cps', env));
  const maxCpl = parseOptionalPositiveInt('max-cpl', getInput('max-cpl', env));
  const maxLines = parseOptionalPositiveInt('max-lines', getInput('max-lines', env));
  const minDur = parseOptionalNonNegativeNumber('min-duration-ms', getInput('min-duration-ms', env));
  const maxDur = parseOptionalPositiveNumber('max-duration-ms', getInput('max-duration-ms', env));
  const minGap = parseOptionalNonNegativeNumber('min-gap-ms', getInput('min-gap-ms', env));
  if (maxCps !== undefined) overrides.maxCps = maxCps;
  if (maxCpl !== undefined) overrides.maxCharsPerLine = maxCpl;
  if (maxLines !== undefined) overrides.maxLines = maxLines;
  if (minDur !== undefined) overrides.minDurationMs = minDur;
  if (maxDur !== undefined) overrides.maxDurationMs = maxDur;
  if (minGap !== undefined) overrides.minGapMs = minGap;

  const files = resolveSubtitleFiles(pathsInput, realCwd);
  if (files.length === 0) {
    throw new Error(`No subtitle files (.srt, .vtt, .sbv, .ass, .ssa) matched paths: "${pathsInput}"`);
  }

  const results = [];
  const totals = { errors: 0, warnings: 0 };
  const MAX_ANNOTATIONS = 50;
  let emittedAnnotations = 0;
  let omittedAnnotations = 0;

  for (const { absPath, displayPath } of files) {
    const raw = decodeSubtitleBuffer(fs.readFileSync(absPath), displayPath);
    const report = validateSubtitles(raw, { filename: displayPath, profile, ...overrides });
    const fileErrors = report.summary.errorCount;
    const fileWarnings = report.summary.warningCount;
    totals.errors += fileErrors;
    totals.warnings += fileWarnings;

    results.push({
      file: displayPath,
      format: report.format,
      cues: report.summary.totalCues,
      errors: fileErrors,
      warnings: fileWarnings,
      maxObservedCps: report.summary.maxObservedCps,
      issues: report.issues,
    });

    if (annotate) {
      for (const issue of report.issues) {
        if (emittedAnnotations >= MAX_ANNOTATIONS) {
          omittedAnnotations++;
          continue;
        }
        const level = issue.severity === 'error' ? 'error' : 'warning';
        const title = escapeCommandProperty(`Subtitle QC (${issue.code})`);
        const fileProp = escapeCommandProperty(displayPath);
        const msg = escapeCommandValue(issue.message);
        stdout.write(`::${level} file=${fileProp},title=${title}::${msg}\n`);
        emittedAnnotations++;
      }
    }
  }

  if (annotate && omittedAnnotations > 0) {
    stdout.write(`::notice::${omittedAnnotations} additional subtitle QC annotation(s) omitted after reaching the ${MAX_ANNOTATIONS}-annotation display cap.\n`);
  }

  const passed =
    failOn === 'none'
      ? true
      : failOn === 'warning'
        ? totals.errors === 0 && totals.warnings === 0
        : totals.errors === 0;

  if (jsonReportPath) {
    writeContainedReport(
      realCwd,
      jsonReportPath,
      JSON.stringify({ profile, failOn, passed, totals, files: results }, null, 2) + '\n'
    );
  }

  appendOutput(env.GITHUB_OUTPUT, 'passed', String(passed));
  appendOutput(env.GITHUB_OUTPUT, 'files-checked', String(results.length));
  appendOutput(env.GITHUB_OUTPUT, 'errors', String(totals.errors));
  appendOutput(env.GITHUB_OUTPUT, 'warnings', String(totals.warnings));

  if (writeSummary && env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, buildSummaryMarkdown(results, profile, totals, passed), 'utf8');
  }

  stdout.write(
    `Subtitle QA (${profile}): checked ${results.length} file(s), ${totals.errors} error(s), ${totals.warnings} warning(s) -> ${passed ? 'PASS' : 'FAIL'}\n`
  );

  return { passed, filesChecked: results.length, totals, results };
}
