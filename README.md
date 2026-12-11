# Subtitle QA Validator Action

Offline GitHub Action that validates `.srt`, `.vtt` (WebVTT), `.sbv` (YouTube), and `.ass`/`.ssa` subtitle files against Netflix, BBC, YouTube, or custom broadcast QC rules directly on the GitHub runner.

- Zero network calls and zero runtime dependencies (`node24`).
- Emits file-level GitHub Actions annotations (`::error` / `::warning`, capped at 50 with an overflow notice) and a Markdown table in `$GITHUB_STEP_SUMMARY`.
- Catches reading-speed violations (CPS), line-length violations (CPL), duration bounds, overlapping cues, minimum gap violations, malformed blocks, and UTF-8 BOM issues.

## Quick Start

```yaml
name: Subtitle QC
on: [push, pull_request]

jobs:
  validate-subtitles:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: PeakProductivity/subtitle-validator-action@v1
        with:
          paths: |
            subtitles/**/*.srt
            captions/**/*.vtt
          profile: netflix_en
          fail-on: error
```

## Inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `paths` | `.` | Newline- or comma-separated files, directories, or glob patterns (`*.srt` matches repo root; `**/*.srt` matches subdirectories; `.git` and `node_modules` are skipped; brace patterns like `{a,b}` are not supported). |
| `profile` | `netflix_en` | Preset: `netflix_en`, `netflix_non_en`, `bbc`, `bbc-online`, or `youtube`. |
| `fail-on` | `error` | `error` (fail on errors), `warning` (fail on errors or warnings), or `none` (report only). |
| `max-cps` | `""` | Optional positive numeric override for maximum characters per second. |
| `max-cpl` | `""` | Optional positive integer override for maximum characters per line. |
| `max-lines` | `""` | Optional positive integer override for maximum lines per cue. |
| `min-duration-ms` | `""` | Optional non-negative numeric override for minimum cue duration in ms (`0` disables the minimum duration check). |
| `max-duration-ms` | `""` | Optional positive numeric override for maximum cue duration in ms. |
| `min-gap-ms` | `""` | Optional non-negative numeric override for minimum inter-cue gap in ms (`0` allows back-to-back cues while still catching overlaps). |
| `annotate` | `true` | Emit file-level GitHub Actions `::error` and `::warning` annotations (up to 50 per run). |
| `summary` | `true` | Append a Markdown summary table to `$GITHUB_STEP_SUMMARY`. |
| `json-report` | `""` | Optional workspace-relative file path to write the full JSON QC report. |

## Outputs

| Output | Description |
| :--- | :--- |
| `passed` | `'true'` or `'false'` according to `fail-on`. |
| `files-checked` | Number of subtitle files validated. |
| `errors` | Total errors across all files. |
| `warnings` | Total warnings across all files. |

## Built-In Profiles

| Profile | Max CPS | Max CPL | Max Lines | Duration | Min Gap |
| :--- | ---: | ---: | ---: | :--- | ---: |
| `netflix_en` | 20 | 42 | 2 | 833-7000 ms | 83 ms |
| `netflix_non_en` | 17 | 42 | 2 | 833-7000 ms | 83 ms |
| `bbc` | 17 | 37 | 2 | 833-7000 ms | 83 ms |
| `bbc-online` | 17 | 42 | 2 | 833-7000 ms | 83 ms |
| `youtube` | 21 | 42 | 2 | 500-7000 ms | 42 ms |

## License & Related Tools

MIT License. Powered by [subtitle-validator-core](https://github.com/PeakProductivity/subtitle-validator-core). An interactive browser-local workbench (zero file uploads) is available at [apps66.com/subtitle-validator](https://apps66.com/subtitle-validator).
