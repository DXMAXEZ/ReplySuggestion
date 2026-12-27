/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { GuildStore, UserStore } from "@webpack/common";

import { avatarUrl } from "./core/avatar";

/** The message a reply is written for. */
export interface ReplyTarget {
    channelId: string;
    guildId: string;
    guildName: string;
    channelName: string;
    kind: "dm" | "server";
    avatarUrl: string;
    triggerText: string;
    messageId: string;
    authorId: string;
    authorName: string;
}

export function guildIdOf(channel: any, message?: any): string {
    return String(channel?.guild_id ?? channel?.guildId ?? channel?.getGuildId?.() ?? message?.guild_id ?? message?.guildId ?? "");
}

export function nameOf(user: any): string {
    return String(user?.globalName ?? user?.global_name ?? user?.username ?? "Someone");
}

/** Turn Discord's codes for mentions and emoji into what you see in the chat. */
export function readable(text: string, mentions: any[] = []): string {
    return text
        .replace(/<@!?(\d+)>/g, (code, id) => {
            const user = mentions.find(u => String(u?.id) === id && u.username) ?? UserStore.getUser(id)
                ?? (id === String(UserStore.getCurrentUser().id) ? UserStore.getCurrentUser() : undefined);
            return user ? `@${nameOf(user)}` : code;
        })
        .replace(/<a?(:\w+:)\d+>/g, "$1");
}

export function buildTarget(message: any, channel: any, text = String(message.content ?? "")): ReplyTarget {
    const guildId = guildIdOf(channel, message);
    return {
        channelId: String(channel.id ?? message.channel_id),
        guildId,
        guildName: guildId ? String(GuildStore.getGuild(guildId)?.name ?? "") : "",
        channelName: String(channel.name || (guildId ? "channel" : nameOf(message.author))),
        kind: guildId ? "server" : "dm",
        avatarUrl: avatarUrl(message.author),
        triggerText: readable(text, Array.isArray(message.mentions) ? message.mentions : []),
        messageId: String(message.id ?? ""),
        authorId: String(message.author?.id ?? ""),
        authorName: nameOf(message.author)
    };
}
