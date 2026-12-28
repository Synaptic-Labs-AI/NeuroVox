import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_SETTINGS } from '../settings/Settings';
import { OpenRouterAdapter } from './OpenRouterAdapter';

class Router extends OpenRouterAdapter {
    requests: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
    response: unknown = null;
    protected async makeAPIRequest<T>(url: string, method: string, headers: Record<string, string>, body: unknown): Promise<T> {
        this.requests.push({ url, method, headers, body });
        if (!this.response) throw new Error('offline');
        return this.response as T;
    }
}

describe('OpenRouter file transcription', () => {
    it('keeps the chat and speech catalogs independent and filters retired speech routes', async () => {
        const router = new Router(DEFAULT_SETTINGS);
        router.setApiKey('test');
        router.response = { data: [{ id: 'test/chat' }, { id: 'test/chat:batch' }] };
        const chat = await router.fetchLanguageModels();
        assert.ok(chat.some(m => m.id === 'test/chat'));
        assert.ok(!chat.some(m => m.id.endsWith(':batch') || m.id.includes('scribe-v3')));
        router.response = { data: [
            { id: 'test/asr' }, { id: 'openai/whisper-1' }, { id: 'openai/gpt-4o-transcribe' },
            { id: 'assemblyai/universal-3-5-pro' }, { id: 'elevenlabs/scribe-v3', name: 'Live Scribe' },
        ] };
        const speech = await router.fetchTranscriptionModels();
        assert.ok(speech.every(m => m.category === 'transcription'));
        assert.ok(speech.some(m => m.id === 'test/asr'));
        assert.equal(speech.filter(m => m.id === 'elevenlabs/scribe-v3').length, 1);
        assert.ok(speech.some(m => m.name === 'Live Scribe'));
        assert.ok(!speech.some(m => /whisper-1|gpt-4o|universal-3-5|test\/chat/.test(m.id)));
        await router.fetchTranscriptionModels();
        assert.deepEqual(router.requests.map(r => r.url), [
            'https://openrouter.ai/api/v1/models', 'https://openrouter.ai/api/v1/audio/transcriptions/models',
        ]);
    });

    it('retries discovery after an outage and offers speech fallbacks without a key', async () => {
        const router = new Router(DEFAULT_SETTINGS);
        const fallback = await router.fetchTranscriptionModels();
        assert.ok(fallback.some(m => m.id === 'google/gemini-3.5-transcribe'));
        assert.equal(router.requests.length, 0);
        router.setApiKey('test');
        assert.deepEqual(await router.fetchTranscriptionModels(), fallback);
        router.response = { data: [{ id: 'new/asr' }] };
        assert.ok((await router.fetchTranscriptionModels()).some(m => m.id === 'new/asr'));
    });

    for (const [format, header] of [['wav', 'RIFF0000WAVE'], ['m4a', '0000ftypM4A '], ['mp3', 'ID3'], ['webm', '\x1a\x45\xdf\xa3']]) {
        it('uploads ' + format + ' bytes using the exact route and model', async () => {
            const router = new Router(DEFAULT_SETTINGS);
            router.response = { text: 'Transcribed.' };
            const audio = Uint8Array.from(header, c => c.charCodeAt(0)).buffer;
            assert.equal(await router.transcribeAudio(audio, 'elevenlabs/scribe-v3'), 'Transcribed.');
            const [request] = router.requests;
            assert.equal(request.method, 'POST');
            assert.equal(request.url, 'https://openrouter.ai/api/v1/audio/transcriptions');
            assert.match(request.headers['Content-Type'], /^multipart\/form-data; boundary=/);
            const body = new TextDecoder().decode(request.body as ArrayBuffer);
            assert.ok(body.includes('filename="audio.' + format + '"'));
            assert.ok(body.includes('name="model"\r\n\r\nelevenlabs/scribe-v3\r\n'));
        });
    }

    it('rejects an empty response instead of saving a blank transcript', async () => {
        const router = new Router(DEFAULT_SETTINGS);
        router.response = { text: '  ' };
        await assert.rejects(router.transcribeAudio(new ArrayBuffer(16), 'openai/gpt-transcribe'), /no transcript/);
    });
});
