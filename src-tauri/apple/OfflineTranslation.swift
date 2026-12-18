import Foundation

#if canImport(Translation)
import Translation
import SwiftUI
#if os(macOS)
import AppKit
#else
import UIKit
#endif
#endif

typealias TranslationCallback = @convention(c) (
    UnsafeMutableRawPointer?, UnsafePointer<UInt8>?, Int, Int32
) -> Void

/// Strings stay in-process. The callback receives temporary UTF-8 bytes and
/// must copy them before returning.
@_cdecl("yondeme_translate_en_ja")
func yondemeTranslate(
    _ input: UnsafePointer<UInt8>,
    _ length: Int,
    _ context: UnsafeMutableRawPointer?,
    _ callback: @escaping TranslationCallback
) {
    let data = Data(bytes: input, count: length)
    func finish(_ result: Result<[String], BridgeError>) {
        let bytes: Data
        let status: Int32
        switch result {
        case .success(let texts):
            bytes = (try? JSONEncoder().encode(texts)) ?? Data()
            status = 0
        case .failure(let error):
            bytes = Data(error.rawValue.utf8)
            status = 1
        }
        bytes.withUnsafeBytes {
            callback(context, $0.bindMemory(to: UInt8.self).baseAddress, $0.count, status)
        }
    }
    guard let texts = try? JSONDecoder().decode([String].self, from: data) else {
        finish(.failure(.failed))
        return
    }
    #if canImport(Translation)
    if #available(macOS 15.0, iOS 18.0, *) {
        Task { @MainActor in
            #if compiler(>=6.2)
            if #available(macOS 26.0, iOS 26.0, *) {
                let source = Locale.Language(identifier: "en")
                let target = Locale.Language(identifier: "ja")
                if await LanguageAvailability().status(from: source, to: target) == .installed {
                    let session = TranslationSession(installedSource: source, target: target)
                    finish(await translate(texts, session: session))
                    return
                }
            }
            #endif
            installTranslationView(texts, finish: finish)
        }
        return
    }
    #endif
    finish(.failure(.unsupported))
}

typealias StatusCallback = @convention(c) (UnsafeMutableRawPointer?, Int32) -> Void

@_cdecl("yondeme_apple_translation_status")
func yondemeTranslationStatus(
    _ context: UnsafeMutableRawPointer?,
    _ callback: @escaping StatusCallback
) {
    #if canImport(Translation)
    if #available(macOS 15.0, iOS 18.0, *) {
        Task {
            let source = Locale.Language(identifier: "en")
            let target = Locale.Language(identifier: "ja")
            let status = await LanguageAvailability().status(from: source, to: target)
            switch status {
            case .installed: callback(context, 2)
            case .supported: callback(context, 1)
            case .unsupported: callback(context, 0)
            @unknown default: callback(context, 0)
            }
        }
        return
    }
    #endif
    callback(context, 0)
}

private enum BridgeError: String, Error {
    case unsupported = "TRANSLATION_UNAVAILABLE"
    case notReady = "TRANSLATION_WINDOW_UNAVAILABLE"
    case cancelled = "TRANSLATION_CANCELLED"
    case model = "TRANSLATION_MODEL_FAILED"
    case failed = "TRANSLATION_FAILED"
}

#if canImport(Translation)
@available(macOS 15.0, iOS 18.0, *)
private func translate(
    _ texts: [String], session: TranslationSession
) async -> Result<[String], BridgeError> {
    do {
        let requests = texts.enumerated().map {
            TranslationSession.Request(sourceText: $0.element, clientIdentifier: String($0.offset))
        }
        let responses = try await session.translations(from: requests)
        var ordered = Array<String?>(repeating: nil, count: texts.count)
        for response in responses {
            guard let id = response.clientIdentifier, let index = Int(id),
                  ordered.indices.contains(index) else {
                return .failure(.failed)
            }
            ordered[index] = response.targetText
        }
        let results = ordered.compactMap { $0 }
        guard results.count == texts.count else { return .failure(.failed) }
        return .success(results)
    } catch is CancellationError {
        return .failure(.cancelled)
    } catch {
        return .failure(.failed)
    }
}

@available(macOS 15.0, iOS 18.0, *)
private struct TranslationView: View {
    var texts: [String]
    var finish: (Result<[String], BridgeError>) -> Void

    var body: some View {
        Color.clear.translationTask(source: Locale.Language(identifier: "en"),
                                    target: Locale.Language(identifier: "ja")) { session in
            do {
                // The system offers to download missing language packs.
                try await session.prepareTranslation()
            } catch is CancellationError {
                finish(.failure(.cancelled))
                return
            } catch {
                finish(.failure(.model))
                return
            }
            finish(await translate(texts, session: session))
        }
        .onDisappear { finish(.failure(.cancelled)) }
    }
}

@MainActor
@available(macOS 15.0, iOS 18.0, *)
private func installTranslationView(
    _ texts: [String],
    finish: @escaping (Result<[String], BridgeError>) -> Void
) {
    #if os(macOS)
    guard let window = NSApp.keyWindow ?? NSApp.mainWindow,
          let contentView = window.contentView else {
        finish(.failure(.notReady))
        return
    }
    #else
    let window = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        .filter { $0.activationState == .foregroundActive }
        .flatMap(\.windows).first(where: \.isKeyWindow)
    guard let root = window?.rootViewController else {
        finish(.failure(.notReady))
        return
    }
    #endif

    // Resolution can race with view teardown. Resolve the Rust request once,
    // then detach the temporary native view without taking focus from Tauri.
    var cleanup: (() -> Void)?
    let view = TranslationView(texts: texts) { result in
        DispatchQueue.main.async {
            guard let detach = cleanup else { return }
            cleanup = nil
            detach()
            finish(result)
        }
    }
    #if os(macOS)
    let host = NSHostingController(rootView: view)
    window.contentViewController?.addChild(host)
    host.view.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
    contentView.addSubview(host.view)
    cleanup = {
        host.view.removeFromSuperview()
        host.removeFromParent()
    }
    #else
    let host = UIHostingController(rootView: view)
    root.addChild(host)
    host.view.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
    host.view.isUserInteractionEnabled = false
    host.view.backgroundColor = .clear
    root.view.addSubview(host.view)
    host.didMove(toParent: root)
    cleanup = {
        host.willMove(toParent: nil)
        host.view.removeFromSuperview()
        host.removeFromParent()
    }
    #endif
}
#endif
