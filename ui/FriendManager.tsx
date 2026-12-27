/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Divider } from "@components/Divider";
import { Flex } from "@components/Flex";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { ChannelStore, RelationshipStore, TextInput, useState, UserStore } from "@webpack/common";

import { GROUP_DM_CHANNEL_TYPE } from "../core/guards";
import { getHandledFriends, setHandledFriends, settings } from "../settings";

function displayName(user: any, fallback: string): string {
    if (!user) return fallback;
    return user.globalName ?? user.username ?? fallback;
}

/** Label for a handled entry: a friend's name (1-on-1 DMs) or the group DM's name. */
function entryLabel(id: string): string {
    const channel = ChannelStore.getChannel(id);
    if (channel?.type === GROUP_DM_CHANNEL_TYPE) {
        return channel.name || channel.rawRecipients?.map((r: any) => r.username).join(", ") || "Group DM";
    }
    return displayName(UserStore.getUser(id), id);
}

export function FriendManager() {
    // Re-render whenever the list changes anywhere (here or via the chat-bar toggle).
    // Read/write the persisted store as the single source of truth so concurrent edits
    // never clobber each other (which previously wiped per-friend instructions).
    settings.use(["handledFriendsJson"]);
    const [search, setSearch] = useState("");

    const friends = getHandledFriends();

    function add(id: string) {
        const list = getHandledFriends();
        if (list.some(f => f.id === id)) return;
        setHandledFriends([...list, { id, addon: "" }]);
        setSearch("");
    }
    function remove(id: string) {
        setHandledFriends(getHandledFriends().filter(f => f.id !== id));
    }
    function setAddon(id: string, addon: string) {
        setHandledFriends(getHandledFriends().map(f => (f.id === id ? { ...f, addon } : f)));
    }

    const handledIds = new Set(friends.map(f => f.id));
    const q = search.trim().toLowerCase();
    const results = q
        ? RelationshipStore.getFriendIDs()
            .map(id => UserStore.getUser(id))
            .filter(u => u && !handledIds.has(u.id))
            .filter(u => displayName(u, "").toLowerCase().includes(q) || (u.username ?? "").toLowerCase().includes(q))
            .slice(0, 8)
        : [];

    return (
        <section>
            <Heading tag="h4">AI reply suggestions are enabled for</Heading>
            <Paragraph>Anyone in this list can trigger an AI reply suggestion when they message you. Suggestions stay in Discord until you explicitly approve sending them. Add them here, or use the 🤖 chat-bar button in their DM. Each can have its own extra instructions.</Paragraph>

            <TextInput value={search} onChange={setSearch} placeholder="Search friends…" />
            {results.map(u => (
                <Flex key={u.id} style={{ alignItems: "center", gap: "8px", marginTop: "4px" }}>
                    <Paragraph style={{ flex: 1 }}>{displayName(u, u.id)} ({u.username})</Paragraph>
                    <Button onClick={() => add(u.id)}>Add</Button>
                </Flex>
            ))}

            <Divider style={{ margin: "12px 0" }} />

            {friends.length === 0 && <Paragraph>No friends added yet.</Paragraph>}
            {friends.map(f => {
                return (
                    <div key={f.id} style={{ marginBottom: "10px" }}>
                        <Flex style={{ alignItems: "center", gap: "8px" }}>
                            <Heading tag="h4" style={{ flex: 1, margin: 0 }}>{entryLabel(f.id)}</Heading>
                            <Button variant="dangerSecondary" onClick={() => remove(f.id)}>Remove</Button>
                        </Flex>
                        <TextInput
                            value={f.addon}
                            onChange={(v: string) => setAddon(f.id, v)}
                            placeholder="Optional per-friend instructions (e.g. keep the tone casual)"
                        />
                    </div>
                );
            })}
        </section>
    );
}
