import {
    Plugin,
    Platform,
    Notice,
    TFile,
    MarkdownView,
    TAbstractFile,
    WorkspaceLeaf,
    normalizePath,
    Events
} from 'obsidian';
import { openVoiceCapture, usesIosCapture } from './utils/IosVoiceCapture';
import { selectedTranscript, TranscriptModal } from './modals/TranscriptModal';
import { VideoProcessor } from './utils/VideoProcessor';
import { DEFAULT_SETTINGS, NeuroVoxSettings, migrateRetiredModels } from './settings/Settings';
import { NeuroVoxSettingTab } from './settings/SettingTab';
import { FloatingButton } from './ui/FloatingButton';
import { ToolbarButton } from './ui/ToolbarButton';
import { TimerModal } from './modals/TimerModal';
import { OpenAIAdapter } from './adapters/OpenAIAdapter';
import { GroqAdapter } from './adapters/GroqAdapter';
import { DeepgramAdapter } from './adapters/DeepgramAdapter';
import { MoonshineAdapter } from './adapters/MoonshineAdapter';
import { OpenRouterAdapter } from './adapters/OpenRouterAdapter';
import { AssemblyAIAdapter } from './adapters/AssemblyAIAdapter';
import { AIProvider, AIAdapter } from './adapters/AIAdapter';
import { RecordingProcessor } from './utils/RecordingProcessor';
import { recoverOrphanedRecordings } from './utils/audio/RecordingArchive';
import { AudioFileManager } from './utils/audio/AudioFileManager';
import { ensureReadyToRecord } from './utils/ProviderReadiness';

export default class NeuroVoxPlugin extends Plugin {
    settings: NeuroVoxSettings;
    public aiAdapters: Map<AIProvider, AIAdapter>;
    
    private buttonMap: Map<string, FloatingButton> = new Map();
    toolbarButton: ToolbarButton | null = null;
    public activeLeaf: WorkspaceLeaf | null = null;
    settingTab: NeuroVoxSettingTab | null = null;

    // Custom events emitter
    public events = new Events();

    public recordingProcessor: RecordingProcessor;

    async onload(): Promise<void> {
        try {
            // First load settings
            await this.loadSettings();
            
            // Then initialize everything that depends on settings
            this.initializeAIAdapters();
            await this.validateApiKeys();
            this.registerSettingsTab();
            this.registerCommands();
            this.registerEvents();
            
            this.recordingProcessor = RecordingProcessor.getInstance(this);
            this.initializeUI();
            
            // Register event listener for floating button setting changes and trigger initial state
            this.registerFloatingButtonEvents();
            
            // Trigger initial state
            this.events.trigger('floating-button-setting-changed', this.settings.showFloatingButton);

            // Segment files orphaned by a crash or force-quit mid-recording are the only copy
            // of that audio: join them into the recordings folder instead of discarding them.
            // Deferred until the vault index is ready so the new files register normally.
            this.app.workspace.onLayoutReady(() => { void this.recoverUnsavedRecordings(); });
        } catch {
            new Notice("Failed to initialize NeuroVox plugin");
        }
    }
    
    /**
     * Recovers recordings whose segments survived on disk from an interrupted session and
     * tells the user where they went.
     */
    private async recoverUnsavedRecordings(): Promise<void> {
        try {
            const recovered = await recoverOrphanedRecordings(
                this.app.vault.adapter,
                `${this.manifest.dir}/segments-tmp`,
                new AudioFileManager(this)
            );
            if (recovered.length > 0) {
                const folder = this.settings.recordingFolderPath || 'the vault root';
                new Notice(`NeuroVox recovered ${recovered.length} unsaved recording${recovered.length === 1 ? '' : 's'} to ${folder}. Open one and run "Transcribe audio file" to transcribe it.`, 15000);
            }
        } catch (error) {
            console.error('[NeuroVox] Recording recovery failed:', error);
        }
    }

    /**
     * Register event listeners for floating button setting changes
     */
    private registerFloatingButtonEvents(): void {
        // Listen for floating button setting changes
        this.events.on('floating-button-setting-changed', (isEnabled: boolean) => {
            
            // Always clean up existing buttons first
            this.cleanupUI();
            
            if (isEnabled) {
                // If setting is turned ON, create a button for the active file
                const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
                if (activeView?.file) {
                    this.createButtonForFile(activeView.file);
                }
            }
            // If setting is OFF, we've already cleaned up all buttons
        });
    }

