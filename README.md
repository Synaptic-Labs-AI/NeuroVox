# NeuroVox

NeuroVox is an Obsidian plugin that enhances your note-taking with voice transcription and AI capabilities. Record your voice, transcribe it, and apply custom AI prompts to the transcription.

## Features

- **Voice Recording**: A mic icon will appear in your note, which you can press to record.
- **Transcription** supports OpenAI, Groq, Deepgram, AssemblyAI and OpenRouter. On iPhone and iPad, you can also use native voice capture without a provider key.
- **Custom Prompts**: Apply custom prompts to the transcription to summarize, extract to-dos, or other actions.
- **Audio Playback**: Embeds the audio file in your note for easy access.
- **Recording recovery**: The NeuroVox recorder saves audio to your Recordings folder before transcription starts. If transcription fails, open the audio file and run the "Transcribe audio file" command to try again.
- **Embedded Output**: Transcriptions and AI-generated outputs are embedded in your notes as callouts wherever your cursor is.

## Installation

1. Download the NeuroVox plugin from Community Plugins.
2. Enable the plugin from the Obsidian settings by toggling it on.
3. Choose native iOS voice capture or enter a key for your transcription provider.
4. Choose a folder to save the Recordings.
5. Turn on the Floating Button Mic (optional), or otherwise use the toolbar icon or command pallette to start a recording.

## Voice capture on iPhone and iPad (experimental)

This option is off by default and has only been tested in simulation. On iOS or iPadOS 26 or later, use the current Obsidian mobile app. Run **NeuroVox → Start iOS voice capture** once, or turn on **Settings → NeuroVox → Recording → Use iOS voice capture** to route the mic buttons and **Start recording** there by default. No Shortcut or provider key is required.

[Obsidian Voice Capture](https://obsidian.md/help/quick-capture) opens with your last capture location. Check the destination, language and **Save Audio File** setting there. Choose a supported language for transcription. Obsidian saves the result at the capture location, which can differ from the open note. NeuroVox receives no transcript callback and never uploads this capture automatically. Audio and video import commands still send files to your selected transcription provider.

## Process an existing transcript

Select text in an editable note and run **NeuroVox → Process selected transcript**. The command opens a copy. On supported Apple Intelligence devices, select text in the copy, choose [Writing Tools](https://support.apple.com/guide/iphone/iph6f08da1d2/ios) in the system edit menu and apply or paste the result. Availability and processing depend on Apple settings, device and language.

With post-processing enabled and a provider configured, **Send to** sends the copy and your prompt to the named provider. Review the result and choose **Insert below** to keep the original, or close to discard the copy.

## Cloud model changes

Saved OpenAI Whisper and GPT-4o transcription choices move to GPT Transcribe. AssemblyAI Universal-3 Pro and 3.5 Pro move to STT 3.7. OpenRouter loads [transcription models](https://openrouter.ai/docs/guides/overview/multimodal/stt) separately from chat models. When you choose OpenRouter, it routes your audio or prompt to the selected model provider. Provider pricing and data policies apply.

## API Key Setup

If you need to obtain an OpenAI API key, follow the steps below:

### Steps to Get an API Key

1. **Create an Account**:
    - Visit the [OpenAI website](https://platform.openai.com) and sign up for an account.
    - Visit the [Groq website](https://console.groq.com/) to get an account there.
    - Visit the [Deepgram website](https://console.deepgram.com/signup) to create an account.

2. **Access API Keys**:
    - Log in to your account.
    - **OpenAI**: Click on the ⚙️ in the top right corner and select "API Keys" from the dropdown menu.
    - **Groq**: Click "API Keys" on the left sidebar.
    - **Deepgram**: Click the "Free API key button in the top right.

3. **Create a New Key**:
    - On the API Keys page, click "Create new secret key."

4. **Secure Your API Key**:
    - Copy the newly generated API key into the `🔑 Api Keys` accordion in the Neurovox Settings. Treat this key like a password and do not share it with anyone.

5. **Billing Information**:
    - You need to add billing information to your account to make API calls.

## Contribution

Contributions are welcome! Please fork the repository, make your changes, and open a pull request.

## Support

For support or to report issues, use the GitHub Issues page for this repository.
