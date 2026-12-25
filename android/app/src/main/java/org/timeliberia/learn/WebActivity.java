package org.timeliberia.learn;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceError;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.URLUtil;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The app: TIME Learning in the app's own web view. The platform sees "TIMELearningApp" in the
 * user agent and shows its app layout (tab bar, no website footer). Links to other sites open in
 * the phone's browser. If the app stopped last time, {@link ProblemActivity} is shown first.
 */
public class WebActivity extends Activity {
  static final String HOST = "learn.timeliberia.org";
  private static final int PICK_FILE = 1;
  private static final int ASK_CAPTURE = 2;
  private static final int ASK_NOTIFICATIONS = 3;
  private static final Map<String, String> PERMISSION_FOR = new HashMap<>();
  static {
    PERMISSION_FOR.put(PermissionRequest.RESOURCE_AUDIO_CAPTURE, Manifest.permission.RECORD_AUDIO);
    PERMISSION_FOR.put(PermissionRequest.RESOURCE_VIDEO_CAPTURE, Manifest.permission.CAMERA);
  }
  // The app while it is in front of the person.
  private static volatile WebActivity inFront;

  private WebView web;
  private ProgressBar loading;
  private ValueCallback<Uri[]> filePicked;
  private PermissionRequest capture;
  private volatile Consumer<String> page;
  private boolean inCall;

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    if (new java.io.File(getFilesDir(), TimeApp.CRASH_FILE).exists()) {
      startActivity(new Intent(this, ProblemActivity.class));
      finish();
      return;
    }
    web = new WebView(this);
    web.setBackgroundColor(Color.parseColor("#F6F7F2"));
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    // Tells the platform it is inside the app, so it shows its app layout (tab bar, no footer).
    settings.setUserAgentString(settings.getUserAgentString() + " TIMELearningApp/" + BuildConfig.VERSION_NAME);

