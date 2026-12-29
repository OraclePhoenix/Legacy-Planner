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

    override func setUp() {
        continueAfterFailure = false
    }

    func testSignInMoveAroundAndStaySignedIn() throws {
        let email = try XCTUnwrap(env["EMAIL"], "Set TEST_RUNNER_EMAIL")
        let password = try XCTUnwrap(env["PASSWORD"], "Set TEST_RUNNER_PASSWORD")
        app.launch()

        let page = app.webViews.firstMatch
        let emailField = page.textFields["Email"]
        XCTAssertTrue(emailField.waitForExistence(timeout: 60), "The sign-in screen didn't load")
        shoot("sign-in")
        type(email, into: emailField)
        type(password + "\n", into: page.secureTextFields["Password"])

        XCTAssertTrue(page.staticTexts["Hello, Margaret"].waitForExistence(timeout: 60), "Signing in didn't reach Home")
        dismissPasswordPrompt()
        shoot("home")

        for (tab, title) in [("Checklist", "Legal"), ("People", "Nadia Brandt"), ("Messages", "For the children"), ("Account", "Automatic sending")] {
            page.links[tab].firstMatch.tap()
            XCTAssertTrue(page.staticTexts[title].firstMatch.waitForExistence(timeout: 20), "\(tab) didn't show \(title)")
            shoot(tab.lowercased())
        }

        page.links["Checklist"].firstMatch.tap()
        page.buttons["Add task"].tap()
        XCTAssertTrue(page.buttons["Save"].waitForExistence(timeout: 20), "The task sheet didn't open")
        shoot("add-task")

        // The token is in the Keychain, so closing the app doesn't sign anyone out.
        app.terminate()
        app.launch()
        XCTAssertTrue(page.staticTexts["Hello, Margaret"].waitForExistence(timeout: 60), "Reopening the app signed the person out")
    }

    private func type(_ text: String, into field: XCUIElement) {
        field.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 20), "The keyboard didn't open")
        field.typeText(text)
    }

    private func dismissPasswordPrompt() {
        for owner in [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
            let notNow = owner.buttons["Not Now"]
            if notNow.waitForExistence(timeout: 3) { notNow.tap() }
        }
    }

    private func shoot(_ name: String) {
        // Let sheets and page changes settle.
        Thread.sleep(forTimeInterval: 1)
        let shot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let folder = env["SHOTS"] {
            XCTAssertNoThrow(try shot.pngRepresentation.write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png")))
        }
    }
}
