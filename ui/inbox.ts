/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./inbox.css";

import type { ReplyDraft } from "../drafts";
import { button, createDraftCard, DraftCard, DraftCardActions, el, Remembered } from "./draftCard";

export interface InboxActions {
    togglePanel(): void;
    toggleItem(id: string): void;
    goToMessage(id: string): void;
    dismiss(id: string): void;
    clearAll(): void;
    card(id: string): DraftCardActions;
}

interface Row {
    element: HTMLElement;
    update(draft: ReplyDraft, open: boolean, remembered: Remembered): void;
}

const REASONS: Record<ReplyDraft["reason"], string> = {
    mention: "mentioned you",
    reply: "replied to you",
    detected: "is talking to you",
    dm: "messaged you"
};

const BELL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2a6.5 6.5 0 0 0-6.5 6.5v3.6L3.8 15a1.3 1.3 0 0 0 1.1 2h14.2a1.3 1.3 0 0 0 1.1-2l-1.7-2.9V8.5A6.5 6.5 0 0 0 12 2ZM9.3 18.8a2.8 2.8 0 0 0 5.4 0H9.3Z"/></svg>';

function createRow(id: string, actions: InboxActions): Row {
    const avatar = el("img", "vc-air-avatar", { alt: "" });
    const name = el("strong", "");
    const reason = el("span", "vc-air-reason");
    const time = el("time", "vc-air-time");
    const place = el("span", "vc-air-place");
    const text = el("span", "vc-air-message");
    const status = el("span", "vc-air-ready");

    const main = el("button", "vc-air-row-main", { type: "button" },
        avatar,
        el("span", "vc-air-row-text", {},
            el("span", "vc-air-row-top", {}, name, reason, time),
            text,
            el("span", "vc-air-row-bottom", {}, place, status)
        )
    );
    main.addEventListener("click", () => actions.toggleItem(id));

    const dismiss = button("vc-air-dismiss", "×", () => actions.dismiss(id));
    dismiss.title = dismiss.ariaLabel = "Dismiss";
    const details = el("div", "vc-air-details", {}, button("vc-air-go", "Go to message", () => actions.goToMessage(id)));
    const element = el("li", "vc-air-row", {}, main, dismiss, details);
    let card: DraftCard | undefined;
    let wasOpen = false;

    return {
        element,
        update(draft, open, remembered) {
            if (avatar.src !== draft.avatarUrl) avatar.src = draft.avatarUrl;
            name.textContent = draft.authorName || "Someone";
            reason.textContent = REASONS[draft.reason];
            time.textContent = new Date(draft.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
            place.textContent = draft.kind === "server"
                ? [`#${draft.channelName}`, draft.guildName].filter(Boolean).join(" · ")
                : "Direct message";
            text.textContent = draft.triggerText || "(no text)";
            status.textContent = draft.busy === "regenerating" ? "Writing…" : draft.text ? "Suggestion ready" : "";
            main.ariaExpanded = String(open);
            element.classList.toggle("vc-air-open", open);
            details.hidden = !open;
            if (open && !card) {
                card = createDraftCard(actions.card(id));
                details.append(card.element);
            }
            if (open) card!.update(draft, remembered);
            if (open && !wasOpen) element.scrollIntoView({ block: "nearest" });
            wasOpen = open;
        }
    };
}

export function createInbox(actions: InboxActions) {
    const rows = new Map<string, Row>();
    const count = el("b", "vc-air-count");
    const pill = el("button", "vc-air-pill", { type: "button" });
    pill.innerHTML = BELL;
    pill.append(el("span", "", {}, "Notifications"), count);
    pill.addEventListener("click", actions.togglePanel);

    const list = el("ul", "vc-air-list");
    const empty = el("p", "vc-air-empty", {}, "Nothing new. Mentions and replies to you will show up here.");
    const clear = button("vc-air-clear", "Clear all", actions.clearAll);
    const panel = el("section", "vc-air-inbox", { ariaLabel: "Notifications" },
        el("header", "vc-air-inbox-head", {}, el("strong", "", {}, "Notifications"), clear),
        empty, list
    );
    const element = el("div", "vc-air-scope", { id: "vc-replysuggestion-notifications" }, pill, panel);

    return {
        element,
        update(drafts: ReplyDraft[], panelOpen: boolean, openId: string, rememberedAbout: (userId: string) => Remembered) {
            panel.hidden = !panelOpen;
            pill.ariaExpanded = String(panelOpen);
            count.textContent = drafts.length > 99 ? "99+" : String(drafts.length);
            count.hidden = clear.hidden = !drafts.length;
            empty.hidden = Boolean(drafts.length);

            for (const [id, row] of rows) {
                if (drafts.some(d => d.id === id)) continue;
                row.element.remove();
                rows.delete(id);
            }
            [...drafts].sort((a, b) => b.time - a.time).forEach((draft, index) => {
                let row = rows.get(draft.id);
                if (!row) rows.set(draft.id, row = createRow(draft.id, actions));
                // Moving a row makes a text box in it lose focus, so only new rows are placed.
                if (!row.element.isConnected || !list.contains(row.element)) list.insertBefore(row.element, list.children[index] ?? null);
                row.update(draft, draft.id === openId, rememberedAbout(draft.authorId));
            });
        }
    };
}
