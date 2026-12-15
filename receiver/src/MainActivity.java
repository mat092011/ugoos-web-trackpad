package local.trackpad.tv;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import io.nayuki.qrcodegen.QrCode;

public final class MainActivity extends Activity {
    private static final int BACKGROUND = Color.rgb(16, 18, 19);
    private static final int SURFACE = Color.rgb(43, 47, 49);
    private static final int MUTED = Color.rgb(181, 188, 193);
    private static final int ACCENT = Color.rgb(190, 245, 110);
    private final Handler handler = new Handler(Looper.getMainLooper());
    private TextView status, title, detail, address, hint;
    private Button action, typing;
    private ImageView code;
    private String qrUrl;
    private final Runnable refresh = new Runnable() {
        public void run() { render(); handler.postDelayed(this, 800); }
    };

    private int dp(int size) { return Math.round(size * getResources().getDisplayMetrics().density); }

    private TextView label(LinearLayout parent, int size, int color, int top) {
        TextView view = new TextView(this);
        view.setTextColor(color);
        view.setTextSize(size);
        view.setPadding(0, dp(top), 0, 0);
        view.setLineSpacing(dp(2), 1f);
        parent.addView(view);
        return view;
    }

    private GradientDrawable shape(int color) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(12));
        return shape;
    }

    private Button button(LinearLayout parent) {
        Button view = new Button(this);
        view.setTextSize(17);
        view.setAllCaps(false);
        view.setPadding(dp(18), dp(12), dp(18), dp(12));
        StateListDrawable background = new StateListDrawable();
        background.addState(new int[]{android.R.attr.state_pressed}, shape(Color.WHITE));
        background.addState(new int[]{android.R.attr.state_focused}, shape(ACCENT));
        background.addState(new int[0], shape(SURFACE));
        view.setBackground(background);
        view.setTextColor(new android.content.res.ColorStateList(new int[][]{
                {android.R.attr.state_pressed}, {android.R.attr.state_focused}, {}
        }, new int[]{BACKGROUND, BACKGROUND, Color.WHITE}));
        parent.addView(view);
        return view;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        int width = getResources().getConfiguration().screenWidthDp;
        int height = getResources().getConfiguration().screenHeightDp;
        boolean wide = width >= 760;
        int margin = wide ? Math.min(88, width / 16) : 24;
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BACKGROUND);
        scroll.setFillViewport(true);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(wide ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(dp(margin), dp(40), dp(margin), dp(44));
        scroll.addView(panel);
        LinearLayout info = new LinearLayout(this);
        info.setOrientation(LinearLayout.VERTICAL);
        panel.addView(info, wide ? new LinearLayout.LayoutParams(0, -2, 1)
                : new LinearLayout.LayoutParams(-1, -2));
        status = label(info, 16, ACCENT, 0);
        status.setLetterSpacing(0.08f);
        title = label(info, wide ? 40 : 30, Color.WHITE, 12);
        title.setTypeface(android.graphics.Typeface.create("sans-serif-medium", 0));
        title.setText("Wi-Fi Trackpad");
        detail = label(info, wide ? 20 : 17, MUTED, 12);
        address = label(info, wide ? 26 : 20, Color.WHITE, 14);
        address.setTypeface(android.graphics.Typeface.create("sans-serif-medium", 0));
        hint = label(info, 16, MUTED, 8);
        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(width >= 480 ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        actions.setPadding(0, dp(24), 0, 0);
        info.addView(actions);
        action = button(actions);
        typing = button(actions);
        LinearLayout.LayoutParams params = (LinearLayout.LayoutParams) typing.getLayoutParams();
        if (width >= 480) params.leftMargin = dp(12);
        else params.topMargin = dp(10);
        TextView notice = label(info, 15, MUTED, 18);
        notice.setText("Anyone on your home network can control the TV while sharing is on.");
        int size = dp(wide ? Math.min(Math.min(width / 3, 380), height / 2) : Math.min(width - 48, 260));
        code = new ImageView(this);
        code.setContentDescription("Scan to open the remote on your phone");
        code.setBackground(shape(Color.WHITE));
        code.setScaleType(ImageView.ScaleType.CENTER);
        LinearLayout.LayoutParams qrParams = new LinearLayout.LayoutParams(size, size);
        if (wide) qrParams.leftMargin = dp(margin / 2);
        else qrParams.topMargin = dp(24);
        panel.addView(code, qrParams);
        action.setOnClickListener(v -> {
            PointerService service = PointerService.current;
            if (service == null) {
                try { startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)); }
                catch (ActivityNotFoundException ex) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
            } else {
                service.setSharing(!service.sharing());
                render();
            }
        });
        typing.setOnClickListener(v -> {
            PointerService service = PointerService.current;
            if (service != null && service.sharing()) {
                service.setTyping(!service.typingAllowed());
                render();
            }
        });
        setContentView(scroll);
        action.requestFocus();
    }

    // Use the numeric address so scanning also works on phones without local name resolution.
    private void showCode(String url) {
        code.setVisibility(url == null ? View.GONE : View.VISIBLE);
        if (url == null || url.equals(qrUrl)) return;
        QrCode qr = QrCode.encodeText(url, QrCode.Ecc.MEDIUM);
        int module = Math.max(1, code.getLayoutParams().width / (qr.size + 8));
        int size = module * qr.size;
        Bitmap image = Bitmap.createBitmap(size, size, Bitmap.Config.RGB_565);
        android.graphics.Canvas canvas = new android.graphics.Canvas(image);
        android.graphics.Paint ink = new android.graphics.Paint();
        canvas.drawColor(Color.WHITE);
        for (int y = 0; y < qr.size; y++) for (int x = 0; x < qr.size; x++) {
            if (qr.getModule(x, y)) canvas.drawRect(x * module, y * module, (x + 1) * module, (y + 1) * module, ink);
        }
        code.setImageBitmap(image);
        qrUrl = url;
    }

    private void render() {
        PointerService service = PointerService.current;
        boolean sharing = service != null && service.sharing();
        String url = service == null ? null : service.address();
        String name = service == null ? null : service.namedAddress();
        String state = service == null ? "SETUP" : !sharing ? "SHARING OFF" : url == null ? "CONNECTING" : "SHARING ON";
        status.setText("UGOOS   /   " + state);
        if (url != null) {
            detail.setText("Scan the code with a phone on the same network. Press Home on the remote to use another app.");
            address.setText(name == null ? url : name);
            hint.setText(name == null ? "Bookmark this address on your phone." : "Or open " + url);
        } else {
            detail.setText(service == null ? "Open Accessibility and turn on Wi-Fi Trackpad. Return here to connect your phone."
                    : sharing ? service.status : "Start sharing to connect your phone and show the pointer.");
        }
        address.setVisibility(url == null ? View.GONE : View.VISIBLE);
        hint.setVisibility(url == null ? View.GONE : View.VISIBLE);
        showCode(url);
        action.setText(service == null ? "Open Accessibility" : sharing ? "Stop sharing" : "Start sharing");
        typing.setVisibility(sharing && Build.VERSION.SDK_INT >= 33 ? View.VISIBLE : View.GONE);
        if (sharing) typing.setText(service.typingAllowed() ? "Disable phone typing" : "Enable phone typing");
    }

    @Override public void onResume() { super.onResume(); refresh.run(); }
    @Override public void onPause() { handler.removeCallbacks(refresh); super.onPause(); }
}
