import Capacitor
import Foundation
import Security

/// Keeps the sign-in token in the iOS Keychain instead of web storage. It is
/// readable only while the phone is unlocked and never leaves it in a backup.
@objc(KeychainPlugin)
class KeychainPlugin: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "KeychainPlugin"
    let jsName = "Keychain"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    private static let launchedKey = "hasLaunched"

    override func load() {
        // The Keychain outlives an uninstall. A fresh install starts signed out.
        if !UserDefaults.standard.bool(forKey: Self.launchedKey) {
            SecItemDelete([
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: service
            ] as CFDictionary)
            UserDefaults.standard.set(true, forKey: Self.launchedKey)
        }
    }

    @objc func get(_ call: CAPPluginCall) {
        guard var query = query(for: call) else { return }
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        switch status {
        case errSecSuccess:
            let value = (item as? Data).flatMap { String(data: $0, encoding: .utf8) }
            call.resolve(["value": value ?? NSNull()])
        case errSecItemNotFound:
            call.resolve(["value": NSNull()])
        default:
            fail(call, status)
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let query = query(for: call) else { return }
        guard let value = call.getString("value") else {
            call.reject("value is required")
            return
        }
        SecItemDelete(query as CFDictionary)
        var item = query
        item[kSecValueData as String] = Data(value.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        status == errSecSuccess ? call.resolve() : fail(call, status)
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let query = query(for: call) else { return }
        let status = SecItemDelete(query as CFDictionary)
        status == errSecSuccess || status == errSecItemNotFound ? call.resolve() : fail(call, status)
    }

    private var service: String { Bundle.main.bundleIdentifier ?? "LegacyPlanner" }

    private func query(for call: CAPPluginCall) -> [String: Any]? {
        guard let key = call.getString("key") else {
            call.reject("key is required")
            return nil
        }
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
    }

    private func fail(_ call: CAPPluginCall, _ status: OSStatus) {
        call.reject(SecCopyErrorMessageString(status, nil) as String? ?? "Keychain error", String(status))
    }
}
