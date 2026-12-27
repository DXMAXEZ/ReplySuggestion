/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { AiRequest, ChatMessage } from "./types";

/** Default number of recent messages sent to the AI as context. */
export const DEFAULT_HISTORY_LIMIT = 15;

export interface RawHistoryMessage {
    authorId: string;
    authorName?: string;
    content: string;
    messageId?: string;
    referencedMessageId?: string;
    referencedAuthorId?: string;
}

export interface BuildContextArgs {
    /** Oldest -> newest. */
    history: RawHistoryMessage[];
    currentUserId: string;
    globalInstruction: string;
    friendAddon: string;
    limit: number;
    /** Reply-length preference: "one" | "short" | "medium" | "none"/undefined. */
    replyLength?: string;
    /** Label other people by name. Needed in group chats, where several people talk. */
    showNames?: boolean;
    /** Which message to answer, and what is remembered about the chat. Goes into the system prompt. */
    background?: string;
}

/** A forceful, explicit brevity instruction for the chosen reply length (or "" for none). */
export function lengthInstruction(replyLength?: string): string {
    switch (replyLength) {
        case "one":
            return "\n\nReply with ONE short sentence only — nothing more.";
        case "short":
            return "\n\nKeep your reply very brief: at most 1–2 short sentences. " +
                "Do NOT write paragraphs, bullet points, numbered lists, or long explanations.";
        case "medium":
            return "\n\nKeep your reply to a few sentences at most.";
        default:
            return "";
    }
}

/** Global base instruction, optionally stacked with a per-friend add-on. */
export function buildSystemPrompt(globalInstruction: string, friendAddon: string): string {
    const base = (globalInstruction ?? "").trim();
    const addon = (friendAddon ?? "").trim();
    const identityRules = "You are drafting a message on behalf of the current user. Never address the current user by their own name, never insert their name into the reply, and do not announce or describe the sender. Address the other participant naturally only when needed. Do not add a greeting containing any name unless the conversation clearly calls for it.";
    return [identityRules, base, addon ? `--- Additional instructions for this person ---\n${addon}` : ""].filter(Boolean).join("\n\n");
}

export const OUTPUT_RULE =
    "\n\nOutput only the message text to send, nothing else. Do NOT wrap your whole message " +
    "in quotation marks — use quotation marks only when you are genuinely quoting something.";

/** Build the {system, messages} request body inputs from raw history. */
export function buildContext(args: BuildContextArgs): AiRequest {
    const { history, currentUserId, globalInstruction, friendAddon, limit } = args;

    const mapped = history
        .filter(m => m.content && m.content.trim())
        .slice(-limit)
        .map(m => {
            const role = (m.authorId === currentUserId ? "assistant" : "user") as ChatMessage["role"];
            // Use neutral speaker labels instead of display names. This prevents
            // the model from treating the current user's own display name as text
            // it should repeat in its reply.
            return {
                role,
                content: [
                    role === "assistant" ? "You:" : args.showNames && m.authorName ? `${m.authorName}:` : "Other participant:",
                    m.referencedMessageId ? "[replying to an earlier message]" : "",
                    m.content
                ].filter(Boolean).join(" ")
            };
        });

    // Merge consecutive same-role turns into one. Several providers reject 2+
    // consecutive same-role messages (e.g. Groq: "Cannot have 2 or more assistant
    // messages at the end of the list"); merging keeps the conversation alternating.
    const messages: ChatMessage[] = [];
    for (const m of mapped) {
        const last = messages[messages.length - 1];
        if (last && last.role === m.role) {
            last.content += "\n" + m.content;
        } else {
            messages.push({ role: m.role, content: m.content });
        }
    }

    // Some providers refuse, or simply continue, a conversation that ends with our own message.
    if (messages[messages.length - 1]?.role === "assistant") {
        messages.push({ role: "user", content: "[Write my next message now.]" });
    }

    return {
        system: buildSystemPrompt(globalInstruction, friendAddon) + (args.background ? `\n\n--- Background ---\n${args.background}` : "") + OUTPUT_RULE + lengthInstruction(args.replyLength),
        messages
    };
}

/** Regenerate without a command: same chat, but not the same suggestion again. */
export function withDifferentVersion(request: AiRequest, currentText: string): AiRequest {
    if (!currentText.trim()) return request;
    return {
        ...request,
        system: `${request.system}\n\nYou already suggested the message below and the user did not like it. ` +
            `Write a noticeably different one that still fits the conversation.\nYour previous suggestion:\n${currentText.trim()}`
    };
}
