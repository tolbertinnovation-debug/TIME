package org.timeliberia.learn;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;

/**
 * Shown after the app stopped: explains what happened, lets the person carry on in simple mode,
 * and lets them send the error details to TIME (for example on WhatsApp).
 */
public class ProblemActivity extends Activity {
  static final String SUPPORT_TEXT =
      "TIME Learning stopped on my phone. These are the details:\n\n";

  private String report = "";

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    File file = new File(getFilesDir(), TimeApp.CRASH_FILE);
    try {
      report = read(file);
    } catch (Exception e) {
      report = "(The details could not be read: " + e + ")";
    }

    LinearLayout page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setBackgroundColor(Color.parseColor("#F6F7F2"));
    int pad = dp(20);
    page.setPadding(pad, pad, pad, pad);
    SystemBars.pad(page, pad);

    TextView title = text("TIME Learning stopped", 22, true);
    page.addView(title);
    page.addView(text("Sorry about that. You can keep using TIME Learning in simple mode, which opens "
        + "the platform inside the app. Please also send the details to TIME so we can fix it.", 16, false));

    Button carryOn = button("Continue in simple mode");
    carryOn.setOnClickListener(v -> {
      StartActivity.useSimpleMode(this);
      file.delete();
      startActivity(new Intent(this, WebActivity.class));
      finish();
    });
    page.addView(carryOn);

    Button send = button("Send the details to TIME");
    send.setOnClickListener(v -> {
      Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain")
          .putExtra(Intent.EXTRA_SUBJECT, "TIME Learning app problem")
          .putExtra(Intent.EXTRA_TEXT, SUPPORT_TEXT + report);
      startActivity(Intent.createChooser(share, "Send the details with"));
    });
    page.addView(send);

    Button browser = button("Open in my browser instead");
    browser.setOnClickListener(v -> {
      try {
        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.launch_url))));
      } catch (Exception ignored) {
        // No browser: simple mode still works.
      }
    });
    page.addView(browser);

    TextView details = text(report, 12, false);
    details.setTypeface(Typeface.MONOSPACE);
    details.setTextIsSelectable(true);
    ScrollView scroll = new ScrollView(this);
    scroll.addView(details);
    page.addView(scroll, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));

    setContentView(page);
  }

  private static String read(File file) throws Exception {
    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
    try (FileInputStream in = new FileInputStream(file)) {
      byte[] buffer = new byte[8192];
      for (int n; (n = in.read(buffer)) > 0; ) bytes.write(buffer, 0, n);
    }
    return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
  }

  private TextView text(String value, int sp, boolean bold) {
    TextView view = new TextView(this);
    view.setText(value);
    view.setTextColor(Color.parseColor("#1F2A12"));
    view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
    if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
    view.setPadding(0, 0, 0, dp(12));
    return view;
  }

  private Button button(String label) {
    Button button = new Button(this);
    button.setText(label);
    button.setAllCaps(false);
    button.setGravity(Gravity.CENTER);
    return button;
  }

  private int dp(int value) {
    return Math.round(value * getResources().getDisplayMetrics().density);
  }
}
