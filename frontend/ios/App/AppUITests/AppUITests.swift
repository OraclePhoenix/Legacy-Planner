import XCTest

/// Runs the real app in the simulator against a real server. The browser tests
/// cover every screen; this covers what only the iOS app has: launching, the
/// Keychain, reaching the server from inside the app, and the tab bar.
///
/// Set TEST_RUNNER_EMAIL and TEST_RUNNER_PASSWORD (from tools/demo-data.mjs),
/// and TEST_RUNNER_SHOTS to a folder to also save screenshots there.
final class AppUITests: XCTestCase {
    private let env = ProcessInfo.processInfo.environment
    private let app = XCUIApplication()
    private var lastShot = Data()

    override func setUp() {
        continueAfterFailure = false
    }

    func testSignInMoveAroundAndStaySignedIn() throws {
        let email = try XCTUnwrap(env["EMAIL"], "Set TEST_RUNNER_EMAIL")
        let password = try XCTUnwrap(env["PASSWORD"], "Set TEST_RUNNER_PASSWORD")
        app.launch()

        let page = app.webViews.firstMatch
        let emailField = page.textFields["Email"]
        expect(emailField, within: 60, "The sign-in screen didn't load")
        shoot("sign-in")
        type(email, into: emailField)
        type(password + "\n", into: page.secureTextFields["Password"])

        expect(page.staticTexts["Hello, Margaret"], within: 60, "Signing in didn't reach Home")
        dismissPasswordPrompt()
        shoot("home")

        for (tab, title) in [("Checklist", "Legal"), ("People", "Nadia Brandt"), ("Messages", "For the children"), ("Account", "Automatic sending")] {
            page.links[tab].firstMatch.tap()
            expect(anything(showing: title), within: 45, "\(tab) didn't show \(title)")
            shoot(tab.lowercased())
        }

        page.links["Checklist"].firstMatch.tap()
        page.buttons["Add task"].tap()
        expect(page.buttons["Save"], within: 45, "The task sheet didn't open")
        // Everything in the sheet can be reached while typing.
        page.textFields["Task"].tap()
        expect(app.keyboards.firstMatch, within: 45, "The keyboard didn't open")
        expect(app.keyboards.keys.firstMatch, within: 45, "The keyboard has no keys")
        let aboveKeyboard = NSPredicate { [app] _, _ in
            app.webViews.firstMatch.frame.maxY <= app.keyboards.firstMatch.frame.minY + 1
        }
        wait(for: [expectation(for: aboveKeyboard, evaluatedWith: nil)], timeout: 30)
        shoot("add-task")
        let task = page.textFields["Task"]
        task.typeText("Call the notary")
        let typed = expectation(for: NSPredicate(format: "value == %@", "Call the notary"), evaluatedWith: task)
        XCTAssertEqual(XCTWaiter().wait(for: [typed], timeout: 45), .completed, "The task field says \(String(describing: task.value))")
        task.typeText("\n")
        expect(anything(showing: "Call the notary"), within: 45, "The new task wasn't saved")

        // The token is in the Keychain, so closing the app doesn't sign anyone out.
        app.terminate()
        app.launch()
        expect(page.staticTexts["Hello, Margaret"], within: 60, "Reopening the app signed the person out")
    }

    /// Rows that open something are buttons, so their text is part of the button's label.
    private func anything(showing text: String) -> XCUIElement {
        app.webViews.firstMatch.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// Waits for something to appear. If it doesn't, says what was on screen instead.
    private func expect(_ element: XCUIElement, within timeout: TimeInterval, _ message: String) {
        guard !element.waitForExistence(timeout: timeout) else { return }
        lastShot = Data() // Whatever is showing now is the picture we want.
        shoot("failure")
        let page = app.webViews.firstMatch
        let seen = [page.staticTexts, page.buttons].flatMap { $0.allElementsBoundByIndex.map(\.label) }.joined(separator: " | ")
        XCTFail("\(message). On screen: \(seen)")
    }

    private func type(_ text: String, into field: XCUIElement) {
        field.tap()
        expect(app.keyboards.firstMatch, within: 45, "The keyboard didn't open")
        field.typeText(text)
    }

    private func dismissPasswordPrompt() {
        for owner in [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
            let notNow = owner.buttons["Not Now"]
            if notNow.waitForExistence(timeout: 3) { notNow.tap() }
        }
    }

    private func shoot(_ name: String) {
        // Let sheets and page changes settle. A slow Mac can redraw well after the page has changed.
        var shot: XCUIScreenshot
        let deadline = Date(timeIntervalSinceNow: 30)
        repeat {
            Thread.sleep(forTimeInterval: 1)
            shot = XCUIScreen.main.screenshot()
        } while shot.pngRepresentation == lastShot && Date() < deadline
        XCTAssertNotEqual(shot.pngRepresentation, lastShot, "The screen didn't change for \(name)")
        lastShot = shot.pngRepresentation
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let folder = env["SHOTS"] {
            XCTAssertNoThrow(try shot.pngRepresentation.write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png")))
        }
    }
}
