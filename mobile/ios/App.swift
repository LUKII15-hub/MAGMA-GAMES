import SwiftUI
import WebKit
@main struct MAGMAGamesApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}
struct ContentView: View {
    @AppStorage("magmaOrigin") private var origin=""
    @State private var draft=""
    @State private var editing=false
    @State private var error=""
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("MAGMA GAMES").font(.headline).foregroundStyle(.white)
                Spacer()
                Button("Server wechseln") { draft=origin; editing=true }
            }.padding().background(Color(red:0.11,green:0.07,blue:0.11))
            if let url=URL(string:origin),url.scheme=="https",!origin.isEmpty { Portal(url:url).id(origin) }
            else { Spacer(); Text("Verbinde dich mit deinem MAGMA-GAMES-Server."); Button("Server einrichten"){ editing=true }; Spacer() }
        }.preferredColorScheme(.dark)
        .sheet(isPresented:$editing) {
            VStack(spacing:18) {
                Text("Server verbinden").font(.title2.bold())
                TextField("https://games.example.org",text:$draft).textInputAutocapitalization(.never).keyboardType(.URL).textFieldStyle(.roundedBorder)
                Button("Verbinden") {
                    let cleaned=draft.trimmingCharacters(in:.whitespacesAndNewlines)
                    if let u=URLComponents(string:cleaned),u.scheme=="https",u.host != nil,u.user==nil,u.password==nil,u.query==nil,u.fragment==nil,(u.path.isEmpty||u.path=="/") {
                        origin=cleaned; editing=false; error=""
                    } else { error="Gültige HTTPS-Adresse erforderlich." }
                }.buttonStyle(.borderedProminent)
                Text(error).foregroundStyle(.red)
            }.padding(30)
        }
    }
}
struct Portal: UIViewRepresentable {
    let url:URL
    func makeCoordinator()->Coordinator { Coordinator(url:url) }
    func makeUIView(context:Context)->WKWebView {
        let config=WKWebViewConfiguration(); config.preferences.javaScriptCanOpenWindowsAutomatically=false
        let w=WKWebView(frame:.zero,configuration:config);w.navigationDelegate=context.coordinator;w.load(URLRequest(url:url));return w
    }
    func updateUIView(_ uiView:WKWebView,context:Context){}
    class Coordinator:NSObject,WKNavigationDelegate {
        let origin:URL
        init(url:URL){ origin=url }
        func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
            guard let u=action.request.url,u.scheme=="https",u.host==origin.host,u.port==origin.port else { decisionHandler(.cancel);return }
            if u.path.hasPrefix("/api/download/") { UIApplication.shared.open(u);decisionHandler(.cancel);return }
            decisionHandler(.allow)
        }
    }
}
