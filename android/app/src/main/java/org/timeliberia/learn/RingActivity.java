package org.timeliberia.learn;

import android.app.Activity;
import android.app.KeyguardManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** The ringing screen, also over a locked phone: who is calling, Decline and Answer. */
public class RingActivity extends Activity {
  private static RingActivity shown;
  private final Handler clock = new Handler(Looper.getMainLooper());
  private String id;
  private boolean answering;

  @Override
  @SuppressWarnings("deprecation")
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true);
      setTurnScreenOn(true);
    } else {
      getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
    }
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    show();
  }

  @Override
  protected void onNewIntent(android.content.Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    show();
  }

  private void show() {
    id = getIntent().getStringExtra(Calls.ID);
    if (id == null) {
      finish();
      return;
    }
    shown = this;
    boolean direct = getIntent().getBooleanExtra(Calls.DIRECT, false);

    LinearLayout page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setGravity(Gravity.CENTER_HORIZONTAL);
    page.setBackgroundColor(Color.parseColor("#14200F"));
    SystemBars.pad(page, dp(24));

    page.addView(space());
    page.addView(text("TIME Learning", 16, "#D5DFC6", false));
    page.addView(text(getIntent().getStringExtra(Calls.FROM), 32, "#FFFFFF", true));
    page.addView(text(getIntent().getStringExtra(Calls.WHAT), 18, "#D5DFC6", false));
    page.addView(space());
    page.addView(space());

    LinearLayout buttons = new LinearLayout(this);
    buttons.addView(button(direct ? "Decline" : "Not now", "#B42318", v -> {
      sendBroadcast(Calls.declineIntent(this, id, direct));
      finish();
    }), half());
    buttons.addView(button("Answer", "#1F8A43", v -> answer()), half());
    page.addView(buttons, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
    setContentView(page);

    clock.removeCallbacksAndMessages(null);
    clock.postDelayed(this::finish, Calls.RING_MS);
  }

  private void answer() {
    answering = true;
    Calls.stop(this, id, false);
    KeyguardManager lock = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && lock.isKeyguardLocked()) {
      // The person unlocks the phone first; the platform is private.
      lock.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
        @Override
        public void onDismissSucceeded() {
          open();
        }
      });
    } else {
      open();
    }
  }

  private void open() {
    startActivity(Calls.answerIntent(this, id));
    finish();
  }

  /** The call stopped ringing. */
  static void close(String id) {
    new Handler(Looper.getMainLooper()).post(() -> {
      // While it is being answered, the screen closes itself.
      if (shown != null && id.equals(shown.id) && !shown.answering) shown.finish();
    });
  }

  @Override
  protected void onDestroy() {
    clock.removeCallbacksAndMessages(null);
    if (shown == this) shown = null;
    super.onDestroy();
  }

  private View space() {
    View view = new View(this);
    view.setLayoutParams(new LinearLayout.LayoutParams(1, 0, 1));
    return view;
  }

  private LinearLayout.LayoutParams half() {
    LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(0, dp(64), 1);
    at.setMargins(dp(8), 0, dp(8), dp(24));
    return at;
  }

  private TextView text(String value, int sp, String color, boolean bold) {
    TextView view = new TextView(this);
    view.setText(value);
    view.setTextColor(Color.parseColor(color));
    view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
    if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
    view.setGravity(Gravity.CENTER);
    view.setPadding(0, dp(6), 0, dp(6));
    return view;
  }

  private Button button(String label, String color, View.OnClickListener press) {
    Button button = new Button(this);
    button.setText(label);
    button.setAllCaps(false);
    button.setTextColor(Color.WHITE);
    button.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
    GradientDrawable shape = new GradientDrawable();
    shape.setColor(Color.parseColor(color));
    shape.setCornerRadius(dp(32));
    button.setBackground(shape);
    button.setOnClickListener(press);
    return button;
  }

  private int dp(int value) {
    return Math.round(value * getResources().getDisplayMetrics().density);
  }
}
