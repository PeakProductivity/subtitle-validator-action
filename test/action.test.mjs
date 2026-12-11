import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runAction, escapeCommandProperty, escapeCommandValue, decodeSubtitleBuffer } from '../dist/index.mjs';

const ACTION_MAIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/main.mjs');

function makeWorkspace(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sub-action-test-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (Buffer.isBuffer(content)) {
      fs.writeFileSync(abs, content);
    } else {
      fs.writeFileSync(abs, content, 'utf8');
    }
  }
  return dir;
}

function captureStdout() {
  let buf = '';
  return {
    stream: { write(chunk) { buf += String(chunk); } },
    text: () => buf,
  };
}

const VALID_SRT = [
  '1',
  '00:00:01,000 --> 00:00:03,000',
  'Hello world.',
  '',
  '2',
  '00:00:03,200 --> 00:00:05,500',
  'Clean broadcast subtitles.',
  '',
].join('\n');

const BACK_TO_BACK_SRT = [
  '1',
  '00:00:01,000 --> 00:00:03,000',
  'Cue one ends cleanly.',
  '',
  '2',
  '00:00:03,000 --> 00:00:05,000',
  'Cue two starts at zero gap.',
  '',
].join('\n');

const BROKEN_SRT = [
  '1',
  '00:00:01,000 --> 00:00:02,000',
  'This single second subtitle line is far too fast for Netflix twenty CPS rules.',
  '',
  '2',
  '00:00:01,500 --> 00:00:03,500',
  'Overlapping cue text.',
  '',
].join('\n');

test('passes valid SRT and writes outputs + summary', () => {
  const dir = makeWorkspace({ 'subtitles/ep01.srt': VALID_SRT });
  const outPath = path.join(dir, 'gh_output.txt');
  const sumPath = path.join(dir, 'gh_summary.md');
  const out = captureStdout();

  const res = runAction({
    cwd: dir,
    stdout: out.stream,
    env: {
      INPUT_PATHS: 'subtitles/**/*.srt',
      INPUT_PROFILE: 'netflix_en',
      GITHUB_OUTPUT: outPath,
      GITHUB_STEP_SUMMARY: sumPath,
    },
  });

  assert.equal(res.passed, true);
  assert.equal(res.filesChecked, 1);
  assert.equal(res.totals.errors, 0);
  assert.match(fs.readFileSync(outPath, 'utf8'), /passed=true/);
  assert.match(fs.readFileSync(sumPath, 'utf8'), /Subtitle QA Report \(PASS\)/);
  assert.match(fs.readFileSync(sumPath, 'utf8'), /subtitles\/ep01\.srt/);
});

test('enforces max-cpl override (mapped to maxCharsPerLine)', () => {
  const dir = makeWorkspace({ 'line.srt': VALID_SRT });
  const out = captureStdout();

  const res = runAction({
    cwd: dir,
    stdout: out.stream,
    env: {
      INPUT_PATHS: 'line.srt',
      INPUT_PROFILE: 'netflix_en',
      'INPUT_MAX-CPL': '10',
      'INPUT_FAIL-ON': 'warning',
    },
  });

  assert.equal(res.passed, false);
  assert.ok(res.results[0].issues.some((i) => /CPL|LINE|CHARACTERS/i.test(i.code) || /characters/i.test(i.message)));
});

test('allows min-gap-ms=0 for back-to-back cues while still catching overlaps', () => {
  const dir = makeWorkspace({ 'b2b.srt': BACK_TO_BACK_SRT });
  const out = captureStdout();

  const strictDefault = runAction({
    cwd: dir,
    stdout: out.stream,
    env: { INPUT_PATHS: 'b2b.srt', INPUT_PROFILE: 'netflix_en', 'INPUT_FAIL-ON': 'warning' },
  });
  assert.equal(strictDefault.passed, false);
  assert.ok(strictDefault.totals.warnings >= 1);

  const zeroGap = runAction({
    cwd: dir,
    stdout: out.stream,
    env: { INPUT_PATHS: 'b2b.srt', INPUT_PROFILE: 'netflix_en', 'INPUT_MIN-GAP-MS': '0', 'INPUT_FAIL-ON': 'warning' },
  });
  assert.equal(zeroGap.passed, true);
  assert.equal(zeroGap.totals.warnings, 0);
});

