package org.timeliberia.learn;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Application;
import android.content.Intent;
import android.net.Uri;
import android.widget.Button;
import java.io.File;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;

// What the app icon opens: Chrome normally, the problem screen after a crash, then simple mode.
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class StartTest {
  private Intent started(Class<? extends android.app.Activity> type, Intent intent) {
    android.app.Activity a = Robolectric.buildActivity(type, intent).setup().get();
    Intent next = Shadows.shadowOf(a).getNextStartedActivity();
    if (next == null) next = Shadows.shadowOf(RuntimeEnvironment.getApplication()).getNextStartedActivity();
    return next;
  }

  @Test
  public void opensChromeNormally() {
    Intent next = started(StartActivity.class, new Intent(Intent.ACTION_MAIN));
    assertEquals("com.google.androidbrowserhelper.trusted.LauncherActivity", next.getComponent().getClassName());
  }

  @Test
  public void passesLinksOn() {
    Intent link = new Intent(Intent.ACTION_VIEW, Uri.parse("https://learn.timeliberia.org/messages"));
    Intent next = started(StartActivity.class, link);
    assertEquals("https://learn.timeliberia.org/messages", String.valueOf(next.getData()));
  }

  @Test
  public void afterACrashShowsTheProblemThenSimpleMode() throws Exception {
    Application app = RuntimeEnvironment.getApplication();
    TimeApp.saveCrash(app, new IllegalStateException("test crash"));
    File crash = new File(app.getFilesDir(), TimeApp.CRASH_FILE);
    assertTrue(crash.exists());

    Intent next = started(StartActivity.class, new Intent(Intent.ACTION_MAIN));
    assertEquals(ProblemActivity.class.getName(), next.getComponent().getClassName());

    ProblemActivity problem = Robolectric.buildActivity(ProblemActivity.class, next).setup().get();
    Button carryOn = findButton(problem.findViewById(android.R.id.content), "Continue in simple mode");
    assertNotNull(carryOn);
    carryOn.performClick();
    assertFalse("the crash was cleared", crash.exists());
    assertTrue(StartActivity.simpleMode(app));

    Intent again = started(StartActivity.class, new Intent(Intent.ACTION_MAIN));
    assertEquals(WebActivity.class.getName(), again.getComponent().getClassName());
    WebActivity web = Robolectric.buildActivity(WebActivity.class, again).setup().get();
    assertEquals("https://learn.timeliberia.org/dashboard",
        Shadows.shadowOf((android.webkit.WebView) ((android.view.ViewGroup) web.findViewById(android.R.id.content)).getChildAt(0)).getLastLoadedUrl());
  }

  private static Button findButton(android.view.View view, String label) {
    if (view instanceof Button && label.contentEquals(((Button) view).getText())) return (Button) view;
    if (view instanceof android.view.ViewGroup) {
      android.view.ViewGroup group = (android.view.ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); i++) {
        Button found = findButton(group.getChildAt(i), label);
        if (found != null) return found;
      }
    }
    return null;
  }
}
