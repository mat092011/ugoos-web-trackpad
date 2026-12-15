package local.trackpad.tv;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class MainActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private TextView detail;
    private Button action;
    private final Runnable refresh = new Runnable() {
        public void run() { render(); handler.postDelayed(this, 800); }
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout panel = new LinearLayout(this);
        int padding = (int) (36 * getResources().getDisplayMetrics().density);
        panel.setPadding(padding, padding, padding, padding);
        panel.setGravity(Gravity.CENTER);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackgroundColor(Color.rgb(35, 53, 43));
        TextView title = new TextView(this);
        title.setText("Wi-Fi Trackpad");
        title.setTextSize(34);
        panel.addView(title);
        detail = new TextView(this);
        detail.setGravity(Gravity.CENTER);
        detail.setTextSize(20);
        detail.setPadding(0, padding / 2, 0, padding / 2);
        panel.addView(detail);
        action = new Button(this);
        action.setAllCaps(false);
        panel.addView(action);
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
        setContentView(panel);
        action.requestFocus();
    }

    private void render() {
        PointerService service = PointerService.current;
        String text = service == null
                ? "Enable Wi-Fi Trackpad in Accessibility to share the pointer with anyone on your home network."
                : service.status;
        if (service != null && service.address() != null) {
            String name = service.namedAddress();
            text = "Open this address on a phone connected to your home network\n\n"
                    + (name == null ? service.address() : name + "\nIP address: " + service.address())
                    + "\n\nPress Home on the remote to control another app.";
        }
        detail.setText(text);
        action.setText(service == null ? "Open Accessibility" : service.sharing() ? "Stop sharing" : "Start sharing");
    }

    @Override public void onResume() { super.onResume(); refresh.run(); }
    @Override public void onPause() { handler.removeCallbacks(refresh); super.onPause(); }
}