    /**
     * Load plugin settings with proper fallback to defaults and validation
     */
    public async loadSettings(): Promise<void> {
        try {
            const data = await this.loadData() as Partial<NeuroVoxSettings> | null;

            // Merge saved settings with defaults using type-safe spread
            // This ensures all default values are present, with saved values overriding
            this.settings = {
                ...DEFAULT_SETTINGS,
                ...(data && typeof data === 'object' ? data : {})
            };
        } catch {
            this.settings = { ...DEFAULT_SETTINGS };
            new Notice("Failed to load NeuroVox settings. Using defaults.");
            return;
        }

        // A saved model that its provider has shut down would fail on the next recording.
        // Move it to the provider's replacement now and persist that, so it only happens once.
        const migrations = migrateRetiredModels(this.settings);
        if (migrations.length > 0) {
            const summary = migrations.map(m => `${m.from} → ${m.to}`).join(', ');
            new Notice(`NeuroVox switched retired models to their replacements: ${summary}`);
            try {
                await this.saveData(this.settings);
            } catch {
                // The migration is re-applied on the next load if saving fails.
            }
        }
    }

    /**
     * Save settings to plugin data storage
     */
    public async saveSettings(): Promise<void> {
        try {
            await this.saveData(this.settings);
            this.initializeUI();
            
            // Trigger the floating button setting changed event to ensure UI is in sync
            this.events.trigger('floating-button-setting-changed', this.settings.showFloatingButton);
            
        } catch {
            new Notice("Failed to save NeuroVox settings");
        }
    }    private async validateApiKeys(): Promise<void> {
        try {
            // Set API keys from settings
            const openaiAdapter = this.aiAdapters.get(AIProvider.OpenAI);
            const groqAdapter = this.aiAdapters.get(AIProvider.Groq);
            const deepgramAdapter = this.aiAdapters.get(AIProvider.Deepgram);
            const openrouterAdapter = this.aiAdapters.get(AIProvider.OpenRouter);
            const assemblyaiAdapter = this.aiAdapters.get(AIProvider.AssemblyAI);

            if (openaiAdapter) {
                openaiAdapter.setApiKey(this.settings.openaiApiKey);
                await openaiAdapter.validateApiKey();
            }

            if (groqAdapter) {
                groqAdapter.setApiKey(this.settings.groqApiKey);
                await groqAdapter.validateApiKey();
            }

            if (deepgramAdapter) {
                deepgramAdapter.setApiKey(this.settings.deepgramApiKey);
                await deepgramAdapter.validateApiKey();
            }

            if (openrouterAdapter) {
                openrouterAdapter.setApiKey(this.settings.openrouterApiKey);
                await openrouterAdapter.validateApiKey();
            }

            if (assemblyaiAdapter) {
                assemblyaiAdapter.setApiKey(this.settings.assemblyaiApiKey);
                await assemblyaiAdapter.validateApiKey();
            }

            // Only show notice if validation fails
            if (openaiAdapter && !openaiAdapter.isReady() && this.settings.openaiApiKey) {
                new Notice('❌ OpenAI API key validation failed');
            }
            if (groqAdapter && !groqAdapter.isReady() && this.settings.groqApiKey) {
                new Notice('❌ Groq API key validation failed');
            }
            if (deepgramAdapter && !deepgramAdapter.isReady() && this.settings.deepgramApiKey) {
                new Notice('❌ Deepgram API key validation failed');
            }
            if (openrouterAdapter && !openrouterAdapter.isReady('language') && this.settings.openrouterApiKey) {
                new Notice('❌ OpenRouter API key validation failed');
            }
            if (assemblyaiAdapter && !assemblyaiAdapter.isReady() && this.settings.assemblyaiApiKey) {
                new Notice('❌ AssemblyAI API key validation failed');
            }
        } catch {
            // Silent fail for API key validation
        }
    }public initializeAIAdapters(): void {
        try {
            const adapters: Array<[AIProvider, AIAdapter]> = [
                [AIProvider.OpenAI, new OpenAIAdapter(this.settings)],
                [AIProvider.Groq, new GroqAdapter(this.settings)],
                [AIProvider.Deepgram, new DeepgramAdapter(this.settings)],
                [AIProvider.Moonshine, new MoonshineAdapter(this.settings)],
                [AIProvider.OpenRouter, new OpenRouterAdapter(this.settings)],
                [AIProvider.AssemblyAI, new AssemblyAIAdapter(this.settings)]
            ];

            this.aiAdapters = new Map<AIProvider, AIAdapter>(adapters);
        } catch {
            throw new Error("Failed to initialize AI adapters");
        }
    }

    public registerSettingsTab(): void {
        this.addSettingTab(new NeuroVoxSettingTab(this.app, this));
    }

