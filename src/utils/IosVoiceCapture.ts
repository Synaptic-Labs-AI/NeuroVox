import { Notice, Platform, requireApiVersion } from 'obsidian';
import type { NeuroVoxSettings } from '../settings/Settings';

export function usesIosCapture(settings: Pick<NeuroVoxSettings, 'useIosVoiceCapture'>): boolean {
    // The same plugin data can be synced to desktop or Android.
    return Platform.isIosApp && settings.useIosVoiceCapture;
}

/** Hand off only a start request. Quick Capture owns permissions, destination and audio. */
export function openVoiceCapture(): void {
    if (!Platform.isIosApp || !requireApiVersion('1.15.0')) {
        new Notice('Voice Capture requires Obsidian 1.15 or later and iOS 26 or later.');
        return;
    }
    try {
        // https://obsidian.md/help/uri — omit location to use the user's capture destination.
        window.open('obsidian://capture?type=voice');
    } catch {
        // Never fall through to a cloud recorder when native capture was requested.
        new Notice('Could not open voice capture. Open quick capture on iOS 26 or later and tap the microphone.');
    }
}
