// src/settings/sections/RecordingSection.ts

import { Platform } from 'obsidian';
import type { DropdownComponent, Setting, SettingDefinition } from 'obsidian';
import { AudioQuality, NeuroVoxSettings } from '../Settings';
import type { SettingsSection } from '../SettingsSection';
import { AIAdapter, AIProvider } from '../../adapters/AIAdapter';
// TEMPORARILY HIDDEN: local model feature is still in development. Re-enable
// together with the Moonshine optgroup block in setupModelDropdown() below.
// import { MoonshineAdapter, MoonshineModelStatus } from "../../adapters/MoonshineAdapter";
import NeuroVoxPlugin from '../../main';

/** Cloud providers offering transcription, in dropdown order. */
const TRANSCRIPTION_PROVIDERS = [
    AIProvider.OpenAI,
    AIProvider.Groq,
    AIProvider.Deepgram,
    AIProvider.AssemblyAI,
    AIProvider.OpenRouter,
];

/**
 * Recording preferences and transcription model selection.
 *
 * Everything but the model dropdown is a plain `control` definition bound
 * straight to a settings key. The dropdown is built imperatively because its
 * options are per-provider optgroups fetched from live model catalogs.
 */
export class RecordingSection implements SettingsSection {
    public readonly title = '🎙 Recording';
    public readonly description =
        'Configure recording preferences and select a transcription model.';

    private readonly modelProviders = new Map<string, AIProvider>();
    private modelDropdown: DropdownComponent | null = null;

    constructor(
        public plugin: NeuroVoxPlugin,
        public getAdapter: (provider: AIProvider) => AIAdapter | undefined
    ) {}

    private get settings(): NeuroVoxSettings {
        return this.plugin.settings;
    }

    getDefinitions(): SettingDefinition[] {
        const native: SettingDefinition[] = Platform.isIosApp ? [{
            name: 'Use iOS voice capture',
            desc: 'Experimental. Start recording opens Quick Capture on iOS 26 or later. It uses your capture location and skips cloud processing. Select saved text and run “Process selected transcript” to use Writing Tools. File imports still use the model below.',
            aliases: ['apple', 'iphone', 'dictation'],
            control: { type: 'toggle', key: 'useIosVoiceCapture' },
        }] : [];
        return [
            ...native,
            {
                name: 'Recording path',
                desc: 'Specify the folder path to save recordings relative to the vault root',
                aliases: ['folder', 'location', 'audio'],
                control: {
                    type: 'text',
                    key: 'recordingFolderPath',
                    placeholder: 'Recordings',
                },
            },
            {
                name: 'Transcript path',
                desc: 'Specify the folder path to save transcripts relative to the vault root',
                aliases: ['folder', 'location', 'notes'],
                control: {
                    type: 'text',
                    key: 'transcriptFolderPath',
                    placeholder: 'Transcripts',
                },
            },
            {
                name: 'Audio quality',
                desc: 'Set the recording quality (affects file size and clarity)',
                aliases: ['bitrate', 'sample rate', 'file size'],
                control: {
                    type: 'dropdown',
                    key: 'audioQuality',
                    options: {
                        [AudioQuality.Low]: 'Voice optimized (smaller files)',
                        [AudioQuality.Medium]: 'CD quality (balanced)',
                        [AudioQuality.High]: 'Enhanced quality (larger files)',
                    },
                },
            },
            {
                name: 'Show floating button',
                desc: 'Show a floating microphone button for quick recording',
                aliases: ['microphone', 'mic', 'overlay'],
                control: { type: 'toggle', key: 'showFloatingButton' },
            },
            {
                name: 'Show toolbar button',
                desc: 'Show a microphone button in the toolbar',
                aliases: ['microphone', 'mic', 'ribbon'],
                control: { type: 'toggle', key: 'showToolbarButton' },
            },
            {
                name: 'Mic button color',
                desc: 'Choose the color for the microphone buttons',
                aliases: ['colour', 'microphone', 'theme'],
                control: { type: 'color', key: 'micButtonColor' },
            },
            {
                name: 'Transcription format',
                desc: 'Customize the transcription callout format. Use {audioPath} for audio file path and {transcription} for the transcribed text',
                aliases: ['callout', 'template', 'output'],
                control: {
                    type: 'textarea',
                    key: 'transcriptionCalloutFormat',
                    placeholder: '>[!info]- Transcription\n>![[{audioPath}]]\n>{transcription}',
                    rows: 4,
                },
            },
            {
                name: 'Transcription model',
                desc: 'Used for file imports and recordings made with the NeuroVox recorder.',
                aliases: ['whisper', 'speech to text', 'provider'],
                render: (setting: Setting) => this.renderModelDropdown(setting),
            },
        ];
    }

