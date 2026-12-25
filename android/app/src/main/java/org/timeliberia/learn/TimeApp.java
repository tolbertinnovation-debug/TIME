package org.timeliberia.learn;

import android.app.Application;
import android.content.Context;
import android.os.Build;
import java.io.File;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;

/**
 * Saves the details of any crash, so the next launch can show them (and the person can send
 * them to TIME) instead of stopping again. Installed in attachBaseContext, before anything else
 * in the app runs.
 */
public class TimeApp extends Application {
  static final String CRASH_FILE = "last-crash.txt";

  @Override
  protected void attachBaseContext(Context base) {
    super.attachBaseContext(base);
    final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
    Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
      try {
        saveCrash(this, error);
      } catch (Throwable ignored) {
        // Never let the crash report itself get in the way.
      }
      if (previous != null) previous.uncaughtException(thread, error);
    });
  }

  @Override
  public void onCreate() {
    super.onCreate();
    Push.start(this);
  }

  static void saveCrash(Context context, Throwable error) throws Exception {
    StringWriter trace = new StringWriter();
    error.printStackTrace(new PrintWriter(trace));
    String report = "TIME Learning " + BuildConfig.VERSION_NAME + " (" + BuildConfig.VERSION_CODE + ")\n"
        + "Phone: " + Build.MANUFACTURER + " " + Build.MODEL + "\n"
        + "Android: " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")\n\n"
        + trace;
    File file = new File(context.getFilesDir(), CRASH_FILE);
    try (FileOutputStream out = new FileOutputStream(file)) {
      out.write(report.getBytes(StandardCharsets.UTF_8));
    }
  }
}
