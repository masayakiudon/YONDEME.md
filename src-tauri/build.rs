use std::{env, path::PathBuf, process::Command};

fn xcode(sdk: &str, args: &[&str]) -> String {
    let output = Command::new("xcrun")
        .args(["--sdk", sdk])
        .args(args)
        .output()
        .expect("could not launch Xcode tools");
    assert!(
        output.status.success(),
        "xcrun {args:?}: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout)
        .expect("Xcode output must be UTF-8")
        .trim()
        .to_owned()
}

fn build_apple_translation(os: &str) {
    let arch = match env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
        Ok("aarch64") => "arm64",
        Ok("x86_64") => "x86_64",
        _ => panic!("unsupported Apple CPU architecture"),
    };
    let cargo_target = env::var("TARGET").expect("Cargo target");
    let simulator = cargo_target.ends_with("-sim") || (os == "ios" && arch == "x86_64");
    let (sdk, platform) = match (os, simulator) {
        ("ios", true) => ("iphonesimulator", "ios15.0-simulator".to_owned()),
        ("ios", false) => ("iphoneos", "ios15.0".to_owned()),
        _ if arch == "arm64" => ("macosx", "macosx11.0".to_owned()),
        _ => ("macosx", "macosx10.13".to_owned()),
    };
    let target = format!("{arch}-apple-{platform}");
    let sdk_root = PathBuf::from(xcode(sdk, &["--show-sdk-path"]));
    let swiftc = PathBuf::from(xcode(sdk, &["--find", "swiftc"]));
    let sdk_swift = sdk_root.join("usr/lib/swift");
    let toolchain_swift = swiftc
        .parent()
        .and_then(|bin| bin.parent())
        .expect("Swift toolchain root")
        .join("lib/swift")
        .join(sdk);
    let out = PathBuf::from(env::var_os("OUT_DIR").expect("Cargo OUT_DIR"));
    let source = "apple/OfflineTranslation.swift";
    let object = out.join("yondeme_apple_translation.o");
    let archive = out.join("libyondeme_apple_translation.a");

    println!("cargo:rerun-if-env-changed=DEVELOPER_DIR");
    println!("cargo:rerun-if-env-changed=SDKROOT");
    println!("cargo:rerun-if-changed={source}");
    let mut compiler = Command::new(swiftc);
    if os == "macos" {
        for library in ["swiftCore", "swiftDispatch", "swiftFoundation"] {
            compiler.args(["-Xfrontend", "-disable-autolink-library", "-Xfrontend", library]);
            println!("cargo:rustc-link-arg=-Wl,-weak-l{library}");
        }
    }
    let status = compiler
        .args(["-parse-as-library", "-emit-object", "-O", "-swift-version", "5"])
        .args(["-target", &target, "-sdk"])
        .arg(&sdk_root)
        .args([
            "-Xfrontend", "-disable-autolink-framework", "-Xfrontend", "Translation",
            "-Xfrontend", "-disable-autolink-framework", "-Xfrontend", "_Translation_SwiftUI",
            // Build x86_64 against the same older OS target as the app.
            "-Xfrontend", "-disable-autolink-framework", "-Xfrontend", "SwiftUI",
        ])
        .arg(source)
        .arg("-o")
        .arg(&object)
        .status()
        .expect("could not compile the Swift translation bridge");
    assert!(status.success(), "Swift translation bridge compilation failed");
    let status = Command::new("xcrun")
        .args(["--sdk", sdk, "ar", "crs"])
        .arg(archive)
        .arg(object)
        .status()
        .expect("could not archive the Swift translation bridge");
    assert!(status.success(), "Swift translation bridge archive failed");
    println!("cargo:rustc-link-search=native={}", out.display());
    println!("cargo:rustc-link-search=native={}", sdk_swift.display());
    println!("cargo:rustc-link-search=native={}", toolchain_swift.display());
    println!("cargo:rustc-link-lib=static=yondeme_apple_translation");
    if os == "macos" {
        println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
        if arch == "x86_64" {
            // Intel back-deployment can autolink another Foundation dylib
            // with an @rpath install name. Mark that alias weak as well.
            let legacy_foundation = toolchain_swift
                .join("../../swift-5.0/macosx/libswiftFoundation.dylib");
            if legacy_foundation.is_file() {
                println!("cargo:rustc-link-arg=-Wl,-weak_library,{}", legacy_foundation.display());
            }
        }
    }
    // Cargo also produces a cdylib on iOS. Xcode needs equivalent flags
    // in project.yml because its app consumes the Rust static library.
    for framework in ["SwiftUI", "Translation", "_Translation_SwiftUI"] {
        if sdk_root.join("System/Library/Frameworks").join(format!("{framework}.framework")).is_dir() {
            println!("cargo:rustc-link-arg=-Wl,-weak_framework,{framework}");
        }
    }
}

fn main() {
    if let Ok(os) = env::var("CARGO_CFG_TARGET_OS") {
        if os == "macos" || os == "ios" {
            build_apple_translation(&os);
        }
    }
    tauri_build::build()
}
