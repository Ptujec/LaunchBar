#!/usr/bin/env swift

/* 
Recent Calls Action Script for LaunchBar
by Christian Bender (@ptujec)
2026-12-01

Documentation:
- https://developer.obdev.at/resources/documentation/launchbar-developer-documentation

Copyright see: https://github.com/Ptujec/LaunchBar/blob/master/LICENSE
*/

import AppKit
import Foundation
import Contacts
import SQLite3

// MARK: - Environment

struct Environment {
    static let info = ProcessInfo.processInfo.environment
    static let supportPath = info["LB_SUPPORT_PATH"] ?? ""
    static let actionPath = info["LB_ACTION_PATH"] ?? ""
    static let isCommandKeyPressed = info["LB_OPTION_COMMAND_KEY"] == "1"
}

// MARK: - Localization

struct LocalizedStrings {
    private static let lang = Locale.preferredLanguages[0].components(separatedBy: "-")[0]

    static let contactAccessDenied = lang == "de"
        ? "Kontaktzugriff verweigert!"
        : "Contact Access Denied"
    static let contactAccessRequired = lang == "de"
        ? "Kontaktzugriff erforderlich!"
        : "Contact Access Required"
    static let contactAccessSubtitle = lang == "de"
        ? "Systemeinstellungen → Datenschutz & Sicherheit → Kontakte\n(Klicken zum Öffnen!)"
        : "System Settings → Privacy & Security → Contacts\n(Click to open!)"
    static let databaseAccessTitle = lang == "de"
        ? "Anrufliste nicht lesbar"
        : "Call History Not Readable"
    static let databaseAccessSubtitle = lang == "de"
        ? "Systemeinstellungen → Datenschutz & Sicherheit → Vollzugriff (LaunchBar erlauben)\n(Klicken zum Öffnen!)"
        : "System Settings → Privacy & Security → Full Disk Access (allow LaunchBar)\n(Click to open!)"
    static let outgoing = lang == "de" ? "Ausgehend" : "Outgoing"
    static let incoming = lang == "de" ? "Eingehend" : "Incoming"
    static let missed = lang == "de" ? "Verpasst" : "Missed"
    static let faceTimeAudio = lang == "de" ? "FaceTime-Audio" : "FaceTime Audio"
    static let faceTimeVideo = lang == "de" ? "FaceTime-Video" : "FaceTime Video"
}

// MARK: - AppleScript Helpers

func executeAppleScript(_ source: String) {
    if let scriptObject = NSAppleScript(source: source) {
        var error: NSDictionary?
        scriptObject.executeAndReturnError(&error)
    }
}

func showLaunchBarNotification(title: String, message: String, callbackURL: String? = nil) {
    var script = """
    tell application "LaunchBar"
        display in notification center "\(message)" with title "\(title)"
    """

    if let url = callbackURL {
        script += " callback URL \"\(url)\""
    }

    script += "\nend tell"
    executeAppleScript(script)
}

// MARK: - Output

func outputItems(_ items: [[String: Any]]) {
    if let data = try? JSONSerialization.data(withJSONObject: items),
       let json = String(data: data, encoding: .utf8) {
        print(json)
    }
}

func getActionName() -> String {
    let actionPath = ProcessInfo.processInfo.environment["LB_ACTION_PATH"] ?? ""
    return FileManager.default.fileExists(atPath: "\(actionPath)/Contents/Scripts/default")
        ? "default" : "default.swift"
}

// MARK: - Action Icon

// Keeps the action's bundle icon in sync with Phone.app.
struct ActionIcon {
    private static let phoneBundleID = "com.apple.mobilephone"
    private static let iconSize = 64
    private static let stampFile: URL? = Environment.supportPath.isEmpty
        ? nil
        : URL(fileURLWithPath: "\(Environment.supportPath)/phone_icon_stamp.txt")

    static func refreshIfPhoneUpdated() {
        guard let phoneURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: phoneBundleID),
              let phoneBundle = Bundle(url: phoneURL),
              let iconURL = bundleIconURL()
        else { return }

