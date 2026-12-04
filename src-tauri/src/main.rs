// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

// Na Windows v release režimu nezobrazovat konzolové okno.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    cad_prohlizec_lib::run()
}