    // A thin loading line along the top, in TIME's green.
    loading = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
    loading.setMax(100);
    loading.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#748B32")));
    loading.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.TRANSPARENT));
    FrameLayout screen = new FrameLayout(this);
    screen.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    FrameLayout.LayoutParams bar = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.round(3 * getResources().getDisplayMetrics().density));
    loading.setIndeterminate(false);
    screen.addView(loading, bar);
    SystemBars.pad(screen, 0);
    CookieManager.getInstance().setAcceptCookie(true);

    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (HOST.equals(url.getHost()) && "https".equals(url.getScheme())) return false;
        openOutside(url);
        return true;
      }

      @Override
      public void onPageStarted(WebView view, String url, Bitmap favicon) {
        // A new page: the last one's line is closed, and any call it had is over.
        page = null;
        inCall(false);
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request.isForMainFrame()) showOffline(view, request.getUrl().toString());
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public void onPermissionRequest(PermissionRequest request) {
        allowCapture(request);
      }

      @Override
      public void onProgressChanged(WebView view, int progress) {
        loading.setProgress(progress);
        loading.setVisibility(progress < 100 ? View.VISIBLE : View.INVISIBLE);
      }

      @Override
      public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (filePicked != null) filePicked.onReceiveValue(null);
        filePicked = callback;
        try {
          startActivityForResult(params.createIntent(), PICK_FILE);
          return true;
        } catch (ActivityNotFoundException e) {
          filePicked = null;
          return false;
        }
      }
    });
    web.setDownloadListener(this::download);
    listen();

    setContentView(screen);
    if (savedInstanceState != null) {
      web.restoreState(savedInstanceState);
    } else {
      open(getIntent());
    }
  }

  /** Opens the line between the platform's pages and the app. Old web views do not have it. */
  private void listen() {
    try {
      if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
      WebViewCompat.addWebMessageListener(web, "TIMEApp", Collections.singleton("https://" + HOST),
          (view, message, origin, isMainFrame, reply) -> {
            if (isMainFrame && message.getData() != null) heard(message.getData(), reply::postMessage);
          });
    } catch (RuntimeException e) {
      android.util.Log.w("TIME", "Calls ring only while the app is open", e);
    }
  }

  /**
   * The platform may use the microphone (voice notes, calls) and the camera (video calls), and
   * nothing else may. The first time, Android asks the person.
   */
  void allowCapture(PermissionRequest request) {
    Uri from = request.getOrigin();
    boolean ours = HOST.equals(from.getHost()) && "https".equals(from.getScheme());
    List<String> missing = new ArrayList<>();
    for (String wants : request.getResources()) {
      String permission = PERMISSION_FOR.get(wants);
      if (permission == null) ours = false;
      else if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) missing.add(permission);
    }
    if (!ours || request.getResources().length == 0) {
      request.deny();
    } else if (missing.isEmpty()) {
      request.grant(request.getResources());
    } else {
      if (capture != null) capture.deny();
      capture = request;
      requestPermissions(missing.toArray(new String[0]), ASK_CAPTURE);
    }
  }

  @Override
  public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
    super.onRequestPermissionsResult(requestCode, permissions, results);
    if (requestCode != ASK_CAPTURE || capture == null) return;
    boolean all = results.length > 0;
    for (int result : results) all = all && result == PackageManager.PERMISSION_GRANTED;
    if (all) capture.grant(capture.getResources());
    else capture.deny();
    capture = null;
    // The microphone was allowed only now, during a call.
    if (inCall) InCallService.start(this);
  }

  /** What the platform's pages tell the app. Only learn.timeliberia.org itself can reach this. */
  void heard(String text, Consumer<String> answer) {
    try {
      JSONObject said = new JSONObject(text);
      switch (said.optString("type")) {
        case "push":
          page = answer;
          askForNotifications();
          Push.register(this, said.getJSONObject("config"), token -> answer.accept("{\"type\":\"token\",\"token\":" + JSONObject.quote(token) + "}"));
          break;
        case "in-call":
          inCall(said.optBoolean("on"));
          break;
        default:
      }
    } catch (JSONException e) {
      // A newer platform may say things this version does not know.
    }
  }

  private void inCall(boolean on) {
    if (on == inCall) return;
    inCall = on;
    if (on) {
      getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      InCallService.start(this);
    } else {
      getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      InCallService.stop(this);
    }
  }

  /** Android 13 and later: asked once, so a call can ring. */
  private void askForNotifications() {
    if (Calls.mayNotify(this) || Push.store(this).getBoolean("asked", false) || capture != null) return;
    Push.store(this).edit().putBoolean("asked", true).apply();
    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFICATIONS);
  }

  /** Tells the platform something while it is in front of the person. False when it is not. */
  static boolean tellShown(String text) {
    WebActivity app = inFront;
    if (app == null || app.page == null) return false;
    app.runOnUiThread(() -> {
      try {
        if (app.page != null) app.page.accept(text);
      } catch (RuntimeException e) {
        // The page has just gone; the next one looks for calls itself.
      }
    });
    return true;
  }

  @Override
  protected void onResume() {
    super.onResume();
    inFront = this;
    Messages.clear(this);
  }

  @Override
  protected void onPause() {
    if (inFront == this) inFront = null;
    super.onPause();
  }

  @Override
  protected void onDestroy() {
    if (inCall) inCall(false);
    if (web != null) web.destroy();
    super.onDestroy();
  }

  /** Shown instead of the browser's error page when the platform cannot be reached. */
  static void showOffline(WebView view, String failedUrl) {
    Uri failed = Uri.parse(failedUrl);
    String retry = HOST.equals(failed.getHost()) && "https".equals(failed.getScheme())
        ? android.text.TextUtils.htmlEncode(failedUrl) : "https://" + HOST + "/dashboard";
    String page = "<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'>"
        + "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F7F2;"
        + "font-family:sans-serif;color:#142019;text-align:center}main{padding:32px}"
        + "h1{font-size:1.35rem;margin:16px 0 8px}p{color:#5A685F;line-height:1.5;margin:0 0 24px}"
        + ".dot{width:72px;height:72px;border-radius:50%;background:#EEF3E4;display:grid;place-items:center;margin:auto;font-size:34px}"
        + "a{display:inline-block;padding:14px 28px;border-radius:12px;background:#435E25;color:#fff;"
        + "font-weight:700;text-decoration:none}</style></head><body><main><div class=dot>&#128246;</div>"
        + "<h1>You're offline</h1><p>TIME Learning needs the internet to open this page.<br>"
        + "Check your data or Wi-Fi, then try again.</p><a href='" + retry + "'>Try again</a></main></body></html>";
    view.loadDataWithBaseURL("https://" + HOST + "/", page, "text/html", "utf-8", failedUrl);
  }

  private void open(Intent intent) {
    String url = startUrl(intent);
    // Answered: it stops ringing.
    String call = Calls.callIn(url);
    if (call != null) Calls.stop(this, call, false);
    web.loadUrl(url);
  }

  static String startUrl(Intent intent) {
    Uri data = intent == null ? null : intent.getData();
    if (data != null && HOST.equals(data.getHost()) && "https".equals(data.getScheme())) return data.toString();
    return "https://" + HOST + "/dashboard";
  }

  /**
   * Files from the platform (for example the administrators' reports) are saved to the phone's
   * Downloads folder with the person's sign-in, so they arrive as the platform sent them.
   */
  private void download(String url, String userAgent, String disposition, String mimeType, long length) {
    Uri uri = Uri.parse(url);
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !HOST.equals(uri.getHost())) {
      openOutside(uri);
      return;
    }
    try {
      String name = URLUtil.guessFileName(url, disposition, mimeType);
      DownloadManager.Request request = new DownloadManager.Request(uri)
          .setMimeType(mimeType)
          .addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url))
          .addRequestHeader("User-Agent", userAgent)
          .setTitle(name)
          .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
          .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
      ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
      Toast.makeText(this, "Downloading " + name, Toast.LENGTH_SHORT).show();
    } catch (Exception e) {
      openOutside(uri);
    }
  }

  private void openOutside(Uri url) {
    try {
      startActivity(new Intent(Intent.ACTION_VIEW, url));
    } catch (ActivityNotFoundException ignored) {
      // Nothing on the phone can open it.
    }
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (requestCode == PICK_FILE && filePicked != null) {
      filePicked.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
      filePicked = null;
    }
  }

  /** A link to the platform (from WhatsApp, a shortcut...) while the app is already open. */
  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    if (web != null && intent.getData() != null) open(intent);
  }

  @Override
  protected void onSaveInstanceState(Bundle outState) {
    super.onSaveInstanceState(outState);
    if (web != null) web.saveState(outState);
  }

  @SuppressWarnings("deprecation")
  @Override
  public void onBackPressed() {
    if (web != null && web.canGoBack()) {
      web.goBack();
    } else {
      super.onBackPressed();
    }
  }
}
