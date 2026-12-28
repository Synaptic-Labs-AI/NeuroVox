import { requestUrl } from 'obsidian';
import { NeuroVoxSettings } from '../settings/Settings';
import { ApiRequestError, getStatus, isAuthError } from './ApiError';
import {
    ChatCompletionResponse,
    TranscriptionResponse,
    DeepgramTranscriptionResponse,
    MoonshineTranscriptionResponse,
    AssemblyAITranscriptionResponse,
    ModelListResponse
} from '../types';
import { isRetiredModel } from './RetiredModels';

export enum AIProvider {
    OpenAI = 'openai',
    Groq = 'groq',
    Deepgram = 'deepgram',
    Moonshine = 'moonshine',
    OpenRouter = 'openrouter',
    AssemblyAI = 'assemblyai',
}

/**
 * Outcome of checking a provider credential.
 *
 * `rejected` and `unreachable` are deliberately distinct: only the first says anything about
 * the key itself. Collapsing them (as a bare boolean does) means a dropped Wi-Fi connection
 * gets reported as an invalid key and blocks a recording the user could have made.
 */
export type ApiKeyStatus = 'valid' | 'missing' | 'rejected' | 'unreachable';

export interface ApiKeyCheck {
    status: ApiKeyStatus;
    /** Provider's own explanation, when there was one. */
    message?: string;
}

export interface AIModel {
    id: string;
    name: string;
    category: 'transcription' | 'language';
    maxTokens?: number;
}

