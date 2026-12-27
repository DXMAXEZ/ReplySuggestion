/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Logger } from "@utils/Logger";
import { sleep } from "@utils/misc";
import { ChannelStore, GuildMemberStore, MessageStore, RelationshipStore, UserStore } from "@webpack/common";

import { conversationKey } from "./conversation";
import { Addressed, buildAddressedRequest, decideAddressed, isYes } from "./core/addressed";
import { chat } from "./core/chat";
import { snowflakeTime } from "./core/cutoff";
import { shouldHandle } from "./core/guards";
import { RawMessage } from "./core/types";
import { addDraft, findRecentDraft, removeAnswered, ReplyDraft, suggest } from "./drafts";
import { loadHistory } from "./history";
import { writeReply } from "./reply";
import { post } from "./request";
import { getHandledFriends, getProviderConfig, getServerChannelIds, settings } from "./settings";
import { buildTarget, guildIdOf, nameOf } from "./target";

const logger = new Logger("ReplySuggestion");

interface Pending {
    message: any;
    channel: any;
    channelId: string;
    currentUserId: string;
    /** The notification entry, once we know the message is for us. */
    draftId: string;
    /** Everything this person sent while we waited for them to finish. */
    texts: string[];
    lastTypingAt: number;
    timer?: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, Pending>();
const lastDraftAt = new Map<string, number>();
const lastChannelDraftAt = new Map<string, number>();
const seenMessageIds = new Set<string>();
const lastTypingByUser = new Map<string, number>();

function myNames(guildId: string): string[] {
    const user: any = UserStore.getCurrentUser();
    const nick = guildId ? GuildMemberStore.getNick(guildId, String(user.id)) : "";
    return [...new Set([nick, user.globalName, user.global_name, user.username].filter(Boolean).map(String))];
}

function getAddressed(message: any, channelId: string, guildId: string, currentUserId: string): Addressed {
    const content = String(message.content ?? "");
    const mentionedIds = new Set<string>([
        ...(Array.isArray(message.mentions) ? message.mentions : []).map((user: any) => String(user?.id ?? user)),
        ...[...content.matchAll(/<@!?(\d+)>/g)].map(match => match[1])
    ]);

    const reference = message.message_reference ?? message.messageReference;
    const referencedId = String(reference?.message_id ?? reference?.messageId ?? "");
    // Forwarded messages also carry a reference (type 1), but they aren't replies.
    const isReply = Boolean(referencedId) && reference?.type !== 1;
    const referenced: any = isReply
        ? message.referenced_message ?? message.referencedMessage ?? MessageStore.getMessage(channelId, referencedId)
        : undefined;

    const recent = ((MessageStore.getMessages(channelId)?._array ?? []) as any[]).filter(m => String(m.id) !== String(message.id));
    const mine = recent.findLastIndex(m => String(m.author?.id ?? "") === currentUserId);
    return decideAddressed({
        content,
        currentUserId,
        mentionsMe: mentionedIds.has(currentUserId),
        mentionsOthers: [...mentionedIds].some(id => id !== currentUserId),
        isReply,
        replyAuthorId: String(referenced?.author?.id ?? ""),
        myNames: myNames(guildId),
        isFollowUp: Boolean(findRecentDraft(channelId, String(message.author?.id ?? ""), Date.now())),
        messagesSinceMine: mine < 0 ? Infinity : recent.length - 1 - mine,
        msSinceMine: mine < 0 ? Infinity : Date.now() - snowflakeTime(recent[mine].id)
    });
}

/** Show a message in the popup or the notification bar. The suggestion is written later, or when it is clicked. */
function notify(message: any, channel: any, channelId: string, reason: ReplyDraft["reason"], waiting: boolean, text = String(message.content ?? "")): string {
    const draft: ReplyDraft = {
        ...buildTarget(message, channel, text),
        id: `${channelId}:${message.id}`,
        reason,
        waiting,
        time: Date.now(),
        text: "",
        replyToOriginal: reason === "mention" || reason === "reply",
        mentionSender: false,
        regenerate: options => writeReply(draft, options)
    };
    return addDraft(draft);
}

function secondsSetting(value: number, fallback: number, max: number): number {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : fallback;
}

function queueKey(channelId: string, authorId: string) { return `${channelId}:${authorId}`; }

function schedulePending(key: string) {
    const item = pending.get(key);
    if (!item) return;
    if (item.timer) clearTimeout(item.timer);
    const quietMs = secondsSetting(settings.store.typingWaitSeconds, 4, 30) * 1000;
    const dueAt = Math.max(Date.now() + quietMs, item.lastTypingAt + quietMs);
    item.timer = setTimeout(() => {
        const latest = pending.get(key);
        if (latest !== item) return;
        pending.delete(key);
        void processPendingMessage(item);
    }, Math.max(0, dueAt - Date.now()));
}

export function handleTypingStart(data: any) {
    const channelId = String(data?.channelId ?? data?.channel_id ?? "");
    const userId = String(data?.userId ?? data?.user_id ?? "");
    if (!channelId || !userId) return;
    const key = queueKey(channelId, userId);
    const now = Date.now();
    lastTypingByUser.set(key, now);
    const item = pending.get(key);
    if (!item) return;
    item.lastTypingAt = now;
    schedulePending(key);
}

/** Ask the AI whether a message without a mention or reply is meant for us. */
async function isMeantForMe({ message, channel, channelId, currentUserId, texts }: Pending): Promise<boolean> {
    const history = await loadHistory(channelId);
    const position = history.findIndex(m => m.messageId === String(message.id));
    const before = (position < 0 ? history : history.slice(0, position)).filter(m => m.content.trim()).slice(-12);
    const answer = await chat(buildAddressedRequest(
        myNames(guildIdOf(channel, message)),
        before.map(m => ({ name: m.authorName ?? "Someone", content: m.content, isMe: m.authorId === currentUserId })),
        nameOf(message.author),
        texts.join("\n")
    ), getProviderConfig(), post);
    return isYes(answer);
}

async function processPendingMessage(item: Pending) {
    const { message, channel, channelId } = item;
    const authorId = String(message.author?.id ?? "");
    try {
        let { draftId } = item;
        if (!draftId) {
            if (!await isMeantForMe(item)) return;
            draftId = notify(message, channel, channelId, "detected", true, item.texts.join("\n"));
        }

        // The message is already on screen. The suggestion itself waits for the cooldowns.
        const cooldown = secondsSetting(settings.store.userCooldownSeconds, 15, 600) * 1000;
        const channelCooldown = secondsSetting(settings.store.channelCooldownSeconds, 8, 600) * 1000;
        const waitUntil = () => Math.max(
            (lastDraftAt.get(authorId) ?? 0) + cooldown,
            (lastChannelDraftAt.get(channelId) ?? 0) + channelCooldown
        );
        while (waitUntil() > Date.now()) await sleep(waitUntil() - Date.now());
        lastDraftAt.set(authorId, Date.now());
        lastChannelDraftAt.set(channelId, Date.now());

        const extra = secondsSetting(settings.store.responseDelaySeconds, 3, 60) * 1000;
        const random = Math.random() * secondsSetting(settings.store.randomDelaySeconds, 2, 30) * 1000;
        await sleep(extra + random);
        await suggest(draftId);
    } catch (e) {
        logger.error("Failed to handle message:", e);
    }
}

/** Wait until this person stops typing. `reason` is empty while we don't know if the message is for us. */
function enqueueMessage(message: any, channel: any, channelId: string, currentUserId: string, reason: ReplyDraft["reason"] | "") {
    const key = queueKey(channelId, String(message.author?.id ?? ""));
    const existing = pending.get(key);
    if (existing?.timer) clearTimeout(existing.timer);
    // A follow-up to a message that was for us is for us too.
    if (!reason && existing?.draftId) reason = "detected";
    pending.set(key, {
        message,
        channel,
        channelId,
        currentUserId,
        draftId: reason ? notify(message, channel, channelId, reason, true) : "",
        texts: [...existing?.texts ?? [], String(message.content ?? "")],
        lastTypingAt: Math.max(existing?.lastTypingAt ?? 0, lastTypingByUser.get(key) ?? 0)
    });
    schedulePending(key);
}

/** Stop everything that is still waiting (the plugin was turned off). */
export function cancelPending() {
    for (const item of pending.values()) clearTimeout(item.timer);
    pending.clear();
}

export async function handleMessageCreate({ message, optimistic }: { message: any; optimistic: boolean; }) {
    if (optimistic) return;
    const channelId = String(message.channel_id ?? message.channelId ?? "");
    const channel: any = ChannelStore.getChannel(channelId);
    const currentUser = UserStore.getCurrentUser();
    const authorId = String(message.author?.id ?? "");
    if (!channel || !currentUser || !authorId || message.author?.bot) return;

    const messageId = String(message.id ?? "");
    if (messageId && seenMessageIds.has(messageId)) return;
    if (messageId) {
        if (seenMessageIds.size > 1000) seenMessageIds.clear();
        seenMessageIds.add(messageId);
    }

    const currentUserId = String(currentUser.id);
    const guildId = guildIdOf(channel, message);
    if (authorId === currentUserId) {
        const repliedTo = String(message.referenced_message?.author?.id ?? "");
        removeAnswered(channelId, d => d.kind === "dm" || d.authorId === repliedTo || String(message.content).includes(`<@${d.authorId}>`));
        return;
    }
    if (RelationshipStore.isBlocked(authorId)) return;

    const addressed = getAddressed(message, channelId, guildId, currentUserId);
    const explicit = addressed === "mention" || addressed === "reply" ? addressed : undefined;

    if (guildId ? getServerChannelIds().includes(channelId) : isEnabledDm(message, channel, channelId, currentUserId)) {
        if (explicit) enqueueMessage(message, channel, channelId, currentUserId, explicit);
        else if (!guildId) enqueueMessage(message, channel, channelId, currentUserId, "dm");
        else if (addressed === "maybe" && settings.store.allowUnaddressedServerMessages) enqueueMessage(message, channel, channelId, currentUserId, "");
        return;
    }
    // Chats you didn't enable: show it, but send nothing to the AI unless it is clicked.
    if (explicit) notify(message, channel, channelId, explicit, false);
}

function isEnabledDm(message: any, channel: any, channelId: string, currentUserId: string): boolean {
    const raw: RawMessage = {
        authorId: String(message.author?.id ?? ""),
        isBot: false,
        content: message.content ?? "",
        channelType: channel.type
    };
    return shouldHandle(raw, {
        currentUserId,
        handledIds: new Set(getHandledFriends().map(f => f.id)),
        inFlight: new Set(),
        channelId,
        conversationKey: conversationKey(channel),
        allowGroupDms: settings.store.allowGroupDms
    });
}
