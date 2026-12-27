/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const CDN = "https://cdn.discordapp.com";

/** Avatar address for a user as it arrives with a message. */
export function avatarUrl(user: any): string {
    const id = String(user?.id ?? "0");
    if (user?.avatar) return `${CDN}/avatars/${id}/${user.avatar}.webp?size=64`;
    let index = 0;
    try {
        index = Number((BigInt(id) >> 22n) % 6n);
    } catch { /* not a normal id: use the first default avatar */ }
    return `${CDN}/embed/avatars/${index}.png`;
}
