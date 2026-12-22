package org.timeliberia.learn;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import java.io.File;

/**
 * The app's icon opens this screen, which shows nothing and decides where to go:
 * - after a crash, to {@link ProblemActivity};
 * - in simple mode (chosen after a crash in this version), to the app's own {@link WebActivity};
 * - otherwise to the Trusted Web Activity, which opens the platform in Chrome.
 */
public class StartActivity extends Activity {
  static final String PREFS = "start";
  static final String SIMPLE_MODE_VERSION = "simple_mode_version";

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    Class<?> next;
    if (new File(getFilesDir(), TimeApp.CRASH_FILE).exists()) {
      next = ProblemActivity.class;
    } else if (simpleMode(this)) {
      next = WebActivity.class;
    } else {
      next = LauncherActivity.class;
    }
    Intent intent = new Intent(this, next);
    if (getIntent() != null && getIntent().getData() != null) intent.setData(getIntent().getData());
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    startActivity(intent);
    finish();
  }

  /** Simple mode lasts for the version that crashed; a newer version tries Chrome again. */
  static boolean simpleMode(Context context) {
    return prefs(context).getInt(SIMPLE_MODE_VERSION, -1) == BuildConfig.VERSION_CODE;
  }

  // commit(), not apply(): the choice must be saved before the next screen opens.
  @android.annotation.SuppressLint("ApplySharedPref")
  static void useSimpleMode(Context context) {
    prefs(context).edit().putInt(SIMPLE_MODE_VERSION, BuildConfig.VERSION_CODE).commit();
  }

  private static SharedPreferences prefs(Context context) {
    return context.getSharedPreferences(PREFS, MODE_PRIVATE);
  }
}
