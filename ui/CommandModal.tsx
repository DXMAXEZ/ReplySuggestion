/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Flex } from "@components/Flex";
import { FormSwitch } from "@components/FormSwitch";
import { Heading } from "@components/Heading";
import { Logger } from "@utils/Logger";
import { sendMessage } from "@utils/discord";
import { RenderModalProps } from "@vencord/discord-types";
import { Modal, openModal, showToast, TextArea, useRef, useState, UserStore } from "@webpack/common";

import { chat } from "../core/chat";
import { buildCommandRequest } from "../core/command";
import { DEFAULT_HISTORY_LIMIT } from "../core/context";
import { discordEpochSnowflake } from "../core/cutoff";
import { readChannelHistory } from "../history";
import { forgetChat } from "../memory";
import { post } from "../request";
import { getHandledFriends, getProviderConfig, setContextCutoff, settings } from "../settings";

const logger = new Logger("ReplySuggestion/command");

type Phase = "input" | "loading" | "draft" | "error";

function CommandDialog({ channelId, conversationKey, modalProps }: { channelId: string; conversationKey: string; modalProps: RenderModalProps; }) {
    const [directive, setDirective] = useState("");
    const [draft, setDraft] = useState("");
    const [phase, setPhase] = useState<Phase>("input");
    const [error, setError] = useState("");
    const [ignoreContext, setIgnoreContext] = useState(false);
    // Synchronous guard against a rapid double-click (from either Generate or
    // Regenerate) firing two overlapping requests before React re-renders.
    const inFlight = useRef(false);

    async function generate() {
        if (inFlight.current) return;
        inFlight.current = true;
        setPhase("loading");
        setError("");
        try {
            const config = getProviderConfig();
            if (!config.model.trim()) throw new Error("No model configured in plugin settings.");

            const friend = getHandledFriends().find(f => f.id === conversationKey);
            const request = buildCommandRequest({
                history: ignoreContext ? [] : readChannelHistory(channelId),
                currentUserId: UserStore.getCurrentUser()?.id ?? "",
                globalInstruction: settings.store.globalInstruction,
                friendAddon: friend?.addon ?? "",
                limit: DEFAULT_HISTORY_LIMIT,
                replyLength: settings.store.replyLength,
                command: directive,
                currentText: draft
            });

            const reply = await chat(request, config, post);
            setDraft(reply);
            setPhase("draft");
        } catch (e: any) {
            logger.error("Command generation failed:", e);
            setError(String(e?.message ?? e));
            setPhase("error");
        } finally {
            inFlight.current = false;
        }
    }

    async function sendDraft() {
        try {
            // Await the send so an async failure surfaces in the modal instead of
            // closing on a message that never actually went out.
            await sendMessage(channelId, { content: draft });
            modalProps.onClose();
        } catch (e: any) {
            logger.error("Command send failed:", e);
            setError(String(e?.message ?? e));
            setPhase("error");
        }
    }

    // Persistently mark "forget everything before now" for this DM. Affects both
    // auto-reply and future commands until cleared again or new messages arrive.
    function clearContext() {
        setContextCutoff(channelId, discordEpochSnowflake(Date.now()));
        void forgetChat(channelId);
        showToast({ text: "Context cleared — the AI will only use messages from now on.", variant: "success" });
    }

    const clearContextAction = { text: "Clear context", variant: "secondary" as const, onClick: clearContext };

    const actions = phase === "draft"
        ? [
            { text: "Cancel", variant: "secondary" as const, onClick: modalProps.onClose },
            clearContextAction,
            { text: "Regenerate", variant: "secondary" as const, onClick: generate },
            { text: "Send", variant: "primary" as const, onClick: sendDraft, disabled: !draft.trim() }
        ]
        : [
            { text: "Cancel", variant: "secondary" as const, onClick: modalProps.onClose },
            clearContextAction,
            {
                text: phase === "loading" ? "Generating…" : "Generate",
                variant: "primary" as const,
                onClick: generate,
                disabled: !directive.trim() || phase === "loading"
            }
        ];

    return (
        <Modal
            {...modalProps}
            title="AI Command"
            subtitle="Tell the AI what to do in this conversation — it writes the message in its own voice."
            actions={actions}
            notice={phase === "error" ? { message: error, type: "critical" } : undefined}
        >
            <Flex flexDirection="column" gap={12}>
                <section>
                    <Heading tag="h4">What should it do?</Heading>
                    <TextArea
                        value={directive}
                        onChange={setDirective}
                        placeholder="e.g. shift the conversation to weekend plans"
                        autosize
                    />
                </section>
                <FormSwitch
                    title="Ignore current conversation"
                    description="Write fresh from your directive and persona only, ignoring the recent messages."
                    value={ignoreContext}
                    onChange={setIgnoreContext}
                    hideBorder
                />
                {phase === "draft" && (
                    <section>
                        <Heading tag="h4">Draft (editable)</Heading>
                        <TextArea value={draft} onChange={setDraft} autosize />
                    </section>
                )}
            </Flex>
        </Modal>
    );
}

/** Open the right-click command modal for a DM or group DM. */
export function openCommandModal(channelId: string, conversationKey: string) {
    openModal(modalProps => (
        <CommandDialog channelId={channelId} conversationKey={conversationKey} modalProps={modalProps} />
    ));
}
