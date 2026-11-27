#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::ExitCode;

fn main() -> ExitCode {
    if std::env::args().skip(1).any(|a| a == "--headless") {
        return dumb_db_lib::headless::run();
    }
    dumb_db_lib::run();
    ExitCode::SUCCESS
}
