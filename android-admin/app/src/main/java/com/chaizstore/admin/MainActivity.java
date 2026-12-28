package com.chaizstore.admin;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

public class MainActivity extends Activity {

    private static final String PREFS_NAME = "chaiz_admin_prefs";
    private static final String KEY_PORTAL_URL = "portal_url";
    private static final String NOTIF_CHANNEL_ID = "chaiz_admin_alerts";
    private static final int ALERT_NOTIF_ID = 7001;
    private static final int FILE_CHOOSER_REQ = 4201;
    private static final int NOTIF_PERM_REQ = 4202;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean isInternalScreen = false;
    private long lastBackPressMs = 0L;
    private int lastBadgeCount = 0;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= 21) {
            getWindow().setStatusBarColor(Color.parseColor("#070b14"));
            getWindow().setNavigationBarColor(Color.parseColor("#070b14"));
        }

        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIF_PERM_REQ);
            }
        }
        ensureNotificationChannel();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#070b14"));
        setContentView(webView);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setLoadWithOverviewMode(true);
        ws.setUseWideViewPort(true);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= 21) {
            cm.setAcceptThirdPartyCookies(webView, true);
        }

        webView.addJavascriptInterface(new ChaizAdminBridge(), "ChaizAdminNative");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams fileChooserParams) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQ);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "Gagal membuka pemilih file.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                try {
                    if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                        req.setMimeType(mimetype);
                        String cookie = CookieManager.getInstance().getCookie(url);
                        if (cookie != null) {
                            req.addRequestHeader("Cookie", cookie);
                        }
                        req.addRequestHeader("User-Agent", userAgent);
                        req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                        req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                        DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                        if (dm != null) {
                            dm.enqueue(req);
                            Toast.makeText(MainActivity.this, "Mengunduh " + filename + "...", Toast.LENGTH_SHORT).show();
                            return;
                        }
                    }
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    startActivity(i);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Tidak bisa mengunduh file ini.", Toast.LENGTH_SHORT).show();
                }
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (Build.VERSION.SDK_INT >= 21 && request != null && request.getUrl() != null) {
                    return handleNavigationUri(request.getUrl());
                }
                return false;
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null) {
                    return handleNavigationUri(Uri.parse(url));
                }
                return false;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (Build.VERSION.SDK_INT >= 23 && request != null && request.isForMainFrame() && !isInternalScreen) {
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : getSavedPortalUrl();
                    String desc = (error != null && error.getDescription() != null) ? error.getDescription().toString() : "Koneksi terputus";
                    showErrorScreen(failingUrl, desc);
                }
            }
        });

        String initialUrl = resolveInitialPortalUrl();
        if (initialUrl != null && !initialUrl.isEmpty()) {
            loadPortalUrl(initialUrl);
        } else {
            showSetupScreen("");
        }
    }

    private boolean handleNavigationUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";

        if ("tel".equals(scheme) || "mailto".equals(scheme) || "whatsapp".equals(scheme)) {
            openExternalIntent(uri);
            return true;
        }
        if ("intent".equals(scheme)) {
            try {
                Intent parsed = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                startActivity(parsed);
            } catch (Exception ignored) {}
            return true;
        }
        if ("wa.me".equals(host) || "api.whatsapp.com".equals(host) || "t.me".equals(host)) {
            openExternalIntent(uri);
            return true;
        }
        isInternalScreen = false;
        return false;
    }

    private void openExternalIntent(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "Aplikasi tujuan tidak ditemukan di HP.", Toast.LENGTH_SHORT).show();
        }
    }

    private String getSavedPortalUrl() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        return prefs.getString(KEY_PORTAL_URL, "");
    }

    private void persistPortalUrl(String url) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        prefs.edit().putString(KEY_PORTAL_URL, url).apply();
    }

    private String resolveInitialPortalUrl() {
        String saved = getSavedPortalUrl();
        if (saved != null && !saved.trim().isEmpty()) {
            return normalizeAdminUrl(saved);
        }
        String preset = BuildConfig.ADMIN_PORTAL_URL != null ? BuildConfig.ADMIN_PORTAL_URL.trim() : "";
        if (!preset.isEmpty()) {
            String normalized = normalizeAdminUrl(preset);
            persistPortalUrl(normalized);
            return normalized;
        }
        return "";
    }

    private String readClipboardCandidateUrl() {
        try {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard == null || !clipboard.hasPrimaryClip()) return "";
            ClipData clip = clipboard.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).coerceToText(this);
            if (text == null) return "";
            String raw = text.toString().trim();
            if (raw.startsWith("http://") || raw.startsWith("https://")) {
                return raw;
            }
        } catch (Exception ignored) {}
        return "";
    }

    private String normalizeAdminUrl(String input) {
        String clean = input == null ? "" : input.trim();
        if (clean.isEmpty()) return "";
        if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
            clean = "https://" + clean;
        }
        try {
            Uri parsed = Uri.parse(clean);
            String path = parsed.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                clean = clean.replaceAll("/+$", "") + "/admin";
            }
        } catch (Exception ignored) {}
        return clean;
    }

    private void loadPortalUrl(String url) {
        isInternalScreen = false;
        webView.loadUrl(url);
    }

    private String escapeHtml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }

    private void showSetupScreen(String initialValue) {
        isInternalScreen = true;
        String suggested = (initialValue != null && !initialValue.isEmpty())
                ? initialValue
                : readClipboardCandidateUrl();
        String html = "<!DOCTYPE html><html lang='id'><head>"
                + "<meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>"
                + "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;}"
                + "body{margin:0;min-height:100vh;background:#070b14;color:#f8fafc;display:flex;align-items:center;justify-content:center;padding:20px;}"
                + ".card{width:100%;max-width:420px;background:#0f172a;border:1px solid rgba(16,185,129,0.4);border-radius:20px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.6);}"
                + ".badge{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(16,185,129,.15);border:1px solid rgba(16,185,129,.4);color:#34d399;font-size:11px;font-weight:800;margin-bottom:10px;}"
                + "h1{margin:0 0 8px;font-size:21px;font-weight:800;} p{margin:0 0 18px;font-size:13px;color:#94a3b8;line-height:1.5;}"
                + "label{display:block;font-size:12px;font-weight:700;color:#cbd5e1;margin-bottom:6px;}"
                + "input{width:100%;padding:13px 14px;border-radius:12px;border:1px solid #334155;background:#020617;color:#f8fafc;font-size:15px;outline:none;margin-bottom:12px;}"
                + "input:focus{border-color:#10b981;}"
                + "button{width:100%;padding:13px;border-radius:12px;border:none;background:linear-gradient(135deg,#059669,#10b981);color:#fff;font-size:15px;font-weight:800;cursor:pointer;}"
                + ".sub{margin-top:10px;background:#1e293b;color:#e2e8f0;font-size:13px;font-weight:600;}"
                + "</style></head><body><div class='card'>"
                + "<span class='badge'>CHAIZADMIN ANDROID</span>"
                + "<h1>Hubungkan Halaman Admin</h1>"
                + "<p>Masukkan link halaman Admin website Anda sekali ini saja. Selanjutnya aplikasi langsung membuka Portal Admin.</p>"
                + "<label>Alamat Link Website (/admin)</label>"
                + "<input id='u' type='url' placeholder='https://namaweb.vercel.app/admin' value='" + escapeHtml(suggested) + "' />"
                + "<button onclick=\"saveUrl()\">Simpan &amp; Buka Portal Admin</button>"
                + "<button class='sub' onclick=\"pasteClip()\">Tempel Link dari Browser</button>"
                + "</div><script>"
                + "function pasteClip(){if(window.ChaizAdminNative){var c=window.ChaizAdminNative.readClipboard();if(c){document.getElementById('u').value=c;}}}"
                + "function saveUrl(){var v=document.getElementById('u').value.trim();if(!v){alert('Isi link website /admin terlebih dahulu.');return;}if(window.ChaizAdminNative){window.ChaizAdminNative.savePortalUrl(v);}}"
                + "</script></body></html>";
        webView.loadDataWithBaseURL("https://chaizadmin.local/", html, "text/html", "UTF-8", null);
    }

    private void showErrorScreen(String failedUrl, String reason) {
        isInternalScreen = true;
        String html = "<!DOCTYPE html><html lang='id'><head>"
                + "<meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>"
                + "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;}"
                + "body{margin:0;min-height:100vh;background:#070b14;color:#f8fafc;display:flex;align-items:center;justify-content:center;padding:20px;text-align:center;}"
                + ".card{width:100%;max-width:400px;background:#0f172a;border:1px solid rgba(239,68,68,0.4);border-radius:18px;padding:24px;}"
                + "h2{margin:0 0 8px;font-size:19px;} p{font-size:13px;color:#94a3b8;word-break:break-word;margin:0 0 18px;}"
                + "button{width:100%;padding:12px;border-radius:11px;border:none;font-size:14px;font-weight:700;cursor:pointer;margin-top:8px;}"
                + ".primary{background:linear-gradient(135deg,#059669,#10b981);color:#fff;}"
                + ".secondary{background:#1e293b;color:#cbd5e1;}"
                + "</style></head><body><div class='card'>"
                + "<h2>Gagal Memuat Portal Admin</h2>"
                + "<p>Alamat: " + escapeHtml(failedUrl) + "<br/>" + escapeHtml(reason) + "</p>"
                + "<button class='primary' onclick='window.ChaizAdminNative.retryCurrent()'>Coba Muat Ulang</button>"
                + "<button class='secondary' onclick='window.ChaizAdminNative.openSetup()'>Ubah Link Halaman Admin</button>"
                + "</div></body></html>";
        webView.loadDataWithBaseURL("https://chaizadmin.local/", html, "text/html", "UTF-8", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel existing = nm.getNotificationChannel(NOTIF_CHANNEL_ID);
            if (existing != null) return;
            NotificationChannel channel = new NotificationChannel(
                    NOTIF_CHANNEL_ID,
                    "Notifikasi ChaizAdmin",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Notifikasi pesanan, deposit, seller, & chat pelanggan ChaizStore");
            channel.setShowBadge(true);
            channel.enableVibration(true);
            nm.createNotificationChannel(channel);
        } catch (Exception ignored) {}
    }

    private void updateNotificationBadgeCount(int rawCount) {
        int clamped = Math.max(0, Math.min(99999, rawCount));
        lastBadgeCount = clamped;
        if (clamped == 0) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.cancel(ALERT_NOTIF_ID);
                }
            } catch (Exception ignored) {}
        }
    }

    private void postAdminNotification(String title, String body, int badgeCount, String targetTab) {
        try {
            if (Build.VERSION.SDK_INT >= 33 &&
                    checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            ensureNotificationChannel();
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            int safeBadge = Math.max(1, Math.min(99999, badgeCount));
            lastBadgeCount = safeBadge;

            String safeTitle = (title == null || title.trim().isEmpty()) ? "ChaizAdmin Portal" : title.trim();
            String safeBody = (body == null || body.trim().isEmpty()) ? "Ada aktivitas baru di portal Admin." : body.trim();

            Intent launchIntent = new Intent(this, MainActivity.class);
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (targetTab != null && !targetTab.trim().isEmpty()) {
                launchIntent.putExtra("targetTab", targetTab.trim());
            }
            int pendingFlags = Build.VERSION.SDK_INT >= 23
                    ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent contentIntent = PendingIntent.getActivity(this, 0, launchIntent, pendingFlags);

            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                    ? new Notification.Builder(this, NOTIF_CHANNEL_ID)
                    : new Notification.Builder(this);

            int smallIconRes = getApplicationInfo() != null && getApplicationInfo().icon != 0
                    ? getApplicationInfo().icon
                    : android.R.drawable.ic_dialog_info;

            builder.setContentTitle(safeTitle)
                    .setContentText(safeBody)
                    .setStyle(new Notification.BigTextStyle().bigText(safeBody))
                    .setSmallIcon(smallIconRes)
                    .setNumber(safeBadge)
                    .setAutoCancel(true)
                    .setContentIntent(contentIntent);

            nm.notify(ALERT_NOTIF_ID, builder.build());
        } catch (Exception ignored) {}
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQ) {
            if (filePathCallback != null) {
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (!isInternalScreen && webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 1800L) {
            super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "Tekan kembali sekali lagi untuk keluar", Toast.LENGTH_SHORT).show();
        }
    }

    private class ChaizAdminBridge {
        @JavascriptInterface
        public void savePortalUrl(String rawUrl) {
            if (!isInternalScreen) return;
            final String normalized = normalizeAdminUrl(rawUrl);
            if (!normalized.startsWith("http://") && !normalized.startsWith("https://")) return;
            persistPortalUrl(normalized);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    loadPortalUrl(normalized);
                }
            });
        }

        @JavascriptInterface
        public String readClipboard() {
            if (!isInternalScreen) return "";
            return readClipboardCandidateUrl();
        }

        @JavascriptInterface
        public void retryCurrent() {
            if (!isInternalScreen) return;
            final String saved = resolveInitialPortalUrl();
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (!saved.isEmpty()) {
                        loadPortalUrl(saved);
                    } else {
                        showSetupScreen("");
                    }
                }
            });
        }

        @JavascriptInterface
        public void openSetup() {
            if (!isInternalScreen) return;
            final String saved = getSavedPortalUrl();
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    showSetupScreen(saved);
                }
            });
        }

        @JavascriptInterface
        public void showNotification(final String title, final String body, final int badgeCount, final String targetTab) {
            if (isInternalScreen) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    postAdminNotification(title, body, badgeCount, targetTab);
                }
            });
        }

        @JavascriptInterface
        public void setBadgeCount(final int count) {
            if (isInternalScreen) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    updateNotificationBadgeCount(count);
                }
            });
        }

        @JavascriptInterface
        public int getBadgeCount() {
            return lastBadgeCount;
        }
    }
}
