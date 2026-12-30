// MASTER DEV MODE SWITCH
// 0 = Disabled
// 1 = Enabled
const DEV_MODE: u8 = 0;

fn main() {
    println!("cargo:rustc-check-cfg=cfg(athan_dev)");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=src");

    if DEV_MODE == 1
        && std::path::Path::new("src/dev/mod.rs").is_file()
    {
        println!("cargo:rustc-cfg=athan_dev");
    }

    tauri_build::build();
}