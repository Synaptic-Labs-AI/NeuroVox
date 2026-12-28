// src/adapters/RetiredModels.test.ts
//
// Retired models must disappear from every picker, and a saved selection of one must move to
// a replacement the plugin can actually offer.
//
// Run with: npm test

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { AIAdapter, AIModels, AIProvider } from './AIAdapter';
import { RETIRED_MODEL_REPLACEMENTS, getRetiredModelReplacement, isRetiredModel } from './RetiredModels';
import { DEFAULT_SETTINGS, NeuroVoxSettings, migrateRetiredModels } from '../settings/Settings';
import { ChatCompletionResponse, ModelListResponse, TranscriptionResponse } from '../types';

const providersWithRetirements = Object.keys(RETIRED_MODEL_REPLACEMENTS) as AIProvider[];

describe('retired model table', () => {
    it('maps the OpenAI models shutting down on 2026-12-11 and 2027-01-14 to OpenAI\'s replacements', () => {
        for (const [from, to] of [
            ['gpt-5', 'gpt-6.2-sol'],
            ['gpt-5-mini', 'gpt-6.1-terra'],
            ['gpt-5-nano', 'gpt-6-luna'],
            ['o3', 'gpt-6.2-sol'],
            ['o3-pro', 'gpt-6.2-sol'],
            ['gpt-4o', 'gpt-6-luna'],
            ['gpt-4o-mini', 'gpt-6-luna'],
        ]) {
            assert.equal(getRetiredModelReplacement(AIProvider.OpenAI, from), to, from);
            assert.equal(getRetiredModelReplacement(AIProvider.OpenRouter, `openai/${from}`), `openai/${to}`, from);
        }
    });

    it('is keyed per provider', () => {
        // Groq shut qwen3-32b down; OpenRouter still serves a model with the same id.
        assert.ok(isRetiredModel(AIProvider.Groq, 'qwen/qwen3-32b'));
        assert.ok(!isRetiredModel(AIProvider.OpenRouter, 'qwen/qwen3-32b'));
        assert.ok(!isRetiredModel(AIProvider.OpenAI, 'openai/gpt-5'));
        assert.ok(!isRetiredModel(AIProvider.OpenAI, 'toString'));
    });

    for (const provider of providersWithRetirements) {
        it(`${provider}: no retired model is still in the static catalog`, () => {
            for (const model of AIModels[provider]) {
                assert.ok(!isRetiredModel(provider, model.id), model.id);
            }
        });

        it(`${provider}: every replacement is offered in the static catalog and is not itself retired`, () => {
            for (const [from, to] of Object.entries(RETIRED_MODEL_REPLACEMENTS[provider])) {
                const category = /transcribe|whisper|universal-3/.test(from) ? 'transcription' : 'language';
                assert.ok(AIModels[provider].some(m => m.id === to && m.category === category), `${from} -> ${to}`);
                assert.ok(!isRetiredModel(provider, to), to);
            }
        });
    }
});

