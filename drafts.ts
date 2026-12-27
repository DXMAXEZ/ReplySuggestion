/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/*
 * ReplySuggestion: messages waiting for you, their suggested replies, and the two places they are
 * shown (the notification bar and the popup above the message box).
 */

import { NavigationRouter, SelectedChannelStore } from "@webpack/common";

import { getLastCommand, getNote, setNote, subscribeMemory } from "./memory";
import type { ReplyRequest } from "./reply";
import { errorMessage, sendReply } from "./send";
import type { ReplyTarget } from "./target";
import { createDraftCard, DraftCard, DraftCardActions } from "./ui/draftCard";
import { createInbox } from "./ui/inbox";

export interface ReplyDraft extends ReplyTarget {
    id: string;
    /** Why this is in the notification bar. */
    reason: "mention" | "reply" | "detected" | "dm";
    /** When the newest message arrived. */
    time: number;
    /** The suggestion, or "" while there is none yet. */
    text: string;
    replyToOriginal: boolean;
    mentionSender: boolean;
    /** Ask the AI for a new version. */
    regenerate: (options: ReplyRequest) => Promise<string>;
    /** What the user typed in the "tell the bot what to say" box. */
    directive?: string;
    /** Set while a request is running, so the buttons can show it and can't be double-clicked. */
    busy?: "sending" | "regenerating";
    error?: string;
    /** The user typed in this suggestion, so it is never replaced or removed automatically. */
    touched?: boolean;
    /** A newer message arrived after this suggestion was written. */
    stale?: boolean;
    /** A suggestion is coming by itself, once they stop typing and the delays are over. */
    waiting?: boolean;
}

const drafts = new Map<string, ReplyDraft>();
let currentChannelId = "";
let minimized = false;
let inboxOpen = false;
let openItemId = "";
let panel: HTMLDivElement | undefined;
let restoreButton: HTMLButtonElement | undefined;
let inbox: ReturnType<typeof createInbox> | undefined;
let unsubscribeMemory: (() => void) | undefined;
let composerObserver: MutationObserver | undefined;
let attachQueued = false;
/** One persistent card per draft. Cards are updated in place so typing is never lost on a refresh. */
const cards = new Map<string, DraftCard>();

/** The box you edit an existing message in looks like a composer too, so skip those and any dialogs. */
function isMainComposer(element: HTMLElement) {
    return !element.closest('[id^="chat-messages-"], [role="dialog"]');
}

function findComposer(): HTMLElement | undefined {
    const byClass = [...document.querySelectorAll<HTMLElement>('[class*="channelTextArea"]')].find(isMainComposer);
    if (byClass) return byClass;
    // In case Discord renames that class: the form around the text box you type messages in.
    const textBox = [...document.querySelectorAll<HTMLElement>('[role="textbox"][data-slate-editor]')].find(isMainComposer);
    return textBox?.closest<HTMLElement>("form") ?? undefined;
}

function attachPanelToComposer() {
    if (!panel) return;
    const composer = findComposer();
    if (!composer) {
        panel.remove();
        return;
    }
    if (panel.parentElement === composer) return;
    if (getComputedStyle(composer).position === "static") composer.style.position = "relative";
    composer.appendChild(panel);
    // Heights can only be measured once the panel is on the page.
    for (const card of cards.values()) card.resize();
}

/** Is this chat open, with a message box for the popup to sit on? Everything else goes to the notification bar. */
function isViewing(channelId: string) {
    return channelId === currentChannelId && Boolean(panel?.isConnected);
}

function queueAttach() {
    if (attachQueued) return;
    attachQueued = true;
    requestAnimationFrame(() => {
        attachQueued = false;
        const wasAttached = panel?.isConnected;
        attachPanelToComposer();
        const selected = String(SelectedChannelStore.getChannelId() ?? "");
        // Suggestions move between the popup and the bar as you open and leave chats.
        if (selected !== currentChannelId) setCurrentDraftChannel(selected);
        else if (panel?.isConnected !== wasAttached) render();
    });
}

/** Messages sent this close together by one person are shown, and answered, as one. */
const MERGE_WITHIN = 5 * 60 * 1000;
const MAX_ITEMS = 50;