        let stamp = phoneStamp(appURL: phoneURL, bundle: phoneBundle)
        guard stamp != cachedStamp() || !FileManager.default.fileExists(atPath: iconURL.path) else { return }

        guard let png = renderIcon(from: phoneURL) else {
            NSLog("Recent Calls: failed to render Phone icon")
            return
        }
        do {
            try png.write(to: iconURL, options: .atomic)
            if let file = stampFile {
                try stamp.write(to: file, atomically: true, encoding: .utf8)
            }
        } catch {
            NSLog("Recent Calls: failed to update action icon: \(error)")
        }
    }

    private static func bundleIconURL() -> URL? {
        guard !Environment.actionPath.isEmpty,
              let iconName = Bundle(path: Environment.actionPath)?.object(forInfoDictionaryKey: "CFBundleIconFile") as? String
        else { return nil }
        return URL(fileURLWithPath: Environment.actionPath)
            .appendingPathComponent("Contents/Resources/\(iconName)")
    }

    // Changes with every Phone update, so a mismatch means the cached icon is outdated.
    private static func phoneStamp(appURL: URL, bundle: Bundle) -> String {
        let version = bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let build = bundle.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        let assets = appURL.appendingPathComponent("Contents/Resources/Assets.car").path
        let attributes = try? FileManager.default.attributesOfItem(atPath: assets)
        let modified = (attributes?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
        return "\(version) \(build) \(Int(modified)) \(iconSize)"
    }

    private static func cachedStamp() -> String? {
        guard let file = stampFile else { return nil }
        return try? String(contentsOf: file, encoding: .utf8)
    }

    // NSWorkspace composes the icon from the app's Assets.car, the same source Finder uses.
    private static func renderIcon(from appURL: URL) -> Data? {
        let size = iconSize
        let icon = NSWorkspace.shared.icon(forFile: appURL.path)
        guard let rep = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
        ), let context = NSGraphicsContext(bitmapImageRep: rep) else { return nil }

        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = context
        icon.draw(in: NSRect(x: 0, y: 0, width: size, height: size), from: .zero, operation: .copy, fraction: 1)
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using: .png, properties: [:])
    }
}

// MARK: - Contact Lookup

final class ContactLookup {
    private struct CacheData: Codable {
        let timestamp: Date
        let index: [String: String]
    }

    private static let cacheExpirationInterval: TimeInterval = 7 * 24 * 60 * 60
    private static let cacheFile: URL? = Environment.supportPath.isEmpty
        ? nil
        : URL(fileURLWithPath: "\(Environment.supportPath)/contacts_index_cache.json")

    private let store = CNContactStore()
    private var loadedIndex: [String: String]? // normalized phone/email -> display name
    private let keys: [CNKeyDescriptor] = [
        CNContactFormatter.descriptorForRequiredKeys(for: .fullName),
        CNContactOrganizationNameKey as CNKeyDescriptor,
        CNContactNicknameKey as CNKeyDescriptor,
        CNContactTypeKey as CNKeyDescriptor,
        CNContactPhoneNumbersKey as CNKeyDescriptor,
        CNContactEmailAddressesKey as CNKeyDescriptor
    ]

    func requestAccess() async throws -> Bool {
        switch CNContactStore.authorizationStatus(for: .contacts) {
        case .authorized:
            return true
        case .notDetermined:
            return try await store.requestAccess(for: .contacts)
        default:
            return false
        }
    }

    func name(for address: String) -> String? {
        let index = contactIndex()
        let key = normalize(address)
        if let name = index[key] { return name }

        // Local numbers lack the country code, so match the national part (without trunk "0") as a suffix.
        guard !key.contains("@"), !key.hasPrefix("00") else { return nil }
        let national = key.hasPrefix("0") ? String(key.dropFirst()) : key
        guard national.count >= 7 else { return nil }
        return index.first { entry in
            !entry.key.contains("@") && entry.key.count > national.count && entry.key.hasSuffix(national)
        }?.value
    }

    init() {
        if Environment.isCommandKeyPressed, let file = Self.cacheFile {
            try? FileManager.default.removeItem(at: file)
        }
    }

