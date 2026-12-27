/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { Logger } from "@utils/Logger";

import { chat } from "./core/chat";
import { RawHistoryMessage } from "./core/context";
import { dropBeforeCutoff } from "./core/cutoff";
import { buildSummaryRequest } from "./core/background";
import { post } from "./request";
import { getProviderConfig } from "./settings";

/*
 * What the plugin remembers, saved on this computer only:
 *  - one short summary per chat you enabled, used only in that same chat
 *  - notes you typed yourself about a person, used wherever you talk to them
 *  - the last command you gave for each person, for "Continue last command"
 */
export interface Memory {
    chats: Record<string, { name: string; summary: string; lastMessageId: string; }>;
    notes: Record<string, { name: string; note: string; }>;
    commands: Record<string, { name: string; command: string; }>;
}

const KEY = "ReplySuggestion_memory";
/** Where this was saved under the plugin's earlier names, newest first. */
const OLD_KEYS = ["DraftMate_memory", "AIAutoReply_memory"];
const FIRST_SUMMARY_AFTER = 10;
const UPDATE_AFTER = 20;

const logger = new Logger("ReplySuggestion/memory");
const listeners = new Set<() => void>();
const updating = new Set<string>();
/** Bumped by "Forget", so a summary that was still being written doesn't bring the memory back. */
let forgetCount = 0;
let memory: Memory = { chats: {}, notes: {}, commands: {} };
let loaded: Promise<void> | undefined;

export function loadMemory(): Promise<void> {
    return loaded ??= DataStore.get<Memory>(KEY).then(async saved => {
        for (const key of OLD_KEYS) saved ??= await DataStore.get<Memory>(key);
        if (saved) memory = { chats: saved.chats ?? {}, notes: saved.notes ?? {}, commands: saved.commands ?? {} };
        for (const listener of listeners) listener();
    }).catch(e => logger.error("Couldn't load memory:", e));
}

async function change(edit: (memory: Memory) => void) {
    await loadMemory();
    edit(memory);
    for (const listener of listeners) listener();
    await DataStore.set(KEY, memory);
}

export const getMemory = () => memory;

export function subscribeMemory(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function getNote(userId: string): string {
    return memory.notes[userId]?.note ?? "";
}

export function setNote(userId: string, name: string, note: string) {
    return change(m => {
        if (note.trim()) m.notes[userId] = { name, note: note.trim().slice(0, 500) };
        else delete m.notes[userId];
    });
}

export function getLastCommand(userId: string): string {
    return memory.commands[userId]?.command ?? "";
}

export function setLastCommand(userId: string, name: string, command: string) {
    return change(m => {
        if (command.trim()) m.commands[userId] = { name, command: command.trim().slice(0, 1000) };
        else delete m.commands[userId];
    });
}

export function getChatSummary(channelId: string): string {
    return memory.chats[channelId]?.summary ?? "";
}

export function forgetChat(channelId: string) {
    forgetCount++;
    return change(m => { delete m.chats[channelId]; });
}

export function forgetEverything() {
    forgetCount++;
    return change(m => {
        m.chats = {};
        m.notes = {};
        m.commands = {};
    });
}

/** Refresh a chat's summary once enough has been said since last time. Runs in the background. */
export async function updateChatSummary(channelId: string, name: string, history: RawHistoryMessage[], currentUserId: string) {
    if (updating.has(channelId)) return;
    updating.add(channelId);
    const startedAt = forgetCount;
    try {
        await loadMemory();
        const known = memory.chats[channelId];
        const fresh = dropBeforeCutoff(
            history.filter(m => m.messageId && m.content.trim()).map(m => ({ ...m, id: m.messageId! })),
            known?.lastMessageId
        ).slice(-100);
        if (fresh.length < (known ? UPDATE_AFTER : FIRST_SUMMARY_AFTER)) return;

        const summary = await chat(buildSummaryRequest(known?.summary ?? "", fresh, currentUserId), getProviderConfig(), post);
        if (!summary.trim() || startedAt !== forgetCount) return;
        await change(m => {
            m.chats[channelId] = { name, summary: summary.trim().slice(0, 2000), lastMessageId: fresh[fresh.length - 1].id };
        });
    } catch (e) {
        logger.warn("Couldn't update the chat summary:", e);
    } finally {
        updating.delete(channelId);
    }
}
