package org.timeliberia.learn;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Simple mode: the platform inside the app's own web view. Used when opening it in Chrome went
 * wrong on this phone. Links to other sites open in the phone's browser.
 */
public class WebActivity extends Activity {
  static final String HOST = "learn.timeliberia.org";
  private static final int PICK_FILE = 1;

  private WebView web;
  private ValueCallback<Uri[]> filePicked;

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    web = new WebView(this);
    web.setBackgroundColor(Color.parseColor("#F6F7F2"));
    SystemBars.pad(web, 0);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    CookieManager.getInstance().setAcceptCookie(true);

    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (HOST.equals(url.getHost()) && "https".equals(url.getScheme())) return false;
        openOutside(url);
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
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
    web.setDownloadListener((url, userAgent, disposition, mimeType, length) -> openOutside(Uri.parse(url)));

    setContentView(web);
    if (savedInstanceState != null) {
      web.restoreState(savedInstanceState);
    } else {
      web.loadUrl(startUrl(getIntent()));
    }
  }

  static String startUrl(Intent intent) {
    Uri data = intent == null ? null : intent.getData();
    if (data != null && HOST.equals(data.getHost()) && "https".equals(data.getScheme())) return data.toString();
    return "https://" + HOST + "/dashboard";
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

  @Override
  protected void onSaveInstanceState(Bundle outState) {
    super.onSaveInstanceState(outState);
    web.saveState(outState);
  }

  @SuppressWarnings("deprecation")
  @Override
  public void onBackPressed() {
    if (web.canGoBack()) {
      web.goBack();
    } else {
      super.onBackPressed();
    }
  }
}