    private func contactIndex() -> [String: String] {
        if let index = loadedIndex { return index }
        if let cached = readCache() {
            loadedIndex = cached
            return cached
        }

        var index: [String: String] = [:]
        try? store.enumerateContacts(with: CNContactFetchRequest(keysToFetch: keys)) { contact, _ in
            let name = displayName(for: contact)
            guard !name.isEmpty else { return }
            let values = contact.phoneNumbers.map { $0.value.stringValue } + contact.emailAddresses.map { $0.value as String }
            for value in values {
                let key = normalize(value)
                if index[key] == nil { index[key] = name }
            }
        }

        loadedIndex = index
        // An empty index usually means no contact access, so it is not cached.
        if !index.isEmpty { writeCache(index) }
        return index
    }

    private func readCache() -> [String: String]? {
        guard let file = Self.cacheFile,
              let data = try? Data(contentsOf: file),
              let cache = try? JSONDecoder().decode(CacheData.self, from: data),
              Date().timeIntervalSince(cache.timestamp) < Self.cacheExpirationInterval
        else { return nil }
        return cache.index
    }

    private func writeCache(_ index: [String: String]) {
        guard let file = Self.cacheFile else { return }
        do {
            let data = try JSONEncoder().encode(CacheData(timestamp: Date(), index: index))
            try data.write(to: file, options: .atomic)
        } catch {
            NSLog("Recent Calls: failed to write contact cache: \(error)")
        }
    }

    private func normalize(_ value: String) -> String {
        value.contains("@") ? value.lowercased() : value.filter { $0.isASCII && $0.isNumber }
    }

    private func displayName(for contact: CNContact) -> String {
        let name = CNContactFormatter.string(from: contact, style: .fullName) ?? ""
        let organization = contact.organizationName
        let nickname = contact.nickname

        if contact.contactType == .organization, !organization.isEmpty {
            return name.isEmpty ? organization : "\(organization) (\(name))"
        }
        if !nickname.isEmpty {
            return name.isEmpty ? nickname : "\(nickname) (\(name))"
        }
        return name.isEmpty ? organization : name
    }
}

// MARK: - Call History Database

struct RecentCall {
    let address: String
    let storedName: String
    let date: Date
    let duration: Double
    let isOutgoing: Bool
    let isAnswered: Bool
    let callType: Int

    var isMissed: Bool { !isOutgoing && !isAnswered }
}

final class CallHistoryDatabase {
    private var db: OpaquePointer?

    enum DatabaseError: Error {
        case failedToOpenDatabase
        case queryFailed
    }

    init(path: String) throws {
        if sqlite3_open(path, &db) != SQLITE_OK {
            throw DatabaseError.failedToOpenDatabase
        }
    }

    deinit {
        sqlite3_close(db)
    }

    func fetchRecentCalls(limit: Int = 20) throws -> [RecentCall] {
        // ZDATE is seconds since 2001-01-01 (Core Data reference date)
        let query = """
        SELECT ZADDRESS, ZDATE, ZDURATION, ZORIGINATED, ZANSWERED, ZCALLTYPE, ZNAME
        FROM ZCALLRECORD
        WHERE ZADDRESS IS NOT NULL
        ORDER BY ZDATE DESC
        LIMIT \(limit)
        """

        var statement: OpaquePointer?
        defer { sqlite3_finalize(statement) }

        guard sqlite3_prepare_v2(db, query, -1, &statement, nil) == SQLITE_OK else {
            throw DatabaseError.queryFailed
        }

        var calls: [RecentCall] = []

        while sqlite3_step(statement) == SQLITE_ROW {
            let address = sqlite3_column_text(statement, 0).map { String(cString: $0) } ?? ""
            let storedName = sqlite3_column_text(statement, 6).map { String(cString: $0) } ?? ""

            calls.append(RecentCall(
                address: address,
                storedName: storedName,
                date: Date(timeIntervalSinceReferenceDate: sqlite3_column_double(statement, 1)),
                duration: sqlite3_column_double(statement, 2),
                isOutgoing: sqlite3_column_int(statement, 3) != 0,
                isAnswered: sqlite3_column_int(statement, 4) != 0,
                callType: Int(sqlite3_column_int(statement, 5))
            ))
        }

        return calls
    }
}

