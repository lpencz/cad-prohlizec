// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

const COMMANDS: &[&str] = &[
    "take_pending_uris",
    "open_document",
    "copy_to_cache",
    "release_uri",
    "prepare_export",
    "save_document",
    "print_pdf",
    "set_immersive",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}
