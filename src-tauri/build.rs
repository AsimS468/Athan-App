fn main() {
    // Optional extension: deleting src/dev removes the module on the next build.
    println!("cargo:rustc-check-cfg=cfg(athan_dev)");
    println!("cargo:rerun-if-changed=src");
    if std::path::Path::new("src/dev/mod.rs").is_file() {
        println!("cargo:rustc-cfg=athan_dev");
    }
    tauri_build::build();
}
