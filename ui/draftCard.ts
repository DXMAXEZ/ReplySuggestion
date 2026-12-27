/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./draftCard.css";

import type { ReplyDraft } from "../drafts";

export interface DraftCardActions {
    discard(): void;
    regenerate(): void;
    /** Carry on with the last command given for this person. */
    continueLast(): void;
    approve(): void;
    minimize(): void;
    edit(patch: Partial<ReplyDraft>): void;
    saveNote(note: string): void;
}

export interface Remembered {
    note: string;
    lastCommand: string;
}

export interface DraftCard {
    element: HTMLElement;
    update(draft: ReplyDraft, remembered: Remembered): void;
    resize(): void;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Array<Node | string>) {
    const node = document.createElement(tag);
    node.className = className;
    Object.assign(node, props);
    node.append(...children);
    return node;
}

// type="button" matters: the panel is inside Discord's message form, where a plain button would submit it.
export function button(className: string, label: string, onClick: () => void) {
    const node = el("button", className, { type: "button", textContent: label });
    node.addEventListener("click", onClick);
    return node;
}

/** Build one "Reply suggestion" card. All text goes in as text, never as HTML. */
export function createDraftCard(actions: DraftCardActions): DraftCard {
    const recipient = el("span", "vc-air-recipient");
    const trigger = el("p", "vc-air-trigger");

    const reply = el("textarea", "vc-air-reply", { rows: 1, ariaLabel: "Suggested reply, editable" });
    const resize = () => {
        reply.style.height = "auto";
        // +2 for the border, which scrollHeight leaves out.
        if (reply.scrollHeight) reply.style.height = `${reply.scrollHeight + 2}px`;
    };

    const directive = el("input", "vc-air-directive", {
        type: "text",
        placeholder: "Tell the bot what to say…",
        ariaLabel: "Tell the bot what to say"
    });
    directive.addEventListener("input", () => actions.edit({ directive: directive.value }));
    directive.addEventListener("keydown", event => {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        actions.regenerate();
    });

    const toggle = (label: string, title: string, key: "replyToOriginal" | "mentionSender") => {
        const node = button("vc-air-toggle", label, () => {
            const on = node.ariaPressed !== "true";
            node.ariaPressed = String(on);
            actions.edit({ [key]: on });
        });
        node.title = title;
        return node;
    };
    const replyToggle = toggle("Reply", "Send as a reply to their message", "replyToOriginal");
    const mentionToggle = toggle("@ Mention", "Mention them in the message", "mentionSender");

    // Your own note about this person. Saved when you leave the box or press Enter.
    const note = el("input", "vc-air-directive vc-air-note", { type: "text", maxLength: 500, hidden: true });
    note.addEventListener("change", () => actions.saveNote(note.value));
    note.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.isComposing) note.blur();
    });
    const noteToggle = button("vc-air-toggle", "Note", () => {
        note.hidden = !note.hidden;
        noteToggle.ariaExpanded = String(!note.hidden);
        if (!note.hidden) note.focus();
    });

    const minimize = button("vc-air-minimize", "", actions.minimize);
    minimize.title = "Minimize";
    minimize.ariaLabel = "Minimize";

    const error = el("p", "vc-air-error");
    error.setAttribute("role", "alert");

    const discard = button("vc-air-button vc-air-discard", "Discard", actions.discard);
    const regenerate = button("vc-air-button vc-air-regenerate", "Regenerate", actions.regenerate);
    const approve = button("vc-air-button vc-air-approve", "Approve & Send", actions.approve);

    const continueLast = button("vc-air-continue", "", actions.continueLast);

    let busy = false;
    const syncApprove = () => { approve.disabled = busy || !reply.value.trim(); };
    reply.addEventListener("input", () => {
        actions.edit({ text: reply.value });
        resize();
        syncApprove();
    });

    const element = el("article", "vc-air-card", {},
        el("header", "vc-air-head", {},
            el("div", "vc-air-title", {}, el("strong", "", {}, "Reply suggestion"), recipient),
            replyToggle, mentionToggle, noteToggle, minimize
        ),
        trigger,
        note,
        reply,
        directive,
        continueLast,
        error,
        el("div", "vc-air-actions", {}, discard, regenerate, approve)
    );

    return {
        element,
        resize,
        update(draft, { note: savedNote, lastCommand }) {
            busy = Boolean(draft.busy);
            element.classList.toggle("vc-air-regenerating", draft.busy === "regenerating");
            element.ariaBusy = String(busy);

            recipient.textContent = draft.kind === "server" ? `#${draft.channelName}` : "";
            trigger.textContent = `${draft.authorName || "They"}: ${draft.triggerText || "(no text)"}`;
            trigger.title = draft.triggerText;

            // Only write when different, so the caret stays where the user left it.
            if (reply.value !== draft.text) reply.value = draft.text;
            if (directive.value !== (draft.directive ?? "")) directive.value = draft.directive ?? "";
            reply.readOnly = busy;
            replyToggle.ariaPressed = String(draft.replyToOriginal);
            mentionToggle.ariaPressed = String(draft.mentionSender);

            const name = draft.authorName || "this person";
            if (document.activeElement !== note) note.value = savedNote;
            note.placeholder = `What should the bot remember about ${name}?`;
            note.ariaLabel = note.placeholder;
            noteToggle.title = `Your note about ${name}, used wherever you talk to them`;
            noteToggle.ariaPressed = String(Boolean(savedNote));
            reply.placeholder = draft.busy === "regenerating" ? "Writing a reply…"
                : draft.waiting ? "Waiting for them to finish typing…"
                    : "No suggestion yet. Press Generate.";

            error.textContent = draft.error ?? "";
            continueLast.hidden = !lastCommand;
            continueLast.disabled = busy;
            continueLast.textContent = `Continue last command: ${lastCommand}`;
            continueLast.title = lastCommand;
            regenerate.disabled = busy;
            regenerate.textContent = draft.busy === "regenerating" ? "Writing…" : draft.text ? "Regenerate" : "Generate";
            discard.disabled = draft.busy === "sending";
            approve.textContent = draft.busy === "sending" ? "Sending…" : "Approve & Send";
            syncApprove();
            resize();
        }
    };
}