    public registerCommands(): void {
        if (Platform.isIosApp) {
            this.addCommand({
                id: 'ios-voice-capture',
                name: 'Start iOS voice capture',
                callback: openVoiceCapture,
            });
        }

        this.addCommand({
            id: 'process-selected-transcript',
            name: 'Process selected transcript',
            editorCheckCallback: (checking, editor, view) => {
                if (!view.file || !editor.somethingSelected()) return false;
                if (!checking) new TranscriptModal(this, selectedTranscript(editor, view)).open();
                return true;
            }
        });
        this.addCommand({
            id: 'start-recording',
            name: 'Start recording',
            checkCallback: (checking: boolean) => {
                const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
                if (!activeView?.file && !usesIosCapture(this.settings)) return false;
                if (checking) return true;
                void this.handleRecordingStart();
                return true;
            }
        });

        this.addCommand({
            id: 'transcribe-audio',
            name: 'Transcribe audio file',
            callback: async () => {
                const activeFile = this.app.workspace.getActiveFile();
                if (!activeFile || !this.isValidAudioFile(activeFile)) {
                    new Notice('❌ Active file is not a valid audio file');
                    return;
                }
                new Notice(`🎵 Transcribing: ${activeFile.path}`);
                await this.processExistingAudioFile(activeFile);
            }
        });

        this.addCommand({
            id: 'transcribe-video',
            name: 'Transcribe video file',
            checkCallback: (checking: boolean) => {
                const activeFile = this.app.workspace.getActiveFile();
                const isValidVideo = this.isValidVideoFile(activeFile);
                
                if (!activeFile || !isValidVideo) return false;
                if (checking) return true;

                void this.processVideoFile(activeFile);
                return true;
            }
        });
    }

    private isValidAudioFile(file: TFile | null): boolean {
        if (!file) return false;
        const validExtensions = ['mp3', 'wav', 'webm', 'm4a'];
        return validExtensions.includes(file.extension.toLowerCase());
    }

    private isValidVideoFile(file: TFile | null): boolean {
        if (!file) return false;
        const validExtensions = ['mp4', 'webm', 'mov'];
        return validExtensions.includes(file.extension.toLowerCase());
    }

    private getAudioMimeType(extension: string): string {
        const mimeTypes: Record<string, string> = {
            'mp3': 'audio/mpeg',
            'wav': 'audio/wav',
            'webm': 'audio/webm',
            'm4a': 'audio/mp4'
        };
        return mimeTypes[extension.toLowerCase()] || 'audio/wav';
    }

    private getVideoMimeType(extension: string): string {
        const mimeTypes: Record<string, string> = {
            'mp4': 'video/mp4',
            'webm': 'video/webm',
            'mov': 'video/quicktime'
        };
        return mimeTypes[extension.toLowerCase()] || 'video/mp4';
    }

