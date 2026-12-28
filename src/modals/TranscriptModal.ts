import { Editor, MarkdownFileInfo, Modal, Notice, Platform, Setting } from 'obsidian';
import type NeuroVoxPlugin from '../main';
import { providerLabel } from '../utils/ProviderReadiness';
import { TranscriptionService } from '../utils/transcription/TranscriptionService';
import { DocumentInserter } from '../utils/document/DocumentInserter';

/** Work on a copy. Never replace a transcript or write into a different note after a wait. */
export function selectedTranscript(editor: Editor, view: MarkdownFileInfo) {
    const file = view.file;
    const from = editor.getCursor('from');
    const to = editor.getCursor('to');
    const text = editor.getRange(from, to);
    return {
        text,
        append(result: string): boolean {
            if (!file || view.file !== file || view.editor !== editor ||
                editor.getRange(from, to) !== text || !result.trim()) return false;
            const line = to.ch === 0 && to.line > from.line ? to.line - 1 : to.line;
            editor.replaceRange('\n\n' + result, { line, ch: editor.getLine(line).length });
            return true;
        }
    };
}

export class TranscriptModal extends Modal {
    private closed = false;

    constructor(
        private plugin: NeuroVoxPlugin,
        private source: ReturnType<typeof selectedTranscript>
    ) {
        super(plugin.app);
    }

    onOpen(): void {
        this.setTitle('Process selected transcript');
        this.contentEl.createEl('p', {
            text: Platform.isIosApp
                ? 'Select text in this copy and choose Writing Tools from the iOS edit menu, if available. Apply or paste the result here.'
                : 'Edit this copy before adding the result below the original transcript.'
        });
        const copy = this.contentEl.createEl('textarea', { cls: 'neurovox-transcript-copy' });
        copy.setAttribute('aria-label', 'Transcript copy');
        copy.value = this.source.text;
        const actions = new Setting(this.contentEl);
        const { postProcessingProvider, postProcessingModel, generatePostProcessing } = this.plugin.settings;
        const adapter = this.plugin.aiAdapters.get(postProcessingProvider);
        if (generatePostProcessing && postProcessingModel && adapter?.getApiKey()) {
            const provider = providerLabel(postProcessingProvider);
            actions.setDesc('Only the send button shares this copy with ' + provider + ' (' + postProcessingModel + ').');
            actions.addButton(button => button.setButtonText('Send to ' + provider).onClick(async () => {
                if (!copy.value.trim() || copy.readOnly) return;
                if (this.plugin.settings.postProcessingProvider !== postProcessingProvider ||
                    this.plugin.settings.postProcessingModel !== postProcessingModel) {
                    new Notice('Processing settings changed. Reopen the transcript to confirm the destination.');
                    return;
                }
                button.setDisabled(true);
                copy.readOnly = true;
                try {
                    const result = await new TranscriptionService(this.plugin).generatePostProcessing(copy.value);
                    if (!this.closed) copy.value = result;
                } catch (error) {
                    if (!this.closed) new Notice(error instanceof Error ? error.message : 'Processing failed.');
                } finally {
                    copy.readOnly = false;
                    button.setDisabled(false);
                }
            }));
        }
        actions.addButton(button => button.setButtonText('Insert below').setCta().onClick(() => {
            if (copy.readOnly || !copy.value.trim()) return;
            if (copy.value === this.source.text) {
                new Notice('Edit or process the copy before inserting it.');
                return;
            }
            const formatted = new DocumentInserter(this.plugin).formatPostProcessing(copy.value);
            if (!this.source.append(formatted)) {
                new Notice('The original selection changed. Copy your result before closing.');
                return;
            }
            this.close();
        }));
        copy.focus();
        copy.select();
    }

    onClose(): void {
        this.closed = true;
        this.contentEl.empty();
    }
}
