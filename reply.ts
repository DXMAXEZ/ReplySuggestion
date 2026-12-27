/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChannelStore, UserStore } from "@webpack/common";

import { conversationKey } from "./conversation";
import { buildBackground, ElsewhereExcerpt, exchangeWith } from "./core/background";
import { chat } from "./core/chat";
import { buildCommandRequest, linesInstruction, toneInstruction } from "./core/command";
import { buildContext, DEFAULT_HISTORY_LIMIT, withDifferentVersion } from "./core/context";
import { DM_CHANNEL_TYPE } from "./core/guards";
import { loadHistory, readChannelHistory } from "./history";
import { getChatSummary, getLastCommand, getNote, loadMemory, setLastCommand, updateChatSummary } from "./memory";
import { post } from "./request";
import { getHandledFriends, getProviderConfig, getServerChannelIds, isHandled, settings } from "./settings";
import { readable, ReplyTarget } from "./target";

/** What you and this person said to each other in your other enabled chats. Read live from Discord, never saved. */
async function recallElsewhere(authorId: string, channelId: string, isPrivate: boolean, me: string): Promise<ElsewhereExcerpt[]> {
    const found: ElsewhereExcerpt[] = [];
    const dmId = ChannelStore.getDMFromUserId(authorId);
    if (dmId && dmId !== channelId && isHandled(authorId) && (isPrivate || settings.store.useDmsInServers)) {
        const history = (await loadHistory(dmId)).filter(m => m.content.trim()).slice(-10);
        if (history.length) found.push({ where: "your private messages", history });
    }
    for (const id of getServerChannelIds()) {
        if (found.length >= 3) break;
        if (id === channelId) continue;
        // Only channels Discord has already loaded, so this never sends extra requests.
        const history = exchangeWith(readChannelHistory(id), me, authorId, 8);
        if (history.length) found.push({ where: `#${ChannelStore.getChannel(id)?.name ?? "another channel"}`, history });
    }
    return found;
}

export interface ReplyRequest {
    /** What the user typed in "Tell the bot what to say". */
    command?: string;
    /** Carry on with the last command given for this person, instead of `command`. */
    continueLast?: boolean;
    /** The suggestion currently on screen. */
    currentText?: string;
    /** Choices from the Generate Reply window. Left out, the plugin settings decide. */
    lines?: number;
    tone?: string;
    readMessages?: number;
}

/** Write (or rewrite) the suggestion for one message, using everything the plugin knows. */
export async function writeReply(draft: ReplyTarget, options: ReplyRequest): Promise<string> {
    const config = getProviderConfig();
    if (!config.model.trim()) throw new Error("no model is set in the plugin settings");

    const { channelId, authorId } = draft;
    const me = String(UserStore.getCurrentUser()?.id ?? "");
    const channel = ChannelStore.getChannel(channelId);
    const isServer = draft.kind === "server";
    const isPrivate = channel?.type === DM_CHANNEL_TYPE;
    const key = isServer ? "" : conversationKey(channel);
    const enabled = isServer ? getServerChannelIds().includes(channelId) : isHandled(key);

    const history = (await loadHistory(channelId)).map(m => ({ ...m, content: readable(m.content) }));
    if (!history.some(m => m.messageId === draft.messageId)) {
        history.push({ authorId, authorName: draft.authorName, content: draft.triggerText, messageId: draft.messageId });
    }

    const { useMemory } = settings.store;
    await loadMemory();
    const typed = options.command?.trim() ?? "";
    const command = options.continueLast ? getLastCommand(authorId) : typed;
    if (options.continueLast && !command) throw new Error("there is no earlier command for this person");
    if (typed && !options.continueLast) await setLastCommand(authorId, draft.authorName, typed);

    const context = {
        history,
        currentUserId: me,
        globalInstruction: isServer ? settings.store.serverInstruction : settings.store.globalInstruction,
        friendAddon: getHandledFriends().find(f => key && f.id === key)?.addon ?? "",
        limit: Math.max(1, Math.min(100, options.readMessages ?? (Number(settings.store.contextLimit) || DEFAULT_HISTORY_LIMIT))),
        replyLength: options.lines ? "none" : settings.store.replyLength,
        background: buildBackground({
            currentUserId: me,
            targetName: draft.authorName,
            targetText: draft.triggerText,
            chatSummary: useMemory && enabled ? getChatSummary(channelId) : "",
            personNote: useMemory ? getNote(authorId) : "",
            elsewhere: useMemory ? await recallElsewhere(authorId, channelId, isPrivate, me) : []
        })
    };
    const { lines, tone, currentText = "" } = options;
    let request;
    if (command) {
        request = buildCommandRequest({ ...context, command, continuing: options.continueLast, currentText, lines, tone });
    } else {
        request = withDifferentVersion(buildContext({ ...context, showNames: !isPrivate }), currentText);
        request.system += linesInstruction(lines) + toneInstruction(tone);
    }
    let reply = await chat(request, config, post);
    // Models like to put empty lines between lines, which would make it longer than asked for.
    if (lines) reply = reply.split("\n").filter(line => line.trim()).join("\n");

    if (useMemory && enabled) void updateChatSummary(channelId, isServer ? `#${draft.channelName}` : draft.channelName, history, me);
    return reply;
}