test('fails on Netflix CPS + overlap errors and emits annotations', () => {
  const dir = makeWorkspace({ 'captions/bad.srt': BROKEN_SRT });
  const out = captureStdout();

  const res = runAction({
    cwd: dir,
    stdout: out.stream,
    env: {
      INPUT_PATHS: 'captions/bad.srt',
      INPUT_PROFILE: 'netflix_en',
      'INPUT_FAIL-ON': 'error',
    },
  });

  assert.equal(res.passed, false);
  assert.ok(res.totals.errors >= 2);
  assert.match(out.text(), /::error file=captions\/bad\.srt,/);
});

test('fail-on=none reports issues without failing', () => {
  const dir = makeWorkspace({ 'bad.srt': BROKEN_SRT });
  const out = captureStdout();

  const res = runAction({
    cwd: dir,
    stdout: out.stream,
    env: {
      INPUT_PATHS: 'bad.srt',
      'INPUT_FAIL-ON': 'none',
      INPUT_ANNOTATE: 'false',
    },
  });

  assert.equal(res.passed, true);
  assert.ok(res.totals.errors >= 2);
  assert.doesNotMatch(out.text(), /::error/);
});

test('decodes UTF-16 LE & BE BOMs cleanly and rejects odd-length UTF-16', () => {
  const utf16le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(VALID_SRT, 'utf16le')]);
  assert.equal(decodeSubtitleBuffer(utf16le, 'le.srt'), VALID_SRT);

  const beBody = Buffer.from(VALID_SRT, 'utf16le');
  for (let i = 0; i + 1 < beBody.length; i += 2) {
    const tmp = beBody[i];
    beBody[i] = beBody[i + 1];
    beBody[i + 1] = tmp;
  }
  const utf16be = Buffer.concat([Buffer.from([0xfe, 0xff]), beBody]);
  assert.equal(decodeSubtitleBuffer(utf16be, 'be.srt'), VALID_SRT);

  assert.throws(() => decodeSubtitleBuffer(Buffer.from([0xfe, 0xff, 0x00, 0x41, 0x01]), 'odd.srt'), /odd-byte-length/);
});

test('allows leading-dot filenames like ..ep01.srt and dist/**/*.srt globs', () => {
  const dir = makeWorkspace({ '..ep01.srt': VALID_SRT, 'dist/sub.srt': VALID_SRT });
  const out = captureStdout();
  const res = runAction({
    cwd: dir,
    stdout: out.stream,
    env: { INPUT_PATHS: '..ep01.srt\ndist/**/*.srt' },
  });
  assert.equal(res.passed, true);
  assert.equal(res.filesChecked, 2);
});

test('writes JSON report, blocks path traversal, and escapes Markdown + workflow commands', () => {
  const dir = makeWorkspace({ 'ok.srt': VALID_SRT });
  const out = captureStdout();

  const res = runAction({
    cwd: dir,
    stdout: out.stream,
    env: {
      INPUT_PATHS: 'ok.srt',
      'INPUT_JSON-REPORT': 'reports/qa.json',
    },
  });
  assert.equal(res.passed, true);
  const parsed = JSON.parse(fs.readFileSync(path.join(dir, 'reports/qa.json'), 'utf8'));
  assert.equal(parsed.passed, true);
  assert.equal(parsed.files.length, 1);

  assert.throws(() => {
    runAction({ cwd: dir, stdout: out.stream, env: { INPUT_PATHS: '../outside.srt' } });
  }, /escapes the workspace/);

  assert.throws(() => {
    runAction({ cwd: dir, stdout: out.stream, env: { INPUT_PATHS: 'ok.srt', 'INPUT_JSON-REPORT': '../evil.json' } });
  }, /escapes the workspace/);

  assert.equal(escapeCommandValue('a%b\rc\nd'), 'a%25b%0Dc%0Ad');
  assert.equal(escapeCommandProperty('a:b,c\n'), 'a%3Ab%2Cc%0A');
});