export function findRecentDraft(channelId: string, authorId: string, now: number) {
    return getDrafts().find(d => d.channelId === channelId && d.authorId === authorId && now - d.time < MERGE_WITHIN);
}

/** Add a message to the notification bar. Returns the id of the entry it ended up in. */
export function addDraft(draft: ReplyDraft): string {
    const earlier = findRecentDraft(draft.channelId, draft.authorId, draft.time);
    if (earlier) {
        earlier.triggerText = `${earlier.triggerText}\n${draft.triggerText}`.slice(-1500);
        earlier.messageId = draft.messageId;
        earlier.time = draft.time;
        earlier.stale = true;
        if (!earlier.touched) {
            earlier.waiting = draft.waiting;
            earlier.replyToOriginal ||= draft.replyToOriginal;
            if (!earlier.busy) earlier.text = "";
        }
        render();
        return earlier.id;
    }
    drafts.set(draft.id, draft);
    // Something new in the chat you are looking at opens the popup again if it was minimized.
    if (isViewing(draft.channelId)) minimized = false;
    if (drafts.size > MAX_ITEMS) {
        const oldest = getDrafts().find(d => !d.touched && !d.busy && d !== draft);
        if (oldest) drafts.delete(oldest.id);
    }
    render();
    return draft.id;
}

export function getDrafts() {
    return [...drafts.values()];
}

export function removeDraft(id: string) {
    drafts.delete(id);
    if (openItemId === id) openItemId = "";
    render();
}

/** You answered by hand, so those entries are done. Anything you were editing stays. */
export function removeAnswered(channelId: string, isAnswered: (draft: ReplyDraft) => boolean) {
    for (const draft of getDrafts()) {
        if (draft.channelId === channelId && !draft.touched && draft.busy !== "sending" && isAnswered(draft)) drafts.delete(draft.id);
    }
    render();
}

function updateDraft(id: string, patch: Partial<ReplyDraft>) {
    const draft = drafts.get(id);
    if (!draft) return;
    Object.assign(draft, patch);
    render();
}

export function setCurrentDraftChannel(channelId: string) {
    currentChannelId = String(channelId || "");
    render();
}

async function approve(id: string) {
    const draft = drafts.get(id);
    if (!draft || draft.busy || !draft.text.trim()) return;
    updateDraft(id, { busy: "sending", error: "" });
    try {
        await sendReply(draft, draft.text, draft.replyToOriginal, draft.mentionSender);
        if (drafts.get(id) === draft) removeDraft(id);
    } catch (error) {
        console.error("[ReplySuggestion] Approved draft failed to send:", error);
        if (drafts.get(id) === draft) updateDraft(id, { busy: undefined, error: `Couldn't send: ${errorMessage(error)}` });
    }
}

/** Write a suggestion without being asked, unless there is a good one or the user is working on it. */
export async function suggest(id: string) {
    const draft = drafts.get(id);
    if (!draft) return;
    if (draft.busy || draft.touched || (draft.text && !draft.stale)) updateDraft(id, { waiting: false });
    else await regenerate(id);
}

async function regenerate(id: string, continueLast = false) {
    const draft = drafts.get(id);
    if (!draft || draft.busy) return;
    updateDraft(id, { busy: "regenerating", error: "", stale: false, waiting: false });
    try {
        const text = (await draft.regenerate({ command: draft.directive, currentText: draft.text, continueLast }))?.trim();
        if (!text) throw new Error("the AI returned an empty reply");
        // The draft may have been discarded or replaced while we were waiting.
        if (drafts.get(id) === draft) updateDraft(id, { text, busy: undefined });
    } catch (error) {
        console.error("[ReplySuggestion] Draft rewrite failed:", error);
        if (drafts.get(id) === draft) updateDraft(id, { busy: undefined, error: `Couldn't regenerate: ${errorMessage(error)}` });
    }
}

function rememberedAbout(userId: string) {
    return { note: getNote(userId), lastCommand: getLastCommand(userId) };
}

