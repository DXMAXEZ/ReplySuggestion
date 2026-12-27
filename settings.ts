/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings, Settings } from "@api/Settings";
import { OptionType } from "@utils/types";

import { geminiModel } from "./core/gemini";
import { HandledFriend, ProviderConfig, ProviderType } from "./core/types";
import { FriendManager } from "./ui/FriendManager";
import { MemoryManager } from "./ui/MemoryManager";
import { ServerChannelManager } from "./ui/ServerChannelManager";

export const settings = definePluginSettings({
    provider: {
        type: OptionType.SELECT,
        description: "AI provider",
        options: [
            { label: "OpenAI-compatible (OpenAI, Ollama, LM Studio, OpenRouter, ...)", value: "openai", default: true },
            { label: "Anthropic (Claude)", value: "anthropic" },
            { label: "Google Gemini", value: "gemini" }
        ]
    },
    baseUrl: {
        type: OptionType.STRING,
        description: "API base URL — leave blank to use the selected provider's default. OpenAI: https://api.openai.com/v1 · Ollama: http://localhost:11434/v1 · Anthropic: https://api.anthropic.com · Not used for Gemini",
        default: ""
    },
    model: {
        type: OptionType.STRING,
        description: "Model name (e.g. gpt-4o-mini, llama3, claude-3-5-sonnet-20241022, gemini-3.8-flash). With Gemini selected, a name that isn't a Gemini model is replaced by gemini-3.8-flash",
        default: "gpt-4o-mini"
    },
    apiKey: {
        type: OptionType.STRING,
        description: "API key for the provider selected above (leave blank for local/no-key servers)",
        default: ""
    },
    maxTokens: {
        type: OptionType.NUMBER,
        description: "Maximum tokens in the AI reply (hard cap)",
        default: 512
    },
    contextLimit: {
        type: OptionType.NUMBER,
        description: "Number of recent messages included in conversation context",
        default: 25
    },
    replyLength: {
        type: OptionType.SELECT,
        description: "How long replies should be (adds a firm length rule to the prompt)",
        options: [
            { label: "1 short sentence", value: "one" },
            { label: "1–2 sentences (recommended)", value: "short", default: true },
            { label: "A few sentences", value: "medium" },
            { label: "No length limit", value: "none" }
        ]
    },
    typingWaitSeconds: {
        type: OptionType.NUMBER,
        description: "Quiet time after the latest message/typing activity before generating a draft (seconds)",
        default: 4
    },
    responseDelaySeconds: {
        type: OptionType.NUMBER,
        description: "Additional delay before asking the AI to generate a reply (seconds)",
        default: 3
    },
    randomDelaySeconds: {
        type: OptionType.NUMBER,
        description: "Maximum extra random delay (seconds)",
        default: 2
    },
    userCooldownSeconds: {
        type: OptionType.NUMBER,
        description: "Minimum time between drafts for the same person (seconds)",
        default: 15
    },
    channelCooldownSeconds: {
        type: OptionType.NUMBER,
        description: "Minimum time between generated drafts in the same channel (seconds)",
        default: 8
    },
    allowUnaddressedServerMessages: {
        type: OptionType.BOOLEAN,
        description: "In selected channels, also detect messages meant for you without a mention or reply. When someone uses your name or writes soon after you, your AI is asked a quick yes/no question",
        default: true
    },
    allowGroupDms: {
        type: OptionType.BOOLEAN,
        description: "Also allow the 🤖 toggle in group DMs (off = only normal 1-on-1 DMs)",
        default: false
    },
    useMemory: {
        type: OptionType.BOOLEAN,
        description: "Remember what happened in your enabled chats, and use your notes about people, when writing suggestions",
        default: true
    },
    useDmsInServers: {
        type: OptionType.BOOLEAN,
        description: "Let suggestions in servers and group DMs also use your private messages with that person (check these suggestions carefully before sending)",
        default: false
    },
    globalInstruction: {
        type: OptionType.STRING,
        description: "Global base instruction, always applied",
        default: "You are replying on my behalf in a Discord DM. Reply naturally and briefly to any message as if you were me."
    },
    serverInstruction: {
        type: OptionType.STRING,
        description: "Instruction used to generate server reply drafts",
        default: "You are drafting a concise, natural Discord server reply on my behalf. Stay relevant to the conversation and do not claim to be someone else.",
    },
    serverChannelIdsJson: {
        type: OptionType.STRING,
        description: "Internal storage for selected server channels",
        hidden: true,
        default: "[]"
    },
    serverChannels: {
        type: OptionType.COMPONENT,
        component: ServerChannelManager
    },
    handledFriendsJson: {
        type: OptionType.STRING,
        description: "DMs enabled for AI reply suggestions (all replies require manual approval)",
        hidden: true,
        default: "[]"
    },
    contextCutoffJson: {
        type: OptionType.STRING,
        description: "Internal: per-DM 'forget before' markers — managed by the Clear context button",
        hidden: true,
        default: "{}"
    },
    friends: {
        type: OptionType.COMPONENT,
        component: FriendManager
    },
    memory: {
        type: OptionType.COMPONENT,
        component: MemoryManager
    }
});