test('blocks symlink directory escapes on read and json-report write', (t) => {
  const outside = makeWorkspace({ 'secret.srt': VALID_SRT });
  const dir = makeWorkspace({ 'ok.srt': VALID_SRT });
  const linkPath = path.join(dir, 'escape_dir');
  try {
    fs.symlinkSync(outside, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  } catch {
    t.skip('OS does not permit creating directory symlinks/junctions');
    return;
  }

  const out = captureStdout();
  assert.throws(() => {
    runAction({ cwd: dir, stdout: out.stream, env: { INPUT_PATHS: 'escape_dir/secret.srt' } });
  }, /escapes the workspace|symlink/i);

  assert.throws(() => {
    runAction({ cwd: dir, stdout: out.stream, env: { INPUT_PATHS: 'ok.srt', 'INPUT_JSON-REPORT': 'escape_dir/out.json' } });
  }, /escapes|symlink/i);
});

test('atomic json-report write leaves outside hardlinked file untouched and rejects dangling symlinks', () => {
  const outside = makeWorkspace({ 'victim.txt': 'ORIGINAL_OUTSIDE_CONTENT' });
  const dir = makeWorkspace({ 'ok.srt': VALID_SRT });
  const victimOutside = path.join(outside, 'victim.txt');
  const hardlinkedDest = path.join(dir, 'hardlinked.json');
  fs.linkSync(victimOutside, hardlinkedDest);

  const out = captureStdout();
  const res = runAction({
    cwd: dir,
    stdout: out.stream,
    env: { INPUT_PATHS: 'ok.srt', 'INPUT_JSON-REPORT': 'hardlinked.json' },
  });
  assert.equal(res.passed, true);
  assert.equal(fs.readFileSync(victimOutside, 'utf8'), 'ORIGINAL_OUTSIDE_CONTENT');
  assert.match(fs.readFileSync(hardlinkedDest, 'utf8'), /"passed": true/);

  const danglingLink = path.join(dir, 'dangling.json');
  const outsideMissing = path.join(outside, 'never-created.json');
  let symlinkCreated = false;
  try {
    fs.symlinkSync(outsideMissing, danglingLink, 'file');
    symlinkCreated = true;
  } catch {
    // Windows without Developer Mode may disallow file symlinks
  }
  if (symlinkCreated) {
    assert.throws(() => {
      runAction({ cwd: dir, stdout: out.stream, env: { INPUT_PATHS: 'ok.srt', 'INPUT_JSON-REPORT': 'dangling.json' } });
    }, /symlink/i);
    assert.equal(fs.existsSync(outsideMissing), false);
  }
});

test('dist/main.mjs entrypoint executes and sets exit code 0 on pass and 1 on fail', () => {
  const dir = makeWorkspace({ 'ok.srt': VALID_SRT, 'bad.srt': BROKEN_SRT });
  const passRun = spawnSync(process.execPath, [ACTION_MAIN], {
    cwd: dir,
    env: { ...process.env, INPUT_PATHS: 'ok.srt', INPUT_PROFILE: 'netflix_en' },
    encoding: 'utf8',
  });
  assert.equal(passRun.status, 0, passRun.stderr || passRun.stdout);

  const failRun = spawnSync(process.execPath, [ACTION_MAIN], {
    cwd: dir,
    env: { ...process.env, INPUT_PATHS: 'bad.srt', INPUT_PROFILE: 'netflix_en' },
    encoding: 'utf8',
  });
  assert.equal(failRun.status, 1);
});