// MARK: - Grouping

struct CallGroup {
    var calls: [RecentCall] // newest first
    var latest: RecentCall { calls[0] }
    var oldest: RecentCall { calls[calls.count - 1] }
    var count: Int { calls.count }
}

// Input is sorted newest first; a group breaks when the number or direction changes,
// or when the calls are on different days and more than 90 minutes apart.
func groupConsecutive(_ calls: [RecentCall], limit: Int = 20) -> [CallGroup] {
    var groups: [CallGroup] = []
    let calendar = Calendar.current
    for call in calls {
        if let last = groups.last,
           last.latest.address == call.address,
           last.latest.isOutgoing == call.isOutgoing,
           last.latest.isMissed == call.isMissed,
           (calendar.isDate(last.oldest.date, inSameDayAs: call.date)
            || last.oldest.date.timeIntervalSince(call.date) < 90 * 60) {
            groups[groups.count - 1].calls.append(call)
        } else {
            groups.append(CallGroup(calls: [call]))
        }
    }
    return Array(groups.prefix(limit))
}

// MARK: - Main Action

struct CallsAction {
    private static let timeFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateStyle = .none
        formatter.timeStyle = .short
        return formatter
    }()

    private static let dateFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateStyle = .short
        formatter.timeStyle = .none
        formatter.doesRelativeDateFormatting = true
        return formatter
    }()

    private static func formatDate(_ date: Date) -> String {
        let calendar = Calendar.current
        if calendar.isDateInToday(date) {
            return timeFormatter.string(from: date)
        }
        if calendar.isDateInYesterday(date) {
            return formatDateTime(date)
        }
        return dateFormatter.string(from: date)
    }

    private static func formatDateTime(_ date: Date) -> String {
        "\(dateFormatter.string(from: date)) · \(timeFormatter.string(from: date))"
    }

    private static func formatDuration(_ seconds: Double) -> String {
        let total = Int(seconds.rounded())
        let hours = total / 3600
        let minutes = (total % 3600) / 60
        let secs = total % 60
        return hours > 0
            ? String(format: "%ld:%02ld:%02ld", hours, minutes, secs)
            : String(format: "%ld:%02ld", minutes, secs)
    }

    // Maps a national number like "040156540" to a stored international one like "+38640156540".
    private static func dialNumber(for address: String, internationalAddresses: [String]) -> String {
        let digits = address.filter { $0.isASCII && $0.isNumber }
        guard digits.hasPrefix("0"), !digits.hasPrefix("00") else { return address }
        let national = digits.dropFirst()
        let match = internationalAddresses.first { candidate in
            let candidateDigits = candidate.filter { $0.isASCII && $0.isNumber }
            return candidateDigits.hasSuffix(national) && candidateDigits.count > national.count
        }
        return match ?? address
    }

    private static func makeItem(for group: CallGroup, contacts: ContactLookup, internationalAddresses: [String]) -> [String: Any] {
        let title = contacts.name(for: group.latest.address)
            ?? (group.latest.storedName.isEmpty ? group.latest.address : group.latest.storedName)

        var item = makeCallItem(for: group.latest, title: title, count: group.count, internationalAddresses: internationalAddresses)
        if group.count > 1 {
            item["children"] = group.calls.map { call -> [String: Any] in
                var child = makeCallItem(for: call, title: title, count: 1, internationalAddresses: internationalAddresses)
                child["label"] = formatDateTime(call.date)
                return child
            }
        }
        return item
    }

    private static func makeCallItem(for call: RecentCall, title: String, count: Int, internationalAddresses: [String]) -> [String: Any] {
        let isFaceTime = call.callType == 8 || call.callType == 16
        let isVideo = call.callType == 16
        let isMissed = !call.isOutgoing && !call.isAnswered

        let direction = call.isOutgoing
            ? LocalizedStrings.outgoing
            : (isMissed ? LocalizedStrings.missed : LocalizedStrings.incoming)

        var subtitleParts = [count > 1 ? "\(direction) (\(count))" : direction]
        if isFaceTime {
            subtitleParts.append(isVideo ? LocalizedStrings.faceTimeVideo : LocalizedStrings.faceTimeAudio)
        }
        if call.isAnswered && call.duration > 0 {
            subtitleParts.append(formatDuration(call.duration))
        }

        let icon = isMissed
            ? "arrow.down.left.Red.png"
            : (call.isOutgoing ? "arrow.up.right.Template.png" : "arrow.down.left.Template.png")

        let service: String
        switch call.callType {
        case 16: service = "facetime"
        case 8: service = "facetime-audio"
        default: service = "tel"
        }

        return [
            "title": title,
            "subtitle": subtitleParts.joined(separator: " · "),
            "alwaysShowsSubtitle": true,
            "label": formatDate(call.date),
            "icon": icon,
            "action": getActionName(),
            "actionArgument": CallRequest.argument(
                number: dialNumber(for: call.address, internationalAddresses: internationalAddresses),
                service: service
            ),
            "actionRunsInBackground": true,
        ]
    }

    static func run() async throws {
        ActionIcon.refreshIfPhoneUpdated()

        let dbPath = NSString(string: "~/Library/Application Support/CallHistoryDB/CallHistory.storedata").expandingTildeInPath

        let calls: [RecentCall]
        do {
            calls = try CallHistoryDatabase(path: dbPath).fetchRecentCalls(limit: 500)
        } catch {
            NSLog("Recent Calls: failed to read call history: \(error)")
            outputItems([[
                "title": LocalizedStrings.databaseAccessTitle,
                "subtitle": LocalizedStrings.databaseAccessSubtitle,
                "alwaysShowsSubtitle": true,
                "icon": "symbol:exclamationmark.triangle",
                "url": "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles",
            ]])
            return
        }

        let groups = groupConsecutive(calls)
        let internationalAddresses = calls.map(\.address).filter { $0.hasPrefix("+") }
        let contacts = ContactLookup()
        let hasContactAccess = (try? await contacts.requestAccess()) ?? false
        if !hasContactAccess {
            showLaunchBarNotification(
                title: LocalizedStrings.contactAccessRequired,
                message: LocalizedStrings.contactAccessSubtitle,
                callbackURL: "x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts"
            )
        }

        outputItems(groups.map { makeItem(for: $0, contacts: contacts, internationalAddresses: internationalAddresses) })
    }
}

