/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { PluginNative } from "@utils/types";

import { PostFn } from "./core/chat";

const Native = VencordNative.pluginHelpers.ReplySuggestion as PluginNative<typeof import("./native")>;

export const post: PostFn = (url, headers, body) => Native.post(url, headers, body);
