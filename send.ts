/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { sendMessage } from "@utils/discord";

import type { ReplyTarget } from "./target";

/** Only ever called from an Approve & Send button. */
export async function sendReply(target: ReplyTarget, text: string, replyToOriginal: boolean, mentionSender: boolean) {
    const mention = mentionSender && target.authorId ? `<@${target.authorId}> ` : "";
    // Discord reads the reply target from the options argument, not from the message itself.
    const options: any = replyToOriginal && target.messageId
        ? {
            messageReference: {
                guild_id: target.guildId || undefined,
                channel_id: target.channelId,
                message_id: target.messageId
            }
        }
        : {};
    await sendMessage(target.channelId, { content: mention + text.trim() }, true, options);
}

export function errorMessage(error: unknown) {
    return String((error as any)?.message ?? error).slice(0, 200);
}
