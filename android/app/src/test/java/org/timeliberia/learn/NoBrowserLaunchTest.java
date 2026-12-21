package org.timeliberia.learn;

import android.content.Intent;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
// Starts the app on a simulated phone with no browser: it falls back to its own web view.
public class NoBrowserLaunchTest {
  @Test
  public void fallsBackToWebView() {
    Intent i = new Intent(Intent.ACTION_MAIN);
    i.addCategory(Intent.CATEGORY_LAUNCHER); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    LauncherActivity a = Robolectric.buildActivity(LauncherActivity.class, i).create().start().resume().get();
    Intent next = null;
    for (int k = 0; k < 100 && next == null; k++) {
      org.robolectric.shadows.ShadowLooper.idleMainLooper(100, java.util.concurrent.TimeUnit.MILLISECONDS);
      next = Shadows.shadowOf(a).getNextStartedActivity();
      if (next == null) next = Shadows.shadowOf(org.robolectric.RuntimeEnvironment.getApplication()).getNextStartedActivity();
    }
    assertNotNull(next);
    assertEquals("com.google.androidbrowserhelper.trusted.WebViewFallbackActivity", next.getComponent().getClassName());
    // The fallback screen itself opens without crashing.
    Robolectric.buildActivity(com.google.androidbrowserhelper.trusted.WebViewFallbackActivity.class, next).setup();
  }
}