    public async processExistingAudioFile(file: TFile): Promise<void> {
        try {
            // Verify credentials before creating the transcript note and uploading audio:
            // a key that is present but expired would otherwise fail after all that work.
            if (!await ensureReadyToRecord(this)) {
                return;
            }

            const timestamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
            const sanitizedName = file.basename.replace(/[\\/:*?"<>|]/g, '');
            const transcriptsFolder = this.settings.transcriptFolderPath || 'Transcripts';
            const baseFileName = `${transcriptsFolder}/${timestamp}-${sanitizedName}.md`;
            let newFileName = baseFileName;
            let count = 1;

            const normalizedPath = normalizePath(transcriptsFolder);
            if (!await this.app.vault.adapter.exists(normalizedPath)) {
                await this.app.vault.createFolder(normalizedPath);
            }

            while (await this.app.vault.adapter.exists(newFileName)) {
                newFileName = `${transcriptsFolder}/${timestamp}-${sanitizedName}-${count}.md`;
                count++;
            }

            const initialContent = [
                '---',
                `source: ${file.path}`,
                `date: ${new Date().toISOString()}`,
                `type: audio-transcription`,
                `size: ${(file.stat.size / (1024 * 1024)).toFixed(2)}MB`,
                '---',
                '',
                '# 🎵 Audio Transcription',
                '',
                ''
            ].join('\n');

            const newFile = await this.app.vault.create(newFileName, initialContent);
            await this.app.workspace.getLeaf().openFile(newFile);

            const audioBuffer = await this.app.vault.readBinary(file);
            const blob = new Blob([audioBuffer], { 
                type: this.getAudioMimeType(file.extension) 
            });

            new Notice('🎙️ Processing audio file...');

            await this.recordingProcessor.processRecording(
                blob,
                newFile,
                { line: initialContent.split('\n').length, ch: 0 },
                file.path
            );
            new Notice('✨ Transcription completed successfully!');
            
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Unknown error';
            new Notice(`❌ ${errorMessage}`);
            // Don't re-throw the error to avoid uncaught promise rejection
            return;
        }
    }

    public async processVideoFile(file: TFile): Promise<void> {
        try {
            // Ahead of loading FFmpeg, which fetches its WASM core before any work starts.
            if (!await ensureReadyToRecord(this)) {
                return;
            }

            const videoProcessor = await VideoProcessor.getInstance(this);
            await videoProcessor.processVideo(file);
        } catch (error) {
            new Notice('❌ Failed to process video file');
            throw error;
        }
    }

    public registerEvents(): void {
        this.registerEvent(
            this.app.workspace.on('active-leaf-change', this.handleActiveLeafChange.bind(this))
        );

        this.registerEvent(
            this.app.workspace.on('layout-change', this.handleLayoutChange.bind(this))
        );

        this.registerEvent(
            this.app.vault.on('delete', this.handleFileDelete.bind(this))
        );
    }

    public handleActiveLeafChange(leaf: WorkspaceLeaf | null): void {
        this.activeLeaf = leaf;
        
        // Always clean up existing buttons
        this.buttonMap.forEach((button, path) => {
            button.remove();
        });
        this.buttonMap.clear();
        
        // Only create a new button if the setting is enabled
        if (this.settings.showFloatingButton && leaf?.view instanceof MarkdownView && leaf.view.file) {
            this.createButtonForFile(leaf.view.file);
        }
    }

    public handleLayoutChange(): void {
        // Only show buttons if the setting is enabled
        if (this.settings.showFloatingButton) {
            const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
            if (activeView?.file) {
                const button = this.buttonMap.get(activeView.file.path);
                if (button) {
                    button.show();
                } else {
                    // Create a button if it doesn't exist
                    this.createButtonForFile(activeView.file);
                }
            }
        }
    }

    public handleFileDelete(file: TAbstractFile): void {
        if (file instanceof TFile) {
            const button = this.buttonMap.get(file.path);
            if (button) {
                button.remove();
                this.buttonMap.delete(file.path);
            }
        }
    }

    public initializeUI(): void {
        this.cleanupUI();
    
        if (this.settings.showToolbarButton) {
            this.toolbarButton = new ToolbarButton(this, this.settings);
        }
    }
    
    private createButtonForFile(file: TFile): void {
        // The decision to create a button should be made by the caller
        
        const existingButton = this.buttonMap.get(file.path);
        if (existingButton) {
            existingButton.remove();
            this.buttonMap.delete(file.path);
        }
        
        const button = new FloatingButton(
            this,
            this.settings,
            () => { void this.handleRecordingStart(); }
        );
        
        this.buttonMap.set(file.path, button);
    }
    
    public cleanupUI(): void { 
        this.buttonMap.forEach(button => button.remove());
        this.buttonMap.clear();
        
        if (this.toolbarButton) {
            this.toolbarButton.remove();
            this.toolbarButton = null;
        }
    }

    private modalInstance: TimerModal | null = null;

    public async handleRecordingStart(): Promise<void> {
        if (usesIosCapture(this.settings)) {
            openVoiceCapture();
            return;
        }
        const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!activeView) {
            new Notice('❌ No active note found to insert transcription.');
            return;
        }
    
        const activeFile = activeView.file;
        if (!activeFile) {
            new Notice('❌ No active file found.');
            return;
        }

        // Check the transcription credentials BEFORE opening the recorder. Discovering an
        // expired key after the user has spoken means the audio is already gone.
        if (!await ensureReadyToRecord(this)) {
            return;
        }

        if (this.settings.useRecordingModal) {
            if (this.modalInstance) return;
            
            this.modalInstance = new TimerModal(this);
            this.modalInstance.onStop = async (result: string, audioFilePath: string | null) => {
                // Transcription already done by the streaming pipeline; the recording was
                // saved to the vault before it ran, so the note can link to the audio.
                await this.recordingProcessor.processStreamingResult(
                    result,
                    activeFile,
                    activeView.editor.getCursor(),
                    audioFilePath ?? undefined
                );
            };
            this.modalInstance.onTranscriptionFailed = async (audioFilePath: string, error: Error) => {
                await this.recordingProcessor.insertRecordingFallback(
                    audioFilePath,
                    error.message,
                    activeFile,
                    activeView.editor.getCursor()
                );
            };
            
            const originalOnClose = this.modalInstance.onClose?.bind(this.modalInstance);
            this.modalInstance.onClose = () => {
                if (originalOnClose) {
                    originalOnClose();
                }
                this.modalInstance = null;
            };
            
            this.modalInstance.open();
        }
    }

    public updateAllButtonColors(): void {
        this.buttonMap.forEach(button => {
            button.updateButtonColor();
        });
    }
    
    /**
     * Refreshes all floating buttons based on current settings
     * This ensures UI is in sync with settings when they change
     */
    public refreshFloatingButtons(): void {
        // Trigger the floating button setting changed event
        // This will use the same event handler as the toggle button
        this.events.trigger('floating-button-setting-changed', this.settings.showFloatingButton);
    }

    onunload() {
        // Make sure to save settings on plugin unload
        this.saveSettings().catch(() => {
            // Silent fail on unload
        });
        this.cleanupUI();
    }
}
