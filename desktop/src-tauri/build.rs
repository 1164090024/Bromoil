fn main() {
    // The executable embeds bundle.icon at compile time. Watch the generated
    // icons explicitly: without this a rebuilt logo looks correct in the
    // hot-reloaded webview while the taskbar keeps the old binary's icon.
    for icon in ["icon.ico", "icon.png", "128x128.png", "128x128@2x.png"] {
        println!("cargo:rerun-if-changed=icons/{icon}");
    }
    tauri_build::build()
}
