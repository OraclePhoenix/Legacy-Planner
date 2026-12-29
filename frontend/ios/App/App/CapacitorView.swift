import Capacitor
import SwiftUI

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MainViewController()
    }

    func updateUIViewController(_ controller: CAPBridgeViewController, context: Context) {}
}
