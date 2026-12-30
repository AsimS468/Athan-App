// MASTER DEV MODE SWITCH
// 0 = Disabled
// 1 = Enabled

//To update the version number
//cd src-tauri
//cargo clean
//cd ..
//npm install --package-lock-only
//npm run tauri build -- --bundles nsis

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

    println!("cargo:rerun-if-changed=native/decode.cpp");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        cc::Build::new()
            .cpp(true)
            .std("c++17")
            .flag_if_supported("/EHsc")
            .file("native/decode.cpp")
            .compile("athan_native_audio");
        for library in ["mfplat", "mfreadwrite", "mfuuid", "ole32"] {
            println!("cargo:rustc-link-lib={library}");
        }
    }

    tauri_build::build();
}