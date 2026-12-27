# ReplySuggestion

**AI reply suggestions for Discord. Nothing is sent until you approve it.**

ReplySuggestion is a [Vencord](https://vencord.dev) plugin. When someone messages you, it writes a reply you can edit, regenerate, discard or send. It works in DMs and in the server channels you choose, with OpenAI-compatible services, Claude, Gemini, or a model running on your own PC.

![A reply suggestion above the message box](images/popup.png)

## ⚠️ Read this first

- **Client mods are against Discord's rules.** Vencord and its plugins, including this one, could get your account limited or banned. Don't use it on an account you can't afford to lose.
- **Messages are sent to the AI provider you choose.** That includes messages other people wrote. See [Privacy](#privacy).
- **Read before you send.** AI makes mistakes, and whatever you approve is sent as you.
- ReplySuggestion isn't made, approved or supported by Discord or Vencord. You use it at your own risk.

## What it does

- **Suggestions where you need them.** They appear above the message box in the chat you're viewing, and in the notification bar for every other chat.
- **Notification bar.** Collects mentions and replies to you from all your servers while Discord is open. Click one to get a suggestion.
- **Tell it what to say.** Type something like "say I'll be there at 9" or "end this conversation", then press Regenerate.
- **Continue last command.** Carries on with the last thing you told it to do for that person.
- **Generate Reply on any message.** In the message's 3-dots or right-click menu. Choose the number of lines, the tone and how much of the chat it reads.
- **Knows when you're being spoken to.** In your chosen server channels it can spot messages meant for you, even without a mention or reply.
- **Remembers the chat.** Keeps a short summary of each chat you enabled, plus any notes you write about people. You can see and delete all of it in the settings.

| Notification bar | Generate Reply |
|---|---|
| ![Notification bar with a suggestion open](images/notifications.png) | ![Generate Reply window](images/generate-reply.png) |

<sub>Screenshots use a test chat with made-up people.</sub>

## Install

ReplySuggestion needs the Discord **desktop** app and Vencord **built from source**. The normal Vencord installer can't load custom plugins.

**You need:** [Git](https://git-scm.com), [Node.js](https://nodejs.org) 22 or newer, and pnpm (`npm install -g pnpm`).

**1. Get Vencord** (skip this if you already build it yourself). Don't use an administrator terminal.

```shell
git clone https://github.com/Vendicated/Vencord
cd Vencord
pnpm install --frozen-lockfile
```

**2. Add ReplySuggestion.** Run this inside the `Vencord` folder:

```shell
git clone https://github.com/dxmaxez/ReplySuggestion src/userplugins/replySuggestion
```

No Git? Download the ZIP from this page and unpack it, so that this file exists: `Vencord/src/userplugins/replySuggestion/index.tsx`.

**3. Build and install**

```shell
pnpm build
pnpm inject
```

If you use Vesktop, skip `pnpm inject` and select your Vencord folder in Vesktop's settings instead.

**4.** Fully quit Discord, including the tray icon, and open it again. Then turn on **ReplySuggestion** in **Settings → Vencord → Plugins**.

### Update

```shell
cd src/userplugins/replySuggestion
git pull
cd ../../..
pnpm build
```

Then fully restart Discord.

### Coming from AIAutoReply?

Delete the old `aiAutoReply` folder from `src/userplugins` before you build. Don't leave a backup of it in there either, because Vencord loads every folder it finds. Your settings and memory move over by themselves.

## Set it up

Open ReplySuggestion's settings and pick an **AI provider**, then fill in the **Model** and **API key**.

| Service | AI provider | Base URL | Model |
|---|---|---|---|
| Google Gemini | Google Gemini | not used | `gemini-3.8-flash` |
| OpenAI | OpenAI-compatible | leave blank | the model you want to use |
| Claude | Anthropic | leave blank | the model you want to use |
| OpenRouter, Groq and similar | OpenAI-compatible | from the service's documentation | the model you want to use |
| Ollama (your own PC) | OpenAI-compatible | `http://localhost:11434/v1` | a model you downloaded |

You can create a Gemini key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey). Never share your API key or show it in a screenshot. AI services may charge you for use.

**Choose where it works:**

- **DMs:** click the robot button in the chat bar, or add people in the settings.
- **Servers:** open the server, then turn on channels in the settings.
- **Everywhere else:** mentions and replies are listed, but nothing goes to the AI until you ask for a suggestion.

## Privacy

- **What is sent:** recent messages from the chat, your instructions, and any memory or notes that apply. It goes straight from your PC to your AI provider, whose own privacy rules then apply.
- **When it's sent:** automatically in chats you enabled, and only when you ask everywhere else. In enabled chats, the "is this for me?" check and the chat summaries also use your AI provider.
- **What is saved:** settings, your API key, chat summaries, notes and your last command per person are stored by Vencord on your PC. If you turn on Vencord's cloud sync, your settings may be synced too.
- **Private messages stay out of servers:** they aren't used for server replies unless you turn that on.
- ReplySuggestion has no server of its own and collects nothing.

To keep messages on your PC, use a local model such as Ollama. Please be considerate: tell people if they'd want to know, and don't use ReplySuggestion to spam, harass or deceive anyone.

## Problems?

| Problem | Try this |
|---|---|
| ReplySuggestion isn't in the plugin list | Check the folder path in step 2, run `pnpm build` again, and fully restart Discord |
| No suggestions | Make sure the DM or channel is turned on. By default it waits a few seconds after they stop typing |
| "AI request failed: 401" or "API key not valid" | Check the key, and that the right provider is selected |
| "AI request failed: 429" | You've reached your AI provider's limit. Wait, or check your plan |
| It ignores your command | Try a stronger model |
| It broke after a Discord update | Update Vencord and ReplySuggestion, then build again |

Still stuck? [Open an issue](https://github.com/dxmaxez/ReplySuggestion/issues) with the error message. Remove your API key and other people's messages first. Please don't ask Vencord's support about this plugin.

<!-- When your Patreon is ready, add your link and remove the arrows around this section.
## Support

ReplySuggestion is free. If it's useful to you, you can support it on [Patreon](https://www.patreon.com/YOUR_NAME). There are no perks, just my thanks.
-->

## Credits

- **ReplySuggestion** by Lance Valoshki ([@dxmaxez](https://github.com/dxmaxez)).
- Based on [AIAutoReply](https://github.com/Nitro70/AIAutoReply) by [@Nitro70](https://github.com/Nitro70), which provided the original plugin: the AI connections, prompt building, friend list and command window.
- Built for [Vencord](https://github.com/Vendicated/Vencord) by Vendicated and contributors.
- Developed with help from AI tools.

**Changed from AIAutoReply (December 2026):** replies need your approval instead of being sent automatically. Added the suggestion popup, notification bar, Generate Reply window, server support, message detection, commands, memory, notes and Gemini.

## License

[GPL-3.0-or-later](LICENSE). You can use, change and share ReplySuggestion under the same licence, as long as you keep the credits and share your source code. It comes with no warranty.
