import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Editor, MarkdownFileInfo, Platform, TFile } from 'obsidian';
import type NeuroVoxPlugin from '../main';
import { selectedTranscript } from './TranscriptModal';
import { AIProvider } from '../adapters/AIAdapter';
import { DEFAULT_SETTINGS } from '../settings/Settings';
import { DocumentInserter } from '../utils/document/DocumentInserter';
import { openVoiceCapture, usesIosCapture } from '../utils/IosVoiceCapture';
import { TranscriptionService } from '../utils/transcription/TranscriptionService';
import { RecordingSection } from '../settings/sections/RecordingSection';

describe('iOS voice capture', () => {
    it('is opt-in, ignores synced preferences elsewhere and opens only the built-in voice URI', () => {
        const opened: string[] = [];
        const original = globalThis.window;
        const originalIos = Platform.isIosApp;
        try {
            const settings = { ...DEFAULT_SETTINGS, useIosVoiceCapture: true };
            const section = new RecordingSection({ settings } as NeuroVoxPlugin, () => undefined);
            const offered = () => section.getDefinitions().some(d => d.name === 'Use iOS voice capture');
            globalThis.window = { open: (url: string) => opened.push(url) } as unknown as Window & typeof globalThis;
            Platform.isIosApp = false;
            assert.equal(usesIosCapture(settings), false);
            assert.equal(offered(), false);
            openVoiceCapture();
            assert.deepEqual(opened, []);
            Platform.isIosApp = true;
            assert.equal(usesIosCapture(DEFAULT_SETTINGS), false);
            assert.equal(usesIosCapture(settings), true);
            assert.equal(offered(), true);
            openVoiceCapture();
            assert.deepEqual(opened, ['obsidian://capture?type=voice']);
        } finally {
            Platform.isIosApp = originalIos;
            globalThis.window = original;
        }
    });
});

function selection() {
    let text = 'the transcript';
    const writes: unknown[] = [];
    const editor = {
        getCursor: (end: string) => end === 'from' ? { line: 0, ch: 0 } : { line: 0, ch: 14 },
        getRange: () => text,
        getLine: () => text + '.',
        replaceRange: (...args: unknown[]) => writes.push(args),
    } as unknown as Editor;
    const view = { file: new TFile(), editor };
    return { source: selectedTranscript(editor, view as MarkdownFileInfo), writes, view, change: () => { text = 'edited'; } };
}

describe('processing a selection without audio', () => {
    it('inserts after the original line without replacing selected text', () => {
        const { source, writes } = selection();
        assert.equal(source.text, 'the transcript');
        assert.equal(source.append('Summary'), true);
        assert.deepEqual(writes, [['\n\nSummary', { line: 0, ch: 15 }]]);
    });

    it('refuses to write into a different note or after a concurrent edit', () => {
        const changed = selection();
        changed.change();
        assert.equal(changed.source.append('Summary'), false);
        const switched = selection();
        switched.view.file = new TFile();
        assert.equal(switched.source.append('Summary'), false);
        assert.deepEqual([...changed.writes, ...switched.writes], []);
    });

    it('sends only the requested text to the chosen processor and preserves literal replacement tokens', async () => {
        const prompts: string[] = [];
        const processor = {
            requiresApiKey: () => true, getApiKey: () => 'test',
            generateResponse: (prompt: string) => { prompts.push(prompt); return Promise.resolve('A $&\nB'); },
        };
        const plugin = {
            settings: { ...DEFAULT_SETTINGS, postProcessingProvider: AIProvider.OpenRouter, postProcessingPrompt: 'Summarize {transcript}.' },
            aiAdapters: new Map([[AIProvider.OpenRouter, processor]]),
        } as unknown as NeuroVoxPlugin;
        const result = await new TranscriptionService(plugin).generatePostProcessing('Only this $&');
        assert.deepEqual(prompts, ['Summarize Only this $&.']);
        assert.equal(new DocumentInserter(plugin).formatPostProcessing(result), '>[!note]- Post-Processing\n>A $&\n>B');
    });
});
