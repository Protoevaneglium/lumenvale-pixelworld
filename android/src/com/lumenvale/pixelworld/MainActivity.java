package com.lumenvale.pixelworld;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.content.pm.ActivityInfo;
import android.content.res.AssetManager;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String TAG = "Lumenvale";
    private static final int DEFAULT_PORT = 41739;

    private WebView webView;
    private LocalAssetServer assetServer;
    private PowerManager powerManager;
    private volatile boolean paused;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 60 Hz matches Smooth and evenly divides into both budget targets.
        WindowManager.LayoutParams layout = getWindow().getAttributes();
        layout.preferredRefreshRate = 60f;
        getWindow().setAttributes(layout);
        powerManager = getSystemService(PowerManager.class);

        // Start tiny loopback server so ES modules + persistent IndexedDB share a stable origin
        assetServer = new LocalAssetServer(getAssets(), DEFAULT_PORT);
        int port = assetServer.start();

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF1A243D);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        webView.setWebViewClient(new WebViewClient());
        webView.addJavascriptInterface(new NativeBridge(), "LumenvaleNative");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage msg) {
                Log.d(TAG, msg.message() + " (" + msg.sourceId() + ":" + msg.lineNumber() + ")");
                return true;
            }
        });

        setContentView(webView);
        applyImmersiveMode();
        webView.requestFocus();
        webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
    }

    private void applyImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } else {
            @SuppressWarnings("deprecation")
            int flags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            getWindow().getDecorView().setSystemUiVisibility(flags);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveMode();
            if (webView != null) webView.requestFocus();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        paused = false;
        if (webView != null) {
            webView.onResume();
            webView.evaluateJavascript("window.dispatchEvent(new Event('lumenvale-resume'))", null);
            webView.requestFocus();
        }
    }

    @Override
    protected void onPause() {
        paused = true;
        if (webView != null) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('lumenvale-pause'))", null);
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (assetServer != null) assetServer.stop();
        if (webView != null) webView.destroy();
        super.onDestroy();
    }

    // Native JS Bridge exposed as window.LumenvaleNative inside the Android APK WebView
    private class NativeBridge {
        private long nextForecast;
        private int forecast;

        @JavascriptInterface
        public String getDeviceTier() {
            // Keep hardware details inside the app. This is just a first-run
            // suggestion and the player can override it in Graphics.
            String model = Build.MODEL;
            if (model.startsWith("SM-S921") || model.startsWith("SM-S926")
                    || model.startsWith("SM-S928")) return "flagship";
            ActivityManager manager = getSystemService(ActivityManager.class);
            if (manager == null) return "mid";
            ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
            manager.getMemoryInfo(memory);
            long mib = memory.totalMem / (1024 * 1024);
            if (manager.isLowRamDevice() || (mib > 0 && mib <= 4096)) return "budget";
            return mib >= 10240 ? "flagship" : "mid";
        }

        @JavascriptInterface
        public boolean isPaused() {
            return paused;
        }

        @JavascriptInterface
        public boolean isPowerSaveMode() {
            return powerManager != null && powerManager.isPowerSaveMode();
        }

        @JavascriptInterface
        public int getThermalStatus() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || powerManager == null) return 0;
            int status = powerManager.getCurrentThermalStatus();
            // Check a ten-second forecast where supported. Android rate-limits
            // this call. NaN means unavailable, so rely on current status.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                long now = SystemClock.elapsedRealtime();
                if (now >= nextForecast) {
                    nextForecast = now + 12000;
                    float heat = powerManager.getThermalHeadroom(10);
                    forecast = heat >= 0.85f ? 2 : heat >= 0.70f ? 1 : 0;
                }
            }
            return Math.max(status, forecast);
        }

        @JavascriptInterface
        public void setOrientation(final String mode) {
            runOnUiThread(() -> {
                if ("landscape".equalsIgnoreCase(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                } else if ("portrait".equalsIgnoreCase(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
                }
                applyImmersiveMode();
            });
        }

        @JavascriptInterface
        public boolean isAndroidApp() {
            return true;
        }
    }

    // Minimal 127.0.0.1 HTTP server serving bundled Vite dist from assets/web/
    private static class LocalAssetServer {
        private final AssetManager assets;
        private final int preferredPort;
        private ServerSocket serverSocket;
        private volatile boolean running;

        LocalAssetServer(AssetManager assets, int preferredPort) {
            this.assets = assets;
            this.preferredPort = preferredPort;
        }

        int start() {
            try {
                try {
                    serverSocket = new ServerSocket(preferredPort, 16, InetAddress.getByName("127.0.0.1"));
                } catch (IOException busy) {
                    serverSocket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
                }
                running = true;
                int actualPort = serverSocket.getLocalPort();
                Thread t = new Thread(() -> {
                    while (running) {
                        try {
                            Socket client = serverSocket.accept();
                            new Thread(() -> handleClient(client), "LumenvaleReq").start();
                        } catch (IOException ignored) {
                            break;
                        }
                    }
                }, "LumenvaleAssetServer");
                t.setDaemon(true);
                t.start();
                return actualPort;
            } catch (IOException e) {
                Log.e(TAG, "Failed to start local asset server", e);
                return preferredPort;
            }
        }

        void stop() {
            running = false;
            if (serverSocket != null) {
                try {
                    serverSocket.close();
                } catch (IOException ignored) {
                }
            }
        }

        private void handleClient(Socket socket) {
            try (Socket s = socket;
                 BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
                 OutputStream out = s.getOutputStream()) {

                String reqLine = in.readLine();
                if (reqLine == null || reqLine.isEmpty()) return;

                String[] parts = reqLine.split(" ");
                String rawPath = parts.length > 1 ? parts[1] : "/index.html";
                int qIdx = rawPath.indexOf('?');
                if (qIdx >= 0) rawPath = rawPath.substring(0, qIdx);
                if (rawPath.equals("/") || rawPath.isEmpty()) rawPath = "/index.html";
                if (rawPath.contains("..")) {
                    send404(out);
                    return;
                }

                String assetPath = "web" + rawPath;
                byte[] body = readAsset(assetPath);
                if (body == null) {
                    send404(out);
                    return;
                }

                String mime = guessMime(rawPath);
                String header = "HTTP/1.1 200 OK\r\n"
                        + "Content-Type: " + mime + "\r\n"
                        + "Content-Length: " + body.length + "\r\n"
                        + "Cache-Control: no-cache\r\n"
                        + "Connection: close\r\n\r\n";
                out.write(header.getBytes(StandardCharsets.UTF_8));
                out.write(body);
                out.flush();
            } catch (IOException ignored) {
            }
        }

        private byte[] readAsset(String path) {
            try (InputStream is = assets.open(path);
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) != -1) {
                    bos.write(buf, 0, n);
                }
                return bos.toByteArray();
            } catch (IOException e) {
                return null;
            }
        }

        private void send404(OutputStream out) throws IOException {
            byte[] msg = "Not Found".getBytes(StandardCharsets.UTF_8);
            String hdr = "HTTP/1.1 404 Not Found\r\nContent-Length: " + msg.length + "\r\nConnection: close\r\n\r\n";
            out.write(hdr.getBytes(StandardCharsets.UTF_8));
            out.write(msg);
            out.flush();
        }

        private String guessMime(String path) {
            if (path.endsWith(".html")) return "text/html; charset=utf-8";
            if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript; charset=utf-8";
            if (path.endsWith(".css")) return "text/css; charset=utf-8";
            if (path.endsWith(".json")) return "application/json; charset=utf-8";
            if (path.endsWith(".png")) return "image/png";
            if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
            if (path.endsWith(".svg")) return "image/svg+xml";
            if (path.endsWith(".wasm")) return "application/wasm";
            return "application/octet-stream";
        }
    }
}
