import Capacitor
import UIKit

/// Hosts the shared app. Every screen comes from `frontend/src`; this only adds
/// what a web page can't do by itself on iOS.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(KeychainPlugin())
        // Match the theme while the first screen loads, so there is no white flash.
        let background = UIColor(named: "Background")
        view.backgroundColor = background
        webView?.isOpaque = false
        webView?.backgroundColor = background
        webView?.scrollView.backgroundColor = background
    }
}