    async refresh(): Promise<void> {
        if (!this.modelDropdown) {
            return;
        }

        await this.setupModelDropdown(this.modelDropdown);
    }

    private renderModelDropdown(setting: Setting): void {
        setting.addDropdown(dropdown => {
            this.modelDropdown = dropdown;
            void this.setupModelDropdown(dropdown);

            dropdown.onChange(async (value: string) => {
                const provider = this.modelProviders.get(value);
                if (provider) {
                    this.settings.transcriptionModel = value;
                    this.settings.transcriptionProvider = provider;
                    await this.plugin.saveSettings();
                }
            });
        });
    }

    private async setupModelDropdown(dropdown: DropdownComponent): Promise<void> {
        dropdown.selectEl.empty();
        this.modelProviders.clear();
        let hasValidProvider = false;

        // Cloud providers (require API keys)
        for (const provider of TRANSCRIPTION_PROVIDERS) {
            const apiKey = this.settings[`${provider}ApiKey` as keyof NeuroVoxSettings];
            if (!apiKey) {
                continue;
            }
            const adapter = this.getAdapter(provider);
            if (!adapter) {
                continue;
            }

            // Live catalog where the provider publishes one, static list otherwise.
            const models = await adapter.fetchTranscriptionModels();
            if (models.length === 0) {
                continue;
            }

            hasValidProvider = true;
            const group = createEl('optgroup');
            group.label = `${provider.toUpperCase()} Models`;

            for (const model of models) {
                this.modelProviders.set(model.id, provider);
                const option = createEl('option');
                option.value = model.id;
                option.text = model.name;
                group.appendChild(option);
            }

            dropdown.selectEl.appendChild(group);
        }

        // Moonshine local models (require download, not API key)
        // TEMPORARILY HIDDEN: local model feature is still in development and
        // hidden from the transcription-model dropdown for release. Re-enable by
        // uncommenting the block below.
        // const moonshineAdapter = this.getAdapter(AIProvider.Moonshine) as MoonshineAdapter | undefined;
        // if (moonshineAdapter) {
        //     const downloadedModels = AIModels[AIProvider.Moonshine].filter(model => {
        //         const status = moonshineAdapter.getModelStatus(model.id);
        //         return status === MoonshineModelStatus.Ready;
        //     });
        //
        //     if (downloadedModels.length > 0) {
        //         hasValidProvider = true;
        //         const group = createEl("optgroup");
        //         group.label = "LOCAL Models (No API)";
        //
        //         downloadedModels.forEach(model => {
        //             const option = createEl("option");
        //             option.value = model.id;
        //             option.text = `${model.name}`;
        //             group.appendChild(option);
        //         });
        //
        //         dropdown.selectEl.appendChild(group);
        //     }
        // }

        if (!hasValidProvider) {
            dropdown.addOption('none', 'No models available - add an API key');
            dropdown.setDisabled(true);
            // Keep saved choices when this device has no API keys.
        } else {
            dropdown.setDisabled(false);

            if (
                !this.settings.transcriptionModel ||
                !this.modelProviders.has(this.settings.transcriptionModel)
            ) {
                // A temporary catalog outage must not silently route the next recording
                // to a different model or provider. Keep a configured live-only choice.
                const saved = this.settings.transcriptionModel;
                const selected = this.settings.transcriptionProvider;
                if (saved && TRANSCRIPTION_PROVIDERS.includes(selected) && this.getAdapter(selected)?.getApiKey()) {
                    this.modelProviders.set(saved, selected);
                    dropdown.addOption(saved, saved + ' (saved)');
                    dropdown.setValue(saved);
                    return;
                }
                const firstOption = dropdown.selectEl.querySelector<HTMLOptionElement>(
                    'option:not([value="none"])'
                );
                if (firstOption) {
                    const modelId = firstOption.value;
                    const provider = this.modelProviders.get(modelId);
                    if (provider) {
                        this.settings.transcriptionProvider = provider;
                        this.settings.transcriptionModel = modelId;
                        dropdown.setValue(modelId);
                    }
                }
            } else {
                dropdown.setValue(this.settings.transcriptionModel);
            }
        }

        await this.plugin.saveSettings();
    }
}
