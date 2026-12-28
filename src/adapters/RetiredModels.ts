// src/adapters/RetiredModels.ts
//
// Models their providers have shut down, or will shut down by March 2027,
// mapped to each provider's recommended replacement. Two things read this table:
//   - the model pickers, which hide these ids even when a live /models catalog still lists them;
//   - the settings migration on load, which moves a saved selection to the replacement.
//
// Keys are per provider because the same id can mean different things on different providers
// (for example `qwen/qwen3-32b` is retired on Groq but still served by OpenRouter).
//
// Speech models checked 2026-12-28: https://www.assemblyai.com/docs/pre-recorded-audio/select-the-speech-model
// Sources:
//   OpenAI:    https://developers.openai.com/api/docs/deprecations
//   Groq:      https://console.groq.com/docs/deprecations
//   Anthropic: https://platform.claude.com/docs/en/about-claude/model-deprecations
//   Google:    https://aistudio.google.com/docs/deprecations

// Type-only import: AIAdapter imports this module, so a value import would be circular.
import type { AIProvider } from './AIAdapter';

/** OpenAI retirements, keyed by bare OpenAI model id. */
const OPENAI_RETIREMENTS: Record<string, string> = {
    // January 20 and February 26, 2027. The newer mini snapshot is also retiring.
    'whisper-1': 'gpt-transcribe',
    'gpt-4o-transcribe': 'gpt-transcribe',
    'gpt-4o-transcribe-diarize': 'gpt-transcribe',
    'gpt-4o-mini-transcribe': 'gpt-transcribe',
    'gpt-4o-mini-transcribe-2025-03-20': 'gpt-transcribe',
    'gpt-4o-mini-transcribe-2025-12-15': 'gpt-transcribe',
    // Shut down 2026-12-11.
    'gpt-5': 'gpt-6.2-sol',
    'gpt-5-2025-08-07': 'gpt-6.2-sol',
    'gpt-5-mini': 'gpt-6.1-terra',
    'gpt-5-mini-2025-08-07': 'gpt-6.1-terra',
    'gpt-5-nano': 'gpt-6-luna',
    'gpt-5-nano-2025-08-07': 'gpt-6-luna',
    'o3': 'gpt-6.2-sol',
    'o3-2025-04-16': 'gpt-6.2-sol',
    // OpenAI's replacement is gpt-6.2-sol with `reasoning.mode: pro`, which only the Responses
    // API accepts. This plugin uses Chat Completions, so the plain model is the closest match.
    'o3-pro': 'gpt-6.2-sol',
    'o3-pro-2025-06-10': 'gpt-6.2-sol',
    'gpt-5-pro': 'gpt-6.2-sol',
    'gpt-5-pro-2025-10-06': 'gpt-6.2-sol',
    // Shut down 2027-01-14. OpenAI lists the dated snapshots; the bare aliases point at
    // gpt-4o-2024-08-06 and gpt-4o-mini-2024-07-18, so they stop working with them.
    'gpt-4o': 'gpt-6-luna',
    'gpt-4o-2024-08-06': 'gpt-6-luna',
    'gpt-4o-2024-11-20': 'gpt-6-luna',
    'gpt-4o-mini': 'gpt-6-luna',
    'gpt-4o-mini-2024-07-18': 'gpt-6-luna',
};

/** OpenRouter forwards to the model's maker, so it inherits the maker's shutdown. */
const OPENROUTER_RETIREMENTS: Record<string, string> = {
    ...Object.fromEntries(
        Object.entries(OPENAI_RETIREMENTS).map(([from, to]) => [`openai/${from}`, `openai/${to}`])
    ),
    // OpenRouter does not yet list AssemblyAI STT 3.7. Use its current Universal route.
    'assemblyai/universal-3-pro': 'assemblyai/universal-3-6-pro',
    'assemblyai/universal-3-5-pro': 'assemblyai/universal-3-6-pro',
    // Retired on Anthropic's API 2026-11-30.
    'anthropic/claude-sonnet-4.5': 'anthropic/claude-sonnet-5.5',
    // Shut down on the Gemini API 2026-12-01.
    'google/gemini-2.5-flash': 'google/gemini-3.5-flash-lite',
};

/** Keyed by AIProvider value. */
export const RETIRED_MODEL_REPLACEMENTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    assemblyai: {
        'universal-3-pro': 'assemblyai-stt-3-7',
        'universal-3-5-pro': 'assemblyai-stt-3-7',
    },
    openai: {
        ...OPENAI_RETIREMENTS,
        // A previous live picker incorrectly offered a session model for file uploads.
        'gpt-live-transcribe': 'gpt-transcribe',
    },
    openrouter: OPENROUTER_RETIREMENTS,
    groq: {
        // Already shut down on Groq (2026-03-09 to 2026-08-16).
        'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
        'llama-3.1-8b-instant': 'openai/gpt-oss-20b',
        'meta-llama/llama-4-scout-17b-16e-instruct': 'openai/gpt-oss-120b',
        'meta-llama/llama-4-maverick-17b-128e-instruct': 'openai/gpt-oss-120b',
        'qwen/qwen3-32b': 'openai/gpt-oss-120b',
        'moonshotai/kimi-k2-instruct-0905': 'openai/gpt-oss-120b',
    },
};

/** The replacement for a retired model, or undefined when the model is not retired. */
export function getRetiredModelReplacement(provider: AIProvider, modelId: string): string | undefined {
    const table = RETIRED_MODEL_REPLACEMENTS[provider];
    return table && Object.prototype.hasOwnProperty.call(table, modelId) ? table[modelId] : undefined;
}

export function isRetiredModel(provider: AIProvider, modelId: string): boolean {
    return getRetiredModelReplacement(provider, modelId) !== undefined;
}