describe('migrateRetiredModels', () => {
    const settingsWith = (overrides: Partial<NeuroVoxSettings>): NeuroVoxSettings => ({ ...DEFAULT_SETTINGS, ...overrides });

    it('moves a saved retired post-processing model to its replacement on the same provider', () => {
        const settings = settingsWith({ postProcessingProvider: AIProvider.OpenAI, postProcessingModel: 'gpt-5-mini' });
        const changes = migrateRetiredModels(settings);
        assert.deepEqual(changes, [{ setting: 'postProcessingModel', from: 'gpt-5-mini', to: 'gpt-6.1-terra' }]);
        assert.equal(settings.postProcessingModel, 'gpt-6.1-terra');
        assert.equal(settings.postProcessingProvider, AIProvider.OpenAI);
    });

    it('migrates OpenRouter and Groq selections', () => {
        const openRouter = settingsWith({ postProcessingProvider: AIProvider.OpenRouter, postProcessingModel: 'anthropic/claude-sonnet-4.5' });
        migrateRetiredModels(openRouter);
        assert.equal(openRouter.postProcessingModel, 'anthropic/claude-sonnet-5.5');

        const groq = settingsWith({ postProcessingProvider: AIProvider.Groq, postProcessingModel: 'llama-3.1-8b-instant' });
        migrateRetiredModels(groq);
        assert.equal(groq.postProcessingModel, 'openai/gpt-oss-20b');
    });

    for (const [provider, id, replacement] of [
        [AIProvider.OpenAI, 'whisper-1', 'gpt-transcribe'],
        [AIProvider.OpenAI, 'gpt-4o-transcribe', 'gpt-transcribe'],
        [AIProvider.OpenAI, 'gpt-4o-transcribe-diarize', 'gpt-transcribe'],
        [AIProvider.OpenAI, 'gpt-4o-mini-transcribe', 'gpt-transcribe'],
        [AIProvider.OpenAI, 'gpt-4o-mini-transcribe-2025-03-20', 'gpt-transcribe'],
        [AIProvider.OpenAI, 'gpt-4o-mini-transcribe-2025-12-15', 'gpt-transcribe'],
        [AIProvider.OpenAI, 'gpt-live-transcribe', 'gpt-transcribe'],
        [AIProvider.AssemblyAI, 'universal-3-pro', 'assemblyai-stt-3-7'],
        [AIProvider.AssemblyAI, 'universal-3-5-pro', 'assemblyai-stt-3-7'],
        [AIProvider.OpenRouter, 'openai/whisper-1', 'openai/gpt-transcribe'],
    ] as const) {
        it('migrates ' + id + ' once without changing providers or summaries', () => {
            const settings = settingsWith({ transcriptionProvider: provider, transcriptionModel: id });
            assert.deepEqual(migrateRetiredModels(settings), [{ setting: 'transcriptionModel', from: id, to: replacement }]);
            assert.equal(settings.transcriptionProvider, provider);
            assert.equal(settings.transcriptionModel, replacement);
            assert.equal(settings.postProcessingModel, DEFAULT_SETTINGS.postProcessingModel);
            assert.deepEqual(migrateRetiredModels(settings), []);
        });
    }

    it('leaves current models and the defaults alone', () => {
        const settings = settingsWith({});
        assert.deepEqual(migrateRetiredModels(settings), []);
        assert.equal(settings.postProcessingModel, DEFAULT_SETTINGS.postProcessingModel);
        assert.equal(settings.transcriptionModel, DEFAULT_SETTINGS.transcriptionModel);

        const sol = settingsWith({ postProcessingModel: 'gpt-6.2-sol' });
        assert.deepEqual(migrateRetiredModels(sol), []);
    });

    it('does not treat an id as retired on a provider that did not retire it', () => {
        const settings = settingsWith({ postProcessingProvider: AIProvider.OpenRouter, postProcessingModel: 'qwen/qwen3-32b' });
        assert.deepEqual(migrateRetiredModels(settings), []);
        assert.equal(settings.postProcessingModel, 'qwen/qwen3-32b');
    });
});

/** Adapter whose /models endpoint returns a fixed catalog. */
class CatalogAdapter extends AIAdapter {
    constructor(private readonly catalog: ModelListResponse) {
        super({} as NeuroVoxSettings, AIProvider.OpenAI);
    }
    getApiKey(): string { return 'test-key'; }
    protected setApiKeyInternal(): void {}
    protected getApiBaseUrl(): string { return 'https://example.test'; }
    protected getTextGenerationEndpoint(): string { return '/chat/completions'; }
    protected getTranscriptionEndpoint(): string { return '/audio/transcriptions'; }
    protected getModelListEndpoint(): string { return '/models'; }
    protected async probeApiKey(): Promise<void> {}
    protected parseTextGenerationResponse(response: ChatCompletionResponse): string { return response.choices[0].message.content; }
    protected parseTranscriptionResponse(response: TranscriptionResponse): string { return response.text; }
    protected async makeAPIRequest<T>(): Promise<T> { return this.catalog as T; }
}

describe('live model catalogs', () => {
    it('hide retired models the provider still lists before their shutdown date', async () => {
        const adapter = new CatalogAdapter({
            data: [{ id: 'gpt-live-transcribe' }, { id: 'whisper-1' }, { id: 'gpt-4o-mini-transcribe' }, { id: 'gpt-5' }, { id: 'o3-pro' }, { id: 'gpt-4o-mini' }, { id: 'gpt-6.2-sol' }],
        } as ModelListResponse);
        assert.deepEqual((await adapter.fetchTranscriptionModels()).map(m => m.id), ['gpt-transcribe']);
        const ids = (await adapter.fetchLanguageModels()).map(m => m.id);
        assert.ok(ids.includes('gpt-6.2-sol'));
        for (const retired of ['gpt-5', 'o3-pro', 'gpt-4o-mini']) {
            assert.ok(!ids.includes(retired), retired);
        }
    });
});
