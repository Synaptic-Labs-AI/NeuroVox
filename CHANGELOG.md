# NeuroVox changelog

## 1.2.0 — 2026-12-28

- Transcribe recordings with OpenRouter. The model picker now uses its live speech catalog and keeps your selection if the catalog is unavailable.
- Select text in a note and run **Process selected transcript** to work on a copy. Review the result and insert it below the original. Sending the copy to a cloud provider requires an explicit tap.
- Try **Start iOS voice capture** on iOS or iPadOS 26 or later with Obsidian 1.15 or later. This experimental option opens Obsidian Quick Capture and uses its save location. No API key or Shortcut is required. You can use Apple Writing Tools from the edit menu on supported devices. The iOS handoff was tested in simulation only.
- Saved selections for retiring OpenAI and AssemblyAI transcription models migrate to replacements on the same provider. Realtime-only models are excluded from file uploads.
- Updated the fallback model list with GPT-6.3 Astra, Claude Sonnet and Opus 5.6, Gemini Helium and DeepSeek V4.1 Flash.

[Changes in #46](https://github.com/Synaptic-Labs-AI/NeuroVox/pull/46)

## 1.1.9 — 2026-12-07

- Replace retiring GPT-5, o3, GPT-4o, Claude Sonnet 4.5, Gemini 2.5 Flash, and shut-down Groq language models with current models on the same provider ([#44](https://github.com/Synaptic-Labs-AI/NeuroVox/pull/44)).
- Migrate saved selections, including dated OpenAI snapshots, on load and hide retired ids from live model menus.

## 1.1.8 — 2026-11-19

- Save recordings to the vault before transcription starts, and recover interrupted recording segments so failed transcription can be retried from the original audio ([#36](https://github.com/Synaptic-Labs-AI/NeuroVox/pull/36)).
- Prefer AssemblyAI STT 3.7 for recorded transcription while retaining older Universal model selections. Keep transcripts free of fillers ([#40](https://github.com/Synaptic-Labs-AI/NeuroVox/pull/40)).
- Add GPT-6.2 Sol/Astra and Gemini 4 Hydrogen/Neon to language-model fallbacks, so they stay selectable when live discovery is unavailable ([#41](https://github.com/Synaptic-Labs-AI/NeuroVox/pull/41), [#42](https://github.com/Synaptic-Labs-AI/NeuroVox/pull/42)).
- Address Obsidian plugin lint findings ([#35](https://github.com/Synaptic-Labs-AI/NeuroVox/pull/35)).