export const AIModels: Record<AIProvider, AIModel[]> = {
    [AIProvider.OpenAI]: [
        { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', category: 'language', maxTokens: 1050000 },
        { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', category: 'language', maxTokens: 1050000 },
        { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra', category: 'language', maxTokens: 1050000 },
        { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', category: 'language', maxTokens: 1050000 },
        { id: 'gpt-6-luna', name: 'GPT-6 Luna', category: 'language', maxTokens: 1050000 },
        { id: 'gpt-transcribe', name: 'GPT Transcribe (recommended)', category: 'transcription' },
        { id: 'gpt-5.6-sol', name: 'GPT-5.6 Sol', category: 'language', maxTokens: 400000 },
        { id: 'gpt-5.6-terra', name: 'GPT-5.6 Terra', category: 'language', maxTokens: 400000 },
        { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna', category: 'language', maxTokens: 400000 },
    ],
    [AIProvider.Groq]: [
        { id: 'whisper-large-v3-turbo', name: 'Whisper Large v3 Turbo', category: 'transcription' },
        { id: 'whisper-large-v3', name: 'Whisper Large v3', category: 'transcription' },
        { id: 'openai/gpt-oss-20b', name: 'OpenAI GPT-OSS 20B', category: 'language', maxTokens: 32768 },
        { id: 'openai/gpt-oss-120b', name: 'OpenAI GPT-OSS 120B', category: 'language', maxTokens: 32768 },
    ],
    [AIProvider.Deepgram]: [
        { id: 'nova-3', name: 'Nova-3', category: 'transcription' },
        { id: 'nova-3-medical', name: 'Nova-3 Medical', category: 'transcription' },
        { id: 'nova-2', name: 'Nova-2', category: 'transcription' },
    ],
    [AIProvider.Moonshine]: [
        { id: 'moonshine-tiny', name: 'Moonshine Tiny (27M, ~50MB)', category: 'transcription' },
        { id: 'moonshine-base', name: 'Moonshine Base (62M, ~400MB)', category: 'transcription' },
    ],
    [AIProvider.OpenRouter]: [
        // OpenRouter publishes separate chat and file transcription catalogs.
        { id: 'openai/gpt-transcribe', name: 'GPT Transcribe', category: 'transcription' },
        { id: 'elevenlabs/scribe-v3', name: 'ElevenLabs Scribe v3', category: 'transcription' },
        { id: 'mistralai/voxtral-small-transcribe-3-1', name: 'Voxtral Small Transcribe 3.1', category: 'transcription' },
        { id: 'mistralai/voxtral-mini-transcribe-3-1', name: 'Voxtral Mini Transcribe 3.1', category: 'transcription' },
        { id: 'google/gemini-3.5-transcribe', name: 'Gemini 3.5 Transcribe', category: 'transcription' },
        { id: 'assemblyai/universal-3-6-pro', name: 'AssemblyAI Universal 3.6 Pro', category: 'transcription' },
        { id: 'openai/gpt-6.3-astra', name: 'GPT-6.3 Astra', category: 'language', maxTokens: 1050000 },
        { id: 'anthropic/claude-sonnet-5.6', name: 'Claude Sonnet 5.6', category: 'language', maxTokens: 1000000 },
        { id: 'anthropic/claude-opus-5.6', name: 'Claude Opus 5.6', category: 'language', maxTokens: 1000000 },
        { id: 'google/gemini-helium', name: 'Gemini Helium', category: 'language', maxTokens: 1048576 },
        { id: 'deepseek/deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash', category: 'language', maxTokens: 1048576 },
        { id: 'openai/gpt-6.2-sol', name: 'GPT-6.2 Sol', category: 'language', maxTokens: 1050000 },
        { id: 'openai/gpt-6.2-astra', name: 'GPT-6.2 Astra', category: 'language', maxTokens: 1050000 },
        { id: 'google/gemini-4-neon', name: 'Gemini 4 Neon', category: 'language', maxTokens: 1048576 },
        { id: 'google/gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', category: 'language', maxTokens: 1048576 },
        { id: 'openai/gpt-6.1-terra', name: 'GPT-6.1 Terra', category: 'language', maxTokens: 1050000 },
        { id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', category: 'language', maxTokens: 1050000 },
        { id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet 5.5', category: 'language', maxTokens: 1000000 },
        { id: 'google/gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite', category: 'language', maxTokens: 1048576 },
    ],
    [AIProvider.AssemblyAI]: [
        { id: 'assemblyai-stt-3-7', name: 'AssemblyAI STT 3.7 (recommended)', category: 'transcription' },
        { id: 'universal-2', name: 'Universal-2', category: 'transcription' },
    ],
};

/**
 * Runtime cache of models fetched from provider /models endpoints, keyed by provider.
 * Populated by AIAdapter.fetchLanguageModels(); consulted by getModelInfo() so token
 * limits resolve for dynamically-discovered model ids too.
 */
const dynamicModels: Partial<Record<AIProvider, AIModel[]>> = {};

export function getDynamicModels(provider: AIProvider): AIModel[] | undefined {
    return dynamicModels[provider];
}

export function getModelInfo(modelId: string): AIModel | undefined {
    let dynamic: AIModel | undefined;
    for (const models of Object.values(dynamicModels)) {
        const found = models?.find(m => m.id === modelId);
        if (found) { dynamic = found; break; }
    }

    let staticModel: AIModel | undefined;
    for (const models of Object.values(AIModels)) {
        const found = models.find(m => m.id === modelId);
        if (found) { staticModel = found; break; }
    }

    // Prefer the dynamic entry but backfill maxTokens from the static catalog when the
    // /models endpoint didn't report a context length (e.g. OpenAI/Groq).
    if (dynamic) {
        return { ...dynamic, maxTokens: dynamic.maxTokens ?? staticModel?.maxTokens };
    }
    return staticModel;
}

/**
 * Model ids that are neither chat nor speech-to-text. A provider's /models endpoint lists its
 * whole product line — embeddings, image, TTS, moderation — and none of that belongs in a
 * transcription or post-processing picker.
 */
const NON_TEXT_MODEL_PATTERN = /(embedding|moderation|dall-e|sora|tts|image|realtime|gpt-live(?:-|$)|audio-preview|search-preview|computer-use|guard|rerank)/i;

/** Ids that identify a speech-to-text model across OpenAI-compatible providers. */
const TRANSCRIPTION_MODEL_PATTERN = /(whisper|transcribe|speech-to-text)/i;

/**
 * Classifies a model id from a live catalog, or returns null for models this plugin has no
 * use for. Matching on the id rather than on a list of known model families is what keeps the
 * picker working for models released after this code was written.
 *
 * Exclusions are checked FIRST. Some speech models are Realtime-session models whose ids also
 * say "whisper" (gpt-realtime-whisper); they need a WebSocket session, not the multipart POST
 * to /v1/audio/transcriptions this plugin makes, so offering them would just hand the user a
 * model that always fails.
 */
export function classifyModelId(id: string): 'language' | 'transcription' | null {
    if (NON_TEXT_MODEL_PATTERN.test(id)) return null;
    if (TRANSCRIPTION_MODEL_PATTERN.test(id)) return 'transcription';
    return 'language';
}

/**
 * Merges a live catalog over the static one. Live entries win on id (their metadata is
 * current); static entries the endpoint didn't list are kept, so a provider that only
 * publishes part of its line-up never removes a model the user already relies on.
 */
export function mergeModelCatalogs(live: AIModel[], fallback: AIModel[]): AIModel[] {
    const byId = new Map<string, AIModel>();
    for (const model of fallback) byId.set(model.id, model);
    for (const model of live) {
        const existing = byId.get(model.id);
        byId.set(model.id, { ...model, maxTokens: model.maxTokens ?? existing?.maxTokens });
    }
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function audioExtension(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer, 0, Math.min(12, buffer.byteLength));
    const header = String.fromCharCode(...bytes);
    if (header.slice(4, 8) === 'ftyp') return 'm4a';
    if (header.startsWith('ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'mp3';
    if (header.startsWith('\x1a\x45\xdf\xa3')) return 'webm';
    if (header.startsWith('OggS')) return 'ogg';
    if (header.startsWith('fLaC')) return 'flac';
    return 'wav';
}

export abstract class AIAdapter {
    public models: AIModel[];
    private keyValidated: boolean = false;
    private lastValidatedKey: string = '';

    protected constructor(
        protected settings: NeuroVoxSettings,
        protected provider: AIProvider
    ) {
        this.models = AIModels[provider];
    }

    // Abstract methods
    public abstract getApiKey(): string;
    protected abstract setApiKeyInternal(key: string): void;
    protected abstract getApiBaseUrl(): string;
    protected abstract getTextGenerationEndpoint(): string;
    protected abstract getTranscriptionEndpoint(): string;
    /**
     * Performs one cheap authenticated call against the provider. Must THROW on failure
     * rather than return a boolean, so verifyApiKey() can read the HTTP status off the
     * error and tell a refused key apart from an unreachable provider.
     */
    protected abstract probeApiKey(): Promise<void>;
    protected abstract parseTextGenerationResponse(response: ChatCompletionResponse): string;
    protected abstract parseTranscriptionResponse(
        response: TranscriptionResponse | DeepgramTranscriptionResponse | MoonshineTranscriptionResponse | AssemblyAITranscriptionResponse | string
    ): string;

    /**
     * Endpoint (relative to the API base URL) that returns the provider's model catalog in
     * the OpenAI-compatible `{ data: [...] }` shape. Return null for providers without one.
     */
    protected getModelListEndpoint(): string | null {
        return null;
    }

    /**
     * Fetches the provider's live model catalog and caches it for the session.
     *
     * The hardcoded AIModels table goes stale the moment a provider ships something new, so
     * it is only a fallback: whenever the provider exposes a catalog endpoint, that endpoint
     * is the source of truth. Any failure (no endpoint, no key, network, unexpected shape)
     * falls back to the static list rather than leaving the user with an empty picker.
     */
    public async fetchModels(): Promise<AIModel[]> {
        // Serve the session cache once populated to avoid refetching on every settings render.
        const cached = dynamicModels[this.provider];
        if (cached) {
            return cached;
        }

        const endpoint = this.getModelListEndpoint();
        if (!endpoint || (this.requiresApiKey() && !this.getApiKey())) {
            return this.models;
        }

        try {
            const response = await this.makeAPIRequest<ModelListResponse>(
                `${this.getApiBaseUrl()}${endpoint}`,
                'GET',
                {},
                null
            );
            // A provider keeps listing a model until the day it shuts down; hide it before then
            // so nobody picks a model that is about to stop working.
            const parsed = this.parseModelList(response).filter(m => !isRetiredModel(this.provider, m.id));
            if (parsed.length > 0) {
                const merged = mergeModelCatalogs(parsed, this.models);
                dynamicModels[this.provider] = merged;
                return merged;
            }
        } catch {
            // Fall through to static list on network / parse errors.
        }
        return this.models;
    }

    /** Live language/chat models, or the static ones when the catalog is unavailable. */
    public async fetchLanguageModels(): Promise<AIModel[]> {
        return (await this.fetchModels()).filter(m => m.category === 'language');
    }

    /** Live transcription models, or the static ones when the catalog is unavailable. */
    public async fetchTranscriptionModels(): Promise<AIModel[]> {
        return (await this.fetchModels()).filter(m => m.category === 'transcription');
    }

    /**
     * Maps an OpenAI-compatible model list into AIModels, classifying each id by name.
     * Providers with richer metadata (e.g. OpenRouter) override this.
     */
    protected parseModelList(response: ModelListResponse): AIModel[] {
        if (!response?.data) return [];
        const models: AIModel[] = [];
        for (const entry of response.data) {
            const category = classifyModelId(entry.id);
            if (!category) continue;
            models.push({
                id: entry.id,
                name: entry.name || entry.id,
                category,
                maxTokens: entry.context_length
            });
        }
        return models.sort((a, b) => a.name.localeCompare(b.name));
    }

    public setApiKey(key: string): void {
        const currentKey = this.getApiKey();
        if (key !== currentKey) {
            this.keyValidated = false;
            this.lastValidatedKey = '';
        }
        this.setApiKeyInternal(key);
    }

    public async generateResponse(prompt: string, model: string, options?: { maxTokens?: number, temperature?: number }): Promise<string> {
        const endpoint = `${this.getApiBaseUrl()}${this.getTextGenerationEndpoint()}`;
        const maxTokens = options?.maxTokens ?? 1000;
        // ?? not ||: a deliberate temperature of 0 must not be silently rewritten to 0.7.
        const temperature = options?.temperature ?? 0.7;

        let body: Record<string, unknown> = {
            model,
            messages: [{ role: "user", content: prompt }],
            [this.chatMaxTokensParam()]: maxTokens,
            temperature,
        };

        // Some models reject the output-cap parameter under the name we chose, and reasoning
        // models reject any `temperature` other than their default. Which models those are
        // cannot be hardcoded here — the model catalog is fetched live from the provider and
        // new models ship constantly — so send the conventional body and let the provider's
        // own 400 say what to fix, then retry with a corrected one. Each adjustment removes
        // or renames a parameter, so the loop always terminates.
        const maxAttempts = 3;
        for (let attempt = 1; ; attempt++) {
            try {
                const response = await this.makeAPIRequest<ChatCompletionResponse>(
                    endpoint,
                    'POST',
                    { 'Content-Type': 'application/json' },
                    JSON.stringify(body)
                );
                this.assertGeneratedText(response, model, maxTokens);
                return this.parseTextGenerationResponse(response);
            } catch (error) {
                const corrected = attempt < maxAttempts ? adjustChatBodyForParameterError(body, error) : null;
                if (corrected) {
                    body = corrected;
                    continue;
                }
                throw new ApiRequestError(
                    `Failed to generate response: ${this.getErrorMessage(error)}`,
                    { status: getStatus(error) }
                );
            }
        }
    }

    /**
     * Name of the chat request's output-cap parameter. `max_tokens` is the lingua franca of
     * OpenAI-compatible providers, so it is the default; adapters whose provider has moved
     * to a newer name (OpenAI's `max_completion_tokens`) override this. Either way,
     * adjustChatBodyForParameterError converts on a 400, so a wrong choice costs one retry,
     * not a failure.
     */
    protected chatMaxTokensParam(): 'max_tokens' | 'max_completion_tokens' {
        return 'max_tokens';
    }

    /**
     * Catches the reasoning-model failure that otherwise surfaces as an opaque "invalid
     * response format": the model spent the whole token budget thinking and returned an
     * empty message. The fix is a settings change, so the error has to say so.
     */
    private assertGeneratedText(response: ChatCompletionResponse, model: string, maxTokens: number): void {
        const choice = response?.choices?.[0];
        if (choice && !choice.message?.content?.trim() && choice.finish_reason === 'length') {
            throw new ApiRequestError(
                `${model} used its entire ${maxTokens}-token budget before producing any text. ` +
                `Raise "Maximum post-processing length" in settings, or pick a different model.`
            );
        }
    }

    /**
     * Upper bound on how long one transcription call may legitimately take. The streaming
     * drain derives its stall timeout from this, so providers with long-running flows
     * (AssemblyAI's upload+poll) must override it — otherwise their segments get cut off
     * mid-flight and dropped.
     */
    public getTranscriptionTimeoutMs(): number {
        return 120_000;
    }

    public async transcribeAudio(audioArrayBuffer: ArrayBuffer, model: string, signal?: AbortSignal): Promise<string> {
        try {
            this.throwIfAborted(signal);
            const { headers, body } = await this.prepareTranscriptionRequest(audioArrayBuffer, model);
            const endpoint = `${this.getApiBaseUrl()}${this.getTranscriptionEndpoint()}`;

            const response = await this.makeAPIRequest<TranscriptionResponse>(
                endpoint,
                'POST',
                headers,
                body
            );
            return this.parseTranscriptionResponse(response);
        } catch (error) {
            // Rethrow as ApiRequestError so the status survives: it decides whether the
            // caller retries and whether a pre-flight check calls the key rejected.
            throw new ApiRequestError(
                `Failed to transcribe audio: ${this.getErrorMessage(error)}`,
                { status: getStatus(error) }
            );
        }
    }

    public async validateApiKey(): Promise<boolean> {
        return (await this.verifyApiKey()).status === 'valid';
    }

    /**
     * Checks the configured credential against the provider, distinguishing "refused" from
     * "couldn't ask". A successful check is cached for the session; a failed one is not, so
     * fixing a key in settings takes effect without reloading the plugin.
     */
    public async verifyApiKey(): Promise<ApiKeyCheck> {
        const currentKey = this.getApiKey();

        if (!currentKey && this.requiresApiKey()) {
            this.keyValidated = false;
            this.lastValidatedKey = '';
            return { status: 'missing' };
        }

        if (this.keyValidated && this.lastValidatedKey === currentKey) {
            return { status: 'valid' };
        }

        try {
            await this.probeApiKey();
            this.keyValidated = true;
            this.lastValidatedKey = currentKey;
            return { status: 'valid' };
        } catch (error) {
            this.keyValidated = false;
            this.lastValidatedKey = '';
            const message = this.getErrorMessage(error);
            // Only 401/403 condemns the key. Everything else — offline, provider outage, a
            // retired model behind the probe endpoint — says nothing about the credential,
            // and must not be reported to the user as an invalid key.
            return { status: isAuthError(error) ? 'rejected' : 'unreachable', message };
        }
    }

    /** False for local providers (Moonshine), which have nothing to authenticate. */
    public requiresApiKey(): boolean {
        return true;
    }

    public getAvailableModels(category: 'transcription' | 'language'): AIModel[] {
        return this.models.filter(model => model.category === category);
    }

    public isReady(category: 'transcription' | 'language' = 'transcription'): boolean {
        const currentKey = this.getApiKey();
        if (!currentKey) return false;
        return this.keyValidated && this.lastValidatedKey === currentKey;
    }

    /**
     * Auth headers for this provider. Most APIs take `Bearer <key>`; providers with a
     * different scheme (Deepgram's `Token <key>`, AssemblyAI's bare key) override this
     * instead of duplicating makeAPIRequest.
     */
    protected getAuthHeaders(): Record<string, string> {
        return { 'Authorization': `Bearer ${this.getApiKey()}` };
    }

    /**
     * Non-auth headers this provider expects on every request (e.g. OpenRouter's
     * app-attribution pair). Merged under the per-call headers, which win.
     */
    protected getExtraHeaders(): Record<string, string> {
        return {};
    }

    /** Throws an AbortError-shaped error if the signal has been aborted. */
    protected throwIfAborted(signal?: AbortSignal): void {
        if (signal?.aborted) {
            throw new Error('Transcription aborted');
        }
    }

    protected async makeAPIRequest<T = unknown>(
        endpoint: string,
        method: string,
        headers: Record<string, string>,
        body: string | ArrayBuffer | null
    ): Promise<T> {
        const requestHeaders: Record<string, string> = {
            ...this.getAuthHeaders(),
            ...this.getExtraHeaders(),
            ...headers
        };

        // throw:false so error responses can be read: with throw:true, requestUrl throws a
        // bare "status 4xx" error and the provider's body — which says exactly what was
        // wrong with the request — is discarded.
        const response = await requestUrl({
            url: endpoint,
            method,
            headers: requestHeaders,
            body: body || undefined,
            throw: false
        });

        if (response.status >= 400) {
            const detail = this.extractErrorDetail(response);
            throw new ApiRequestError(
                `HTTP ${response.status}: ${detail || 'no error detail in response'}`,
                { status: response.status, detail }
            );
        }

        if (!response.json) {
            throw new Error('Invalid response format');
        }

        return response.json as T;
    }

    /** Pulls a human-readable error message out of a provider error response body. */
    private extractErrorDetail(response: { json: unknown; text: string }): string {
        try {
            const json = response.json as { error?: { message?: string } | string; message?: string } | null;
            const detail =
                (typeof json?.error === 'object' ? json.error?.message : json?.error) ||
                json?.message ||
                response.text ||
                '';
            return String(detail).slice(0, 300);
        } catch {
            // response.json is a parsing getter and throws on non-JSON bodies.
            try {
                return (response.text || '').slice(0, 300);
            } catch {
                return '';
            }
        }
    }

    protected async prepareTranscriptionRequest(audioArrayBuffer: ArrayBuffer, model: string): Promise<{
        headers: Record<string, string>;
        body: ArrayBuffer;
    }> {
        // Simple boundary without special characters
        const boundary = 'boundary';
        const encoder = new TextEncoder();
        
        const parts: Uint8Array[] = [];
        
        // File imports keep their original container. Multipart providers use the
        // filename to infer its decoder, including for M4A recordings from iOS.
        const extension = audioExtension(audioArrayBuffer);
        parts.push(encoder.encode(`--${boundary}\r\n`));
        parts.push(encoder.encode(`Content-Disposition: form-data; name="file"; filename="audio.${extension}"\r\n\r\n`));
        parts.push(new Uint8Array(audioArrayBuffer));
        parts.push(encoder.encode('\r\n'));
        
        // Model part (just the model name)
        parts.push(encoder.encode(`--${boundary}\r\n`));
        parts.push(encoder.encode('Content-Disposition: form-data; name="model"\r\n\r\n'));
        parts.push(encoder.encode(model));
        parts.push(encoder.encode('\r\n'));
        
        // Final boundary
        parts.push(encoder.encode(`--${boundary}--\r\n`));
        
        // Combine all parts
        const totalLength = parts.reduce((acc, part) => acc + part.length, 0);
        const finalBuffer = new Uint8Array(totalLength);
        let offset = 0;
        
        for (const part of parts) {
            finalBuffer.set(part, offset);
            offset += part.length;
        }

        return {
            headers: {
                'Content-Type': `multipart/form-data; boundary=${boundary}`
            },
            body: finalBuffer.buffer
        };
    }

    protected getErrorMessage(error: unknown): string {
        if (error instanceof Error) return error.message;
        if (typeof error === 'string') return error;
        return 'Unknown error occurred';
    }
}

/**
 * Given a provider's rejection of a chat request, returns a corrected body when the
 * complaint was about a parameter we can adapt, or null when it was about anything else.
 *
 * Only 400/422 responses are considered: those are the provider saying the request itself
 * was malformed. The parameter names are matched against the provider's message rather than
 * against a list of model families, so models released after this code still work.
 */
export function adjustChatBodyForParameterError(
    body: Record<string, unknown>,
    error: unknown
): Record<string, unknown> | null {
    const status = getStatus(error);
    if (status !== 400 && status !== 422) return null;

    const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
    const next = { ...body };
    let changed = false;

    // The mirror case first: a provider that only knows `max_tokens` rejecting the newer
    // name. Checked before the forward case because its message can never contain the
    // literal substring "max_tokens" ("max_completion_tokens" interposes "completion_"),
    // while a body holds only one of the two names — so exactly one branch can fire.
    if ('max_completion_tokens' in next && message.includes('max_completion_tokens')) {
        next.max_tokens = next.max_completion_tokens;
        delete next.max_completion_tokens;
        changed = true;
    }

    // "Unsupported parameter: 'max_tokens' is not supported with this model.
    //  Use 'max_completion_tokens' instead."
    if ('max_tokens' in next && message.includes('max_tokens')) {
        next.max_completion_tokens = next.max_tokens;
        delete next.max_tokens;
        changed = true;
    }

    // "Unsupported value: 'temperature' does not support 0.7 with this model.
    //  Only the default (1) value is supported."
    if ('temperature' in next && message.includes('temperature')) {
        delete next.temperature;
        changed = true;
    }

    return changed ? next : null;
}
