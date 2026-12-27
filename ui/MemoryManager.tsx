/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Flex } from "@components/Flex";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { useEffect, useState } from "@webpack/common";

import { forgetChat, forgetEverything, getMemory, loadMemory, setLastCommand, setNote, subscribeMemory } from "../memory";

function Entry({ title, text, onForget }: { title: string; text: string; onForget(): void; }) {
    return (
        <Flex style={{ alignItems: "flex-start", gap: "8px", marginTop: "8px" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
                <Heading tag="h5" style={{ margin: 0 }}>{title}</Heading>
                <Paragraph style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{text}</Paragraph>
            </div>
            <Button variant="dangerSecondary" onClick={onForget}>Forget</Button>
        </Flex>
    );
}

/** Shows everything the plugin has saved, and lets you delete it. */
export function MemoryManager() {
    const [, refresh] = useState(0);
    useEffect(() => {
        const unsubscribe = subscribeMemory(() => refresh(n => n + 1));
        void loadMemory();
        return unsubscribe;
    }, []);

    const { chats, notes, commands } = getMemory();
    const empty = !Object.keys(chats).length && !Object.keys(notes).length && !Object.keys(commands).length;

    return (
        <section>
            <Heading tag="h4">Memory</Heading>
            <Paragraph>Saved only on this computer. Relevant parts are sent to your AI provider when a suggestion is written. Notes are added with the Note button on a suggestion.</Paragraph>
            {empty && <Paragraph>Nothing remembered yet.</Paragraph>}
            {Object.entries(notes).map(([id, n]) => (
                <Entry key={id} title={`Your note about ${n.name}`} text={n.note} onForget={() => void setNote(id, n.name, "")} />
            ))}
            {Object.entries(commands).map(([id, c]) => (
                <Entry key={id} title={`Last command for ${c.name}`} text={c.command} onForget={() => void setLastCommand(id, c.name, "")} />
            ))}
            {Object.entries(chats).map(([id, c]) => (
                <Entry key={id} title={`Chat: ${c.name}`} text={c.summary} onForget={() => void forgetChat(id)} />
            ))}
            {!empty && <Button variant="dangerPrimary" style={{ marginTop: "12px" }} onClick={() => void forgetEverything()}>Forget everything</Button>}
        </section>
    );
}