function cardActions(id: string, minimize: () => void): DraftCardActions {
    return {
        discard: () => removeDraft(id),
        regenerate: () => void regenerate(id),
        continueLast: () => void regenerate(id, true),
        approve: () => void approve(id),
        minimize,
        edit: patch => updateDraft(id, { ...patch, touched: true }),
        saveNote: note => {
            const draft = drafts.get(id);
            if (draft) void setNote(draft.authorId, draft.authorName, note);
        }
    };
}

function renderPanel(current: ReplyDraft[]) {
    if (!panel) return;
    for (const [id, card] of cards) {
        if (!current.some(d => d.id === id)) {
            card.element.remove();
            cards.delete(id);
        }
    }

    panel.style.display = current.length ? "" : "none";
    panel.classList.toggle("vc-air-is-minimized", minimized);
    restoreButton!.textContent = `Reply suggestion${current.length > 1 ? `s (${current.length})` : ""}`;

    for (const draft of current) {
        let card = cards.get(draft.id);
        if (!card) {
            card = createDraftCard(cardActions(draft.id, () => setMinimized(true)));
            cards.set(draft.id, card);
            panel.append(card.element);
        }
        card.update(draft, rememberedAbout(draft.authorId));
    }
}

function setMinimized(value: boolean) {
    minimized = value;
    render();
}

function render() {
    if (!panel || !inbox) return;
    attachPanelToComposer();
    const all = getDrafts();
    renderPanel(all.filter(d => isViewing(d.channelId)));
    inbox.update(all.filter(d => !isViewing(d.channelId)), inboxOpen, openItemId, rememberedAbout);
}

function toggleItem(id: string) {
    openItemId = openItemId === id ? "" : id;
    render();
    const draft = drafts.get(openItemId);
    if (draft && !draft.text && !draft.busy && !draft.touched) void regenerate(id);
}

function goToMessage(id: string) {
    const draft = drafts.get(id);
    if (!draft) return;
    inboxOpen = false;
    render();
    NavigationRouter.transitionTo(`/channels/${draft.guildId || "@me"}/${draft.channelId}/${draft.messageId}`);
}

/**
 * Discord listens for typing, clicks and pastes around its message box and on the whole page.
 * Without this, using the popup or the bar would also trigger Discord's own shortcuts.
 */
const ISOLATED_EVENTS = [
    "click", "mousedown", "mouseup", "pointerdown", "pointerup", "keydown", "keypress", "keyup",
    "beforeinput", "input", "change", "paste", "focusin", "focusout"
];

export function mountDraftUi() {
    if (panel || typeof document === "undefined") return;
    panel = document.createElement("div");
    panel.id = "vc-replysuggestion-draft-panel";
    panel.className = "vc-air-scope";
    restoreButton = document.createElement("button");
    restoreButton.type = "button";
    restoreButton.className = "vc-air-restore";
    restoreButton.title = "Show suggestion";
    restoreButton.addEventListener("click", () => setMinimized(false));
    panel.append(restoreButton);

    inbox = createInbox({
        togglePanel: () => {
            inboxOpen = !inboxOpen;
            render();
        },
        toggleItem,
        goToMessage,
        dismiss: removeDraft,
        clearAll: () => {
            // Keep a message that is on its way out, so a failed send can still be reported.
            for (const draft of getDrafts()) if (draft.busy !== "sending" && !isViewing(draft.channelId)) drafts.delete(draft.id);
            openItemId = "";
            render();
        },
        card: id => cardActions(id, () => toggleItem(id))
    });
    document.body.append(inbox.element);
    for (const type of ISOLATED_EVENTS) {
        for (const root of [panel, inbox.element]) root.addEventListener(type, event => event.stopPropagation());
    }
    unsubscribeMemory = subscribeMemory(render);

    composerObserver = new MutationObserver(queueAttach);
    composerObserver.observe(document.body, { childList: true, subtree: true });
    render();
}

export function unmountDraftUi() {
    composerObserver?.disconnect();
    composerObserver = undefined;
    panel?.remove();
    inbox?.element.remove();
    unsubscribeMemory?.();
    panel = undefined;
    inbox = undefined;
    inboxOpen = false;
    openItemId = "";
    restoreButton = undefined;
    cards.clear();
    drafts.clear();
}

export function handleChannelSelect(data: any) {
    setCurrentDraftChannel(data?.channelId ?? data?.channel_id ?? "");
    queueAttach();
}
