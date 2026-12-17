import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    /// Écran opaque posé au-dessus du contenu quand il ne doit pas être visible (CDC §15 et §28).
    private var shield: UIView?
    private var observers: [NSObjectProtocol] = []

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
        startScreenProtection()
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    // L'aperçu du sélecteur d'applications est pris quand la scène devient inactive : on le masque.
    func sceneWillResignActive(_ scene: UIScene) { showShield() }
    func sceneDidBecomeActive(_ scene: UIScene) { if !screenProtectionEnabled || !isCaptured() { hideShield() } }

    func sceneDidDisconnect(_ scene: UIScene) {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers.removeAll()
    }

    // MARK: - Protection anti-capture
    // iOS ne permet pas d'empêcher une capture d'écran. L'application :
    //  - masque son contenu pendant un enregistrement, une recopie AirPlay ou un partage d'écran ;
    //  - prévient l'interface web après une capture, qui affiche un rappel à l'utilisateur.

    /// Protection anti-capture active. Pour une vidéo de démonstration, passer temporairement à false.
    private let screenProtectionEnabled = true

    private func startScreenProtection() {
        guard screenProtectionEnabled else { return }
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: UIScreen.capturedDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
            self?.captureChanged()
        })
        observers.append(center.addObserver(forName: UIApplication.userDidTakeScreenshotNotification, object: nil, queue: .main) { [weak self] _ in
            self?.notifyWeb("adadScreenshot")
        })
        captureChanged()
    }

    private func isCaptured() -> Bool { window?.windowScene?.screen.isCaptured ?? false }

    private func captureChanged() {
        if isCaptured() {
            showShield()
            notifyWeb("adadScreenRecording")
        } else if UIApplication.shared.applicationState == .active {
            hideShield()
        }
    }

    private func notifyWeb(_ event: String) {
        (window?.rootViewController as? CAPBridgeViewController)?.bridge?.triggerWindowJSEvent(eventName: event)
    }

    private func showShield() {
        guard let window, shield == nil else { return }
        let view = UIView(frame: window.bounds)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.backgroundColor = UIColor(red: 0.965, green: 0.961, blue: 0.945, alpha: 1) // --ak-bg
        let label = UILabel()
        label.text = "عدد الكاملة"
        label.font = .systemFont(ofSize: 34, weight: .semibold)
        label.textColor = UIColor(red: 0.114, green: 0.129, blue: 0.188, alpha: 1) // --ak-primary
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
                                     label.centerYAnchor.constraint(equalTo: view.centerYAnchor)])
        window.addSubview(view)
        shield = view
    }

    private func hideShield() {
        shield?.removeFromSuperview()
        shield = nil
    }
}
