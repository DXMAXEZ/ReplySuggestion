/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./draftCard.css";
import "./generateReply.css";

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { RenderModalProps } from "@vencord/discord-types";
import { ChannelStore, closeModal, Menu, Modal, openModal, useEffect, useRef, UserStore, useState } from "@webpack/common";

import { removeAnswered } from "../drafts";
import { getLastCommand, loadMemory } from "../memory";
import { writeReply } from "../reply";
import { errorMessage, sendReply } from "../send";
import { buildTarget, ReplyTarget } from "../target";
import { AiIcon } from "./ChatBarToggle";

const LINES = [0, 1, 2, 3, 4, 5, 6, 8, 10].map(n => ({ value: n, label: n ? String(n) : "Auto" }));
const TONES = [
    { value: "", label: "Like me" },
    { value: "casual and relaxed", label: "Casual" },
    { value: "warm and friendly", label: "Friendly" },
    { value: "funny and playful", label: "Funny" },
    { value: "polite and professional", label: "Professional" },
    { value: "firm and direct, but not rude", label: "Firm" }
];
const READ = [5, 10, 25, 50].map(n => ({ value: n, label: String(n) }));

function Choice<T extends string | number>({ label, options, value, disabled, onChange }: {
    label: string;
    options: Array<{ value: T; label: string; }>;
    value: T;
    disabled: boolean;
    onChange(value: T): void;
}) {
    return (
        <div className="vc-air-choice" role="group" aria-label={label}>
            <span className="vc-air-choice-label">{label}</span>
            <div className="vc-air-choice-options">
                {options.map(o => (
                    <button
                        key={o.value}
                        type="button"
                        className="vc-air-toggle"
                        aria-pressed={o.value === value}
                        disabled={disabled}
                        onClick={() => onChange(o.value)}
                    >
                        {o.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

export function GenerateReplyDialog({ target, modalProps, close }: { target: ReplyTarget; modalProps: RenderModalProps; close(): void; }) {
    const [command, setCommand] = useState("");
    const [lastCommand, setLastCommand] = useState(() => getLastCommand(target.authorId));
    const [lines, setLines] = useState(0);
    const [tone, setTone] = useState("");
    const [readMessages, setReadMessages] = useState(25);
    const [asReply, setAsReply] = useState(true);
    const [mention, setMention] = useState(false);
    const [text, setText] = useState("");
    const [busy, setBusy] = useState<"" | "writing" | "sending">("");
    const [error, setError] = useState("");
    // Set right away, so a fast double-click can't start (or send) twice before the window redraws.
    const running = useRef(false);

    useEffect(() => {
        void loadMemory().then(() => setLastCommand(getLastCommand(target.authorId)));
    }, []);

    async function run(kind: "writing" | "sending", job: () => Promise<void>) {
        if (running.current) return;
        running.current = true;
        setBusy(kind);
        setError("");
        try {
            await job();
        } catch (e) {
            console.error("[ReplySuggestion] Generate Reply failed:", e);
            setError(`${kind === "writing" ? "Couldn't generate" : "Couldn't send"}: ${errorMessage(e)}`);
        } finally {
            running.current = false;
            setBusy("");
        }
    }

    const generate = (continueLast = false) => run("writing", async () => {
        const reply = await writeReply(target, { command, continueLast, currentText: text, lines, tone, readMessages });
        if (!reply.trim()) throw new Error("the AI returned an empty reply");
        setText(reply.trim());
        setLastCommand(getLastCommand(target.authorId));
    });

    const send = () => run("sending", async () => {
        await sendReply(target, text, asReply, mention);
        removeAnswered(target.channelId, d => d.messageId === target.messageId);
        close();
    });

    const isBusy = Boolean(busy);
    return (
        <Modal {...modalProps} onClose={close} size="md" title="Generate Reply" subtitle={`To ${target.authorName}`}>
            <div className="vc-air-scope vc-air-dialog">
                <blockquote className="vc-air-quote">{target.triggerText || "(no text)"}</blockquote>

                <input
                    className="vc-air-directive"
                    type="text"
                    autoFocus
                    value={command}
                    placeholder="Tell the bot what to say…"
                    aria-label="Tell the bot what to say"
                    onChange={e => setCommand(e.currentTarget.value)}
                    onKeyDown={e => {
                        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                        e.preventDefault();
                        void generate();
                    }}
                />
                {lastCommand && (
                    <button type="button" className="vc-air-continue" title={lastCommand} disabled={isBusy} onClick={() => void generate(true)}>
                        Continue last command: {lastCommand}
                    </button>
                )}

                <Choice<number> label="Lines" options={LINES} value={lines} disabled={isBusy} onChange={setLines} />
                <Choice<string> label="Tone" options={TONES} value={tone} disabled={isBusy} onChange={setTone} />
                <Choice<number> label="Messages to read" options={READ} value={readMessages} disabled={isBusy} onChange={setReadMessages} />
                <div className="vc-air-choice">
                    <span className="vc-air-choice-label">Send as</span>
                    <div className="vc-air-choice-options">
                        <button type="button" className="vc-air-toggle" aria-pressed={asReply} onClick={() => setAsReply(!asReply)}>Reply</button>
                        <button type="button" className="vc-air-toggle" aria-pressed={mention} onClick={() => setMention(!mention)}>@ Mention</button>
                    </div>
                </div>

                <textarea
                    className={`vc-air-result${busy === "writing" ? " vc-air-writing" : ""}`}
                    rows={Math.max(3, Math.min(10, text.split("\n").length))}
                    value={text}
                    readOnly={isBusy}
                    placeholder={busy === "writing" ? "Writing a reply…" : "Your reply will appear here. You can edit it before sending."}
                    aria-label="Reply, editable"
                    onChange={e => setText(e.currentTarget.value)}
                />
                <p className="vc-air-error" role="alert">{error}</p>

                <div className="vc-air-actions">
                    <button type="button" className="vc-air-button vc-air-discard" disabled={busy === "sending"} onClick={close}>Discard</button>
                    <button type="button" className="vc-air-button vc-air-regenerate" disabled={isBusy} onClick={() => void generate()}>
                        {busy === "writing" ? "Writing…" : text ? "Regenerate" : "Generate"}
                    </button>
                    <button type="button" className="vc-air-button vc-air-approve" disabled={isBusy || !text.trim()} onClick={() => void send()}>
                        {busy === "sending" ? "Sending…" : "Approve & Send"}
                    </button>
                </div>
            </div>
        </Modal>
    );
}

function openGenerateReply(target: ReplyTarget) {
    const key = openModal(
        modalProps => <GenerateReplyDialog target={target} modalProps={modalProps} close={() => closeModal(key)} />,
        // Clicking outside does nothing: the window stays until you discard or send.
        { onCloseRequest: () => { } }
    );
}

export const messageMenuPatch: NavContextMenuPatchCallback = (children, props) => {
    const message = props?.message;
    if (!message?.author || String(message.author.id) === String(UserStore.getCurrentUser()?.id)) return;
    const channel = props.channel ?? ChannelStore.getChannel(message.channel_id);
    if (!channel) return;

    const item = (
        <Menu.MenuItem
            id="vc-air-generate-reply"
            label="Generate Reply"
            icon={AiIcon}
            leadingAccessory={{ type: "icon", icon: AiIcon }}
            action={() => openGenerateReply(buildTarget(message, channel))}
        />
    );
    const group = findGroupChildrenByChildId("reply", children);
    if (group) group.splice(group.findIndex(c => c?.props?.id === "reply") + 1, 0, item);
    else children.push(<Menu.MenuGroup>{item}</Menu.MenuGroup>);
};
