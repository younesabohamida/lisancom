# Changelog

## 0.4.1
- Catalog: Whisper Large-v3 Turbo int8 (~990MB) as on-device option. Docs: AI_MODEL_COMPARISON, CLAUDE.md.

## 0.4.0
- Cloud translation: Worker endpoint `POST /translate` (Workers AI LLM, default gemma-4-26b-a4b-it, override with variable TRANSLATE_MODEL); app setting "Cloud translation" with consent; automatic fallback to on-device ML Kit when the network/server fails.

## 0.3.1
- Worker: default model is now Workers AI whisper-large-v3-turbo (free daily allowance); `STT_MODEL=gpt-4o-transcribe` switches to the paid, more accurate model.
## 0.2.0 — 2026-11-27
- Offline-first rewrite: on-device Whisper STT (sherpa-onnx), ML Kit translation, system TTS.
- Language-pack manager (resumable downloads, cancel, delete, SHA-256 verify).
- Arabic/German UI with RTL/LTR, senior mode, phrasebook, text translation.
- Critical-info guard (numbers, negation), Whisper hallucination filter.
- Tests, CI workflow, Windows setup script.
## 0.1.0
- Single-screen prototype.