// MARK: - Placing Calls

struct CallRequest {
    let number: String
    let service: String

    init?(argument: String) {
        guard let data = argument.data(using: .utf8),
              let dict = try? JSONSerialization.jsonObject(with: data) as? [String: String],
              dict["type"] == "call",
              let number = dict["number"],
              let service = dict["service"]
        else { return nil }
        self.number = number
        self.service = service
    }

    static func argument(number: String, service: String) -> String {
        let dict = ["type": "call", "number": number, "service": service]
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let json = String(data: data, encoding: .utf8)
        else { return "" }
        return json
    }
}

struct CallPlacer {
    private static let clickCallButtonScript = #"""
    tell application "System Events"
        click button 1 of group 1 of group 1 of group 1 of group 1 of group 1 of group 1 of group 1 of group 1 of scroll area 1 of group 1 of group 1 of window "Notification Center" of application process "NotificationCenter"
    end tell
    """#

    static func placeCall(_ request: CallRequest) async throws {
        let number = request.number.replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
        let prefix = request.service == "tel" ? "tel://" : "\(request.service):"
        guard let url = URL(string: prefix + number) else { return }

        executeAppleScript("tell application \"LaunchBar\" to hide")
        NSWorkspace.shared.open(url)

        try await Task.sleep(for: .seconds(3))
        executeAppleScript(clickCallButtonScript)
    }
}

// MARK: - Script Execution

let semaphore = DispatchSemaphore(value: 0)
let arguments = Array(CommandLine.arguments.dropFirst())

Task {
    do {
        if let first = arguments.first, let request = CallRequest(argument: first) {
            try await CallPlacer.placeCall(request)
        } else {
            try await CallsAction.run()
        }
    } catch {
        NSLog("Recent Calls: \(error.localizedDescription)")
    }
    semaphore.signal()
}

semaphore.wait()
 