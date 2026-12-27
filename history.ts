/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Constants, MessageStore, RestAPI } from "@webpack/common";

import { RawHistoryMessage } from "./core/context";
import { dropBeforeCutoff } from "./core/cutoff";
import { getContextCutoff } from "./settings";

const FETCH_LIMIT = 50;
/** Below this many loaded messages, the channel probably hasn't been opened yet. */
const ENOUGH_LOADED = 10;

function toHistory(messages: any[], channelId: string): RawHistoryMessage[] {
    const withId = messages.map(m => ({
        id: String(m.id ?? ""),
        authorId: String(m.author?.id ?? m.author_id ?? ""),
        authorName: String(m.author?.globalName ?? m.author?.global_name ?? m.author?.username ?? "Someone"),
        content: String(m.content ?? ""),
        messageId: String(m.id ?? ""),
        referencedMessageId: String(m.messageReference?.message_id ?? m.messageReference?.messageId ?? m.message_reference?.message_id ?? ""),
        referencedAuthorId: String(m.messageReference?.message?.author?.id ?? m.referenced_message?.author?.id ?? "")
    }));
    // Loaded messages only point at the one they reply to, so look its author up.
    const authors = new Map(withId.map(m => [m.id, m.authorId]));
    return dropBeforeCutoff(withId, getContextCutoff(channelId)).map(({ id, ...message }) => ({
        ...message,
        referencedAuthorId: message.referencedAuthorId || authors.get(message.referencedMessageId) || ""
    }));
}

function loadedMessages(channelId: string): any[] {
    return (MessageStore.getMessages(channelId)?._array ?? []) as any[];
}

/**
 * Read the cached messages for a channel (oldest→newest). If the DM has a "Clear context"
 * cutoff, messages at or before that point are dropped so only the conversation from then
 * on is used.
 */
export function readChannelHistory(channelId: string): RawHistoryMessage[] {
    return toHistory(loadedMessages(channelId), channelId);
}

/** Like readChannelHistory, but asks Discord for the recent messages of a channel you haven't opened yet. */
export async function loadHistory(channelId: string): Promise<RawHistoryMessage[]> {
    const loaded = loadedMessages(channelId);
    if (loaded.length >= ENOUGH_LOADED) return toHistory(loaded, channelId);
    try {
        const { body } = await RestAPI.get({
            url: Constants.Endpoints.MESSAGES(channelId),
            query: { limit: FETCH_LIMIT },
            retries: 1
        });
        if (Array.isArray(body) && body.length) return toHistory([...body].reverse(), channelId);
    } catch {
        // No permission or offline: use what is there.
    }
    return toHistory(loaded, channelId);
}
