import { AIAdapter, AIModel, AIProvider, mergeModelCatalogs } from './AIAdapter';
import { isRetiredModel } from './RetiredModels';
import { NeuroVoxSettings } from '../settings/Settings';
import { ChatCompletionResponse, ModelListResponse, TranscriptionResponse } from '../types';

/** OpenRouter serves chat and file transcription through separate catalogs. */
export class OpenRouterAdapter extends AIAdapter {
    private apiKey: string = '';

    constructor(settings: NeuroVoxSettings) {
        super(settings, AIProvider.OpenRouter);
    }

    getApiKey(): string {
        return this.apiKey;
    }

    protected setApiKeyInternal(key: string): void {
        this.apiKey = key;
    }

    protected getApiBaseUrl(): string {
        return 'https://openrouter.ai/api/v1';
    }

    protected getTextGenerationEndpoint(): string {
        return '/chat/completions';
    }

    protected getTranscriptionEndpoint(): string {
        return '/audio/transcriptions';
    }

    protected getModelListEndpoint(): string | null {
        return '/models';
    }

    protected async probeApiKey(): Promise<void> {
        // /key returns the calling key's metadata: authenticated, free (no token spend),
        // and 401s on a bad key. (/models is public and accepts any key, so it can't
        // tell a valid credential from a revoked one.)
        const response = await this.makeAPIRequest<{ data?: unknown }>(
            `${this.getApiBaseUrl()}/key`,
            'GET',
            {},
            null
        );
        if (!response?.data) {
            throw new Error('Unexpected response from the OpenRouter key endpoint');
        }
    }

    /**
     * OpenRouter reads these for app attribution on its rankings page and, for some routes,
     * to identify the calling app at all. They are cheap to send and removing the guesswork
     * about whether a route needs them is worth more than the two header bytes.
     */
    protected getExtraHeaders(): Record<string, string> {
        return {
            'HTTP-Referer': 'https://github.com/Synaptic-Labs-AI/NeuroVox',
            'X-Title': 'NeuroVox'
        };
    }

    protected parseTextGenerationResponse(response: ChatCompletionResponse): string {
        if (response?.choices?.[0]?.message?.content) {
            return response.choices[0].message.content;
        }
        throw new Error('Invalid response format from OpenRouter');
    }

    protected parseTranscriptionResponse(response: TranscriptionResponse): string {
        if (typeof response?.text === 'string' && response.text.trim()) return response.text;
        throw new Error('OpenRouter returned no transcript');
    }

    private speechModels?: AIModel[];

    public async fetchTranscriptionModels(): Promise<AIModel[]> {
        const fallback = this.getAvailableModels('transcription');
        if (!this.getApiKey()) return fallback;
        if (this.speechModels) return this.speechModels;
        try {
            const response = await this.makeAPIRequest<ModelListResponse>(
                this.getApiBaseUrl() + this.getTranscriptionEndpoint() + '/models', 'GET', {}, null
            );
            const live = response.data
                .filter(m => typeof m?.id === 'string' && m.id && !isRetiredModel(this.provider, m.id))
                .map(m => ({ id: m.id, name: m.name || m.id, category: 'transcription' as const }));
            if (live.length) this.speechModels = mergeModelCatalogs(live, fallback);
        } catch {
            // Do not cache an outage or let it take the chat picker down.
        }
        return this.speechModels ?? fallback;
    }

    /**
     * OpenRouter exposes rich metadata, so keep only text-output models and use the reported
     * display name and context length.
     */
    protected parseModelList(response: ModelListResponse): AIModel[] {
        if (!response?.data) return [];
        return response.data
            .filter(m => {
                if (m.id.endsWith(':batch')) return false;
                const outputs = m.architecture?.output_modalities;
                // If modality info is missing, keep the model (most are text chat models).
                return !outputs || outputs.includes('text');
            })
            .map(m => ({
                id: m.id,
                name: m.name || m.id,
                category: 'language' as const,
                maxTokens: m.context_length
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }
}
