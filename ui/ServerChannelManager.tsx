/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { FormSwitch } from "@components/FormSwitch";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { GuildChannelStore, GuildStore, SelectedGuildStore, useStateFromStores } from "@webpack/common";

import { getServerChannelIds, setServerChannelIds, settings } from "../settings";

/** Select text channels in the currently selected server for approval-based drafts. */
export function ServerChannelManager() {
    settings.use(["serverChannelIdsJson"]);

    const guildId = useStateFromStores([SelectedGuildStore], () => SelectedGuildStore.getGuildId());
    if (!guildId) {
        return <Paragraph>Select a server in Discord, then choose the channels where reply drafts may be created.</Paragraph>;
    }

    const guild = GuildStore.getGuild(guildId);
    const channels = GuildChannelStore.getChannels(guildId)?.SELECTABLE ?? [];
    const selected = getServerChannelIds();

    function toggle(channelId: string, enabled: boolean) {
        const next = new Set(getServerChannelIds());
        if (enabled) next.add(channelId);
        else next.delete(channelId);
        setServerChannelIds([...next]);
    }

    return (
        <section>
            <Heading tag="h4">Server channels enabled for reply drafts</Heading>
            <Paragraph>Currently showing channels from {guild?.name ?? "the selected server"}. Mentions, replies to you, and likely continuations of conversations you recently joined can create a review popup. Replies to other people are ignored. Nothing is sent until you approve it.</Paragraph>
            {channels.length === 0 && <Paragraph>No selectable text channels found. Select a server with text channels.</Paragraph>}
            {channels.map((entry: any) => {
                const channel = entry.channel ?? entry;
                if (!channel?.id) return null;
                return (
                    <FormSwitch
                        key={channel.id}
                        title={`#${channel.name ?? channel.id}`}
                        value={selected.includes(String(channel.id))}
                        onChange={(value: boolean) => toggle(String(channel.id), value)}
                        hideBorder
                    />
                );
            })}
        </section>
    );
}