export function getHandledFriends(): HandledFriend[] {
    try {
        const parsed = JSON.parse(settings.store.handledFriendsJson || "[]");
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

export function setHandledFriends(list: HandledFriend[]): void {
    settings.store.handledFriendsJson = JSON.stringify(list);
}

/** Is auto-reply currently turned on for this user? */
export function isHandled(userId: string): boolean {
    return getHandledFriends().some(f => f.id === userId);
}

/** Flip auto-reply on/off for a single user (used by the per-DM chat-bar button). */
export function toggleHandled(userId: string): void {
    const list = getHandledFriends();
    if (list.some(f => f.id === userId)) {
        setHandledFriends(list.filter(f => f.id !== userId));
    } else {
        setHandledFriends([...list, { id: userId, addon: "" }]);
    }
}

function getContextCutoffs(): Record<string, string> {
    try {
        const parsed = JSON.parse(settings.store.contextCutoffJson || "{}");
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
        return {};
    }
}

/** The "forget everything before" message-id marker for a DM channel, if set. */
export function getContextCutoff(channelId: string): string | undefined {
    return getContextCutoffs()[channelId];
}

/** Mark a DM so only messages newer than `messageId` are used as AI context. */
export function setContextCutoff(channelId: string, messageId: string): void {
    const all = getContextCutoffs();
    all[channelId] = messageId;
    settings.store.contextCutoffJson = JSON.stringify(all);
}

/** An earlier version had a second key box for Gemini. Move that key into the one that is left. */
export function migrateGeminiKey(): void {
    const saved = Settings.plugins.ReplySuggestion;
    if (!saved?.geminiApiKey || saved.provider !== "gemini" || settings.store.apiKey.trim()) return;
    settings.store.apiKey = saved.geminiApiKey;
    delete saved.geminiApiKey;
}

/** Build the provider connection config from the current settings. */
export function getProviderConfig(): ProviderConfig {
    const provider = settings.store.provider as ProviderType;
    return {
        provider,
        baseUrl: settings.store.baseUrl,
        model: provider === "gemini" ? geminiModel(settings.store.model) : settings.store.model,
        apiKey: settings.store.apiKey,
        maxTokens: settings.store.maxTokens
    };
}

/** Selected server text channels allowed to generate approval-only drafts. */
export function getServerChannelIds(): string[] {
    try {
        const parsed = JSON.parse(settings.store.serverChannelIdsJson || "[]");
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
}

export function setServerChannelIds(ids: string[]): void {
    settings.store.serverChannelIdsJson = JSON.stringify([...new Set(ids.map(String))]);
}
