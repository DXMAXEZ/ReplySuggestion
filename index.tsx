/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { migratePluginSettings } from "@api/Settings";
import definePlugin from "@utils/types";

import { cancelPending, handleMessageCreate, handleTypingStart } from "./handler";
import { loadMemory } from "./memory";
import { migrateGeminiKey, settings } from "./settings";
import { handleChannelSelect, mountDraftUi, unmountDraftUi } from "./drafts";
import { SelectedChannelStore } from "@webpack/common";
import { AiIcon, AiReplyToggle } from "./ui/ChatBarToggle";
import { messageMenuPatch } from "./ui/GenerateReplyModal";

// Keep the settings of people who used this before it was renamed.
migratePluginSettings("ReplySuggestion", "DraftMate", "AIAutoReply");

export default definePlugin({
    name: "ReplySuggestion",
    description: "AI reply suggestions for DMs and servers. Nothing is sent until you approve it.",
    authors: [{ name: "Lance Valoshki", id: 0n }, { name: "Nitro70", id: 0n }],
    settings,

    start() {
        migrateGeminiKey();
        void loadMemory();
        mountDraftUi();
        handleChannelSelect({ channelId: SelectedChannelStore.getChannelId() });
    },

    stop() {
        cancelPending();
        unmountDraftUi();
    },

    flux: {
        MESSAGE_CREATE: handleMessageCreate,
        TYPING_START: handleTypingStart,
        CHANNEL_SELECT: handleChannelSelect
    },

    contextMenus: {
        // The right-click menu and the 3-dots menu of a message.
        "message": messageMenuPatch,
        "message-actions": messageMenuPatch
    },

    chatBarButton: {
        icon: AiIcon,
        render: AiReplyToggle
    }
});
