package local.trackpad.tv;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

public final class PointerService extends AccessibilityService implements LanServer.Input {
    static PointerService current;
    String status = "Waiting for the home network…";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final DragTouch drag = new DragTouch(this, main);
    private final ExecutorService starter = Executors.newSingleThreadExecutor();
    private final ExecutorService nameWorker = Executors.newSingleThreadExecutor();
    private final ArrayDeque<PendingGesture> gestures = new ArrayDeque<>();
    private PendingGesture active;
    private LanServer server;
    private LanServer shortServer;
    private LocalName localName;
    private InetAddress desiredAddress;
    private Network desiredNetwork;
    private int generation;
    private volatile PointerView pointer;
    private volatile boolean typingEnabled;
    private final Runnable networkCheck = new Runnable() {
        public void run() {
            if (current != PointerService.this || !sharing()) return;
            syncNetwork();
            main.postDelayed(this, 2500);
        }
    };

    @Override protected void onServiceConnected() {
        super.onServiceConnected();
        current = this;
        setSharing(sharing());
    }

    boolean sharing() { return getSharedPreferences("receiver", MODE_PRIVATE).getBoolean("sharing", true); }
    String address() { return server == null ? null : server.url(); }
    String namedAddress() {
        if (shortServer != null) return shortServer.namedUrl();
        return server == null ? null : server.namedUrl();
    }

    void setSharing(boolean enabled) {
        getSharedPreferences("receiver", MODE_PRIVATE).edit().putBoolean("sharing", enabled).apply();
        updateTyping();
        main.removeCallbacks(networkCheck);
        if (enabled) networkCheck.run();
        else { stopListener(); status = "Sharing is stopped."; }
    }

    boolean typingAllowed() {
        return getSharedPreferences("receiver", MODE_PRIVATE).getBoolean("typing", false);
    }

    void setTyping(boolean enabled) {
        getSharedPreferences("receiver", MODE_PRIVATE).edit().putBoolean("typing", enabled).apply();
        updateTyping();
    }

    private void updateTyping() {
        if (Build.VERSION.SDK_INT < 33) return;
        boolean enable = sharing() && typingAllowed();
        AccessibilityServiceInfo info = getServiceInfo();
        int previous = info.flags;
        if (enable) info.flags |= AccessibilityServiceInfo.FLAG_INPUT_METHOD_EDITOR;
        else info.flags &= ~AccessibilityServiceInfo.FLAG_INPUT_METHOD_EDITOR;
        if (info.flags != previous) setServiceInfo(info);
        typingEnabled = enable;
    }

    @Override public String state() {
        PointerView view = pointer;
        String position = view == null ? "5000,5000" : view.position;
        String keyboard = Build.VERSION.SDK_INT < 33 ? "unsupported" : typingEnabled ? "on" : "off";
        boolean custom = getSharedPreferences("photoSwipe", MODE_PRIVATE).contains("duration");
        return position + "," + keyboard + "," + (custom ? "custom" : "default");
    }

    private InetAddress lanAddress(ConnectivityManager cm, Network network, NetworkCapabilities caps) {
        if (caps == null || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                || !(caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) return null;
        LinkProperties props = cm.getLinkProperties(network);
        if (props != null) for (LinkAddress link : props.getLinkAddresses()) {
            InetAddress ip = link.getAddress();
            if (ip instanceof Inet4Address && ip.isSiteLocalAddress()) return ip;
        }
        return null;
    }

    private Map<String, byte[]> readAssets() throws IOException {
        Map<String, byte[]> files = new HashMap<>();
        for (String name : getAssets().list("")) {
            if (!(name.endsWith(".html") || name.endsWith(".js") || name.endsWith(".css") || name.endsWith(".woff2"))) continue;
            try (InputStream in = getAssets().open(name)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[4096];
                for (int n; (n = in.read(buffer)) != -1;) out.write(buffer, 0, n);
                String path = name.equals("index.html") ? "/" : name.equals("tv.html") ? "/tv" : "/" + name;
                files.put(path, out.toByteArray());
            }
        }
        return files;
    }

    private void syncNetwork() {
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        Network network = cm.getActiveNetwork();
        NetworkCapabilities caps = cm.getNetworkCapabilities(network);
        InetAddress ip = lanAddress(cm, network, caps);
        if (ip == null) {
            if (desiredAddress != null) stopListener();
            status = "Connect the box to home Wi-Fi or Ethernet with a private IPv4 address.";
            return;
        }
        if (ip.equals(desiredAddress) && network.equals(desiredNetwork)) return;
        stopListener();
        desiredAddress = ip;
        desiredNetwork = network;
        LocalName name = new LocalName();
        boolean wifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
        int attempt = generation;
        status = "Starting at " + ip.getHostAddress() + "…";
        starter.execute(() -> {
            try {
                Map<String, byte[]> assets = readAssets();
                LanServer next = new LanServer(ip, LanServer.PORT, assets, this, name::hostname);
                LanServer optional;
                try { optional = new LanServer(ip, 80, assets, this, name::hostname); }
                catch (IOException ignored) { optional = null; } // Firmware may reserve port 80.
                LanServer plainHttp = optional;
                main.post(() -> {
                    if (generation != attempt) { next.close(); if (plainHttp != null) plainHttp.close(); return; }
                    server = next;
                    shortServer = plainHttp;
                    try {
                        addPointer();
                        next.start();
                        if (plainHttp != null) plainHttp.start();
                    } catch (RuntimeException ex) {
                        stopListener();
                        status = "Unable to display the pointer. Check the Accessibility setting.";
                        return;
                    }
                    localName = name;
                    nameWorker.execute(() -> name.open(getApplicationContext(), ip, plainHttp == null ? LanServer.PORT : 80, wifi));
                });
            } catch (IOException ex) {
                main.post(() -> {
                    if (generation != attempt) return;
                    desiredAddress = null;
                    status = "Could not start the receiver on port " + LanServer.PORT + ". Retrying…";
                });
            }
        });
    }

    private void addPointer() {
        WindowManager.LayoutParams layout = new WindowManager.LayoutParams(-1, -1,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        layout.gravity = Gravity.TOP | Gravity.LEFT;
        layout.setFitInsetsTypes(0);
        layout.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        layout.setTitle("Wi-Fi Trackpad pointer");
        PointerView view = new PointerView(this);
        getSystemService(WindowManager.class).addView(view, layout);
        pointer = view;
    }

    private static final class Reply {
        final CountDownLatch done = new CountDownLatch(1);
        final long deadline = SystemClock.elapsedRealtime() + 3000;
        volatile int code = 503;
        void finish(int value) { code = value; done.countDown(); }
        boolean expired() { return SystemClock.elapsedRealtime() >= deadline; }
        int await() {
            try { return done.await(3, TimeUnit.SECONDS) ? code : 503; }
            catch (InterruptedException ex) { Thread.currentThread().interrupt(); return 503; }
        }
    }

    private static final class PendingGesture {
        final GestureDescription description;
        final Reply reply;
        PendingGesture(GestureDescription description, Reply reply) { this.description = description; this.reply = reply; }
    }

    @Override public int keyboard(LanServer source, String action, String text) {
        Reply reply = new Reply();
        main.post(() -> {
            if ((server != source && shortServer != source) || reply.expired()) { reply.finish(503); return; }
            if (Build.VERSION.SDK_INT < 33 || !typingEnabled) { reply.finish(422); return; }
            if (drag.active() || active != null) { reply.finish(409); return; }
            try { reply.finish(PhoneKeyboard.send(this, action, text)); }
            catch (SecurityException | IllegalStateException ex) { reply.finish(422); }
        });
        return reply.await();
    }

    // Each HTTP worker waits for Android to acknowledge its gesture. Moves and
    // gesture snapshots share the main thread; multiple phones share one pointer.
    @Override public int apply(LanServer source, String type, String dragId, int dx, int dy) {
        Reply reply = new Reply();
        main.post(() -> {
            if ((server != source && shortServer != source) || pointer == null || pointer.getWidth() == 0
                    || reply.expired()) { reply.finish(503); return; }
            if (dragId != null) {
                if (active != null) { reply.finish(409); return; }
                drag.input(dragId, type, dx, dy, pointer, reply::finish);
                return;
            }
            if (drag.active()) { reply.finish(409); return; }
            int systemAction = systemAction(type);
            if (systemAction != 0) { reply.finish(performGlobalAction(systemAction) ? 204 : 422); return; }
            if (type.equals("reset-photo")) {
                getSharedPreferences("photoSwipe", MODE_PRIVATE).edit().clear().apply();
                reply.finish(204);
                return;
            }
            int audio = audioAction(type);
            if (audio != 0) { reply.finish(audio); return; }
            if (type.equals("scroll") && dy == 0) { reply.finish(204); return; }
            boolean post = type.equals("next-video") || type.equals("previous-video");
            boolean photo = type.equals("next-photo") || type.equals("previous-photo");
            if (!post && !photo) pointer.showUntilIdle();
            if (type.equals("move")) { pointer.move(dx, dy); reply.finish(204); return; }
            if (type.equals("center")) { pointer.center(); reply.finish(204); return; }
            int[] origin = new int[2];
            pointer.getLocationOnScreen(origin);
            float x = origin[0] + pointer.x;
            float y = origin[1] + pointer.y;
            Path path = new Path();
            int duration = type.equals("long-press") ? Math.min(2300, ViewConfiguration.getLongPressTimeout() + 180) : 65;
            if (post || photo) {
                boolean reverse = type.startsWith("previous-");
                float center = origin[0] + pointer.getWidth() * 0.5f;
                duration = 215;
                PhotoSwipe saved = photo ? PhotoSwipe.load(getSharedPreferences("photoSwipe", MODE_PRIVATE)) : null;
                if (saved != null) {
                    saved.draw(path, origin, pointer.getWidth(), pointer.getHeight(), reverse);
                    duration = saved.duration;
                } else if (photo) {
                    // Keep both ends inside a portrait carousel on a landscape display.
                    float halfSpan = Math.min(pointer.getWidth() * 0.30f, pointer.getHeight() * 0.20f);
                    if (reverse) halfSpan = -halfSpan;
                    float row = origin[1] + pointer.getHeight() * 0.45f;
                    path.moveTo(center + halfSpan, row);
                    path.lineTo(center - halfSpan, row);
                } else {
                    path.moveTo(center, origin[1] + pointer.getHeight() * (reverse ? 0.22f : 0.78f));
                    path.lineTo(center, origin[1] + pointer.getHeight() * (reverse ? 0.78f : 0.22f));
                }
            } else if (type.equals("scroll")) {
                float distance = Math.min(pointer.getHeight() * 0.35f, Math.max(32 * pointer.scale(), Math.abs(dy) * pointer.scale()));
                float delta = Math.copySign(distance, dy);
                // At the screen edge shift the start back just enough to fit the swipe.
                float end = Math.max(origin[1], Math.min(origin[1] + pointer.getHeight() - 1, y + delta));
                path.moveTo(x, end - delta);
                path.lineTo(x, end);
                duration = 190;
            } else if (type.equals("tap") || type.equals("long-press")) {
                path.moveTo(x, y);
            } else { reply.finish(400); return; }
            GestureDescription gesture = new GestureDescription.Builder()
                    .addStroke(new GestureDescription.StrokeDescription(path, 0, duration)).build();
            gestures.add(new PendingGesture(gesture, reply));
            dispatchNext();
        });
        return reply.await();
    }

    private int audioAction(String type) {
        int key = 0, adjustment = 0;
        switch (type) {
            case "play-pause": key = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE; break;
            case "previous-track": key = KeyEvent.KEYCODE_MEDIA_PREVIOUS; break;
            case "next-track": key = KeyEvent.KEYCODE_MEDIA_NEXT; break;
            case "volume-up": adjustment = AudioManager.ADJUST_RAISE; break;
            case "volume-down": adjustment = AudioManager.ADJUST_LOWER; break;
            case "mute": adjustment = AudioManager.ADJUST_TOGGLE_MUTE; break;
            default: return 0;
        }
        AudioManager audio = getSystemService(AudioManager.class);
        try {
            if (key != 0) {
                KeyEvent down = new KeyEvent(KeyEvent.ACTION_DOWN, key);
                audio.dispatchMediaKeyEvent(down);
                audio.dispatchMediaKeyEvent(KeyEvent.changeAction(down, KeyEvent.ACTION_UP));
            } else {
                if (audio.isVolumeFixed()) return 422;
                audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, adjustment, AudioManager.FLAG_SHOW_UI);
            }
            return 204;
        } catch (SecurityException ex) { return 422; }
    }

    private static int systemAction(String type) {
        switch (type) {
            case "back": return GLOBAL_ACTION_BACK;
            case "home": return GLOBAL_ACTION_HOME;
            case "up": return GLOBAL_ACTION_DPAD_UP;
            case "down": return GLOBAL_ACTION_DPAD_DOWN;
            case "left": return GLOBAL_ACTION_DPAD_LEFT;
            case "right": return GLOBAL_ACTION_DPAD_RIGHT;
            case "ok": return GLOBAL_ACTION_DPAD_CENTER;
            default: return 0;
        }
    }

    private void dispatchNext() {
        if (active != null || gestures.isEmpty()) return;
        PendingGesture item = gestures.remove();
        if (item.reply.expired()) { item.reply.finish(503); dispatchNext(); return; }
        active = item;
        GestureResultCallback callback = new GestureResultCallback() {
            @Override public void onCompleted(GestureDescription g) { finishGesture(item, 204); }
            @Override public void onCancelled(GestureDescription g) { finishGesture(item, 503); }
        };
        if (!dispatchGesture(item.description, callback, main)) finishGesture(item, 503);
    }

    private void finishGesture(PendingGesture item, int code) {
        if (active != item) return;
        active = null;
        item.reply.finish(code);
        dispatchNext();
    }

    private void stopListener() {
        generation++;
        drag.release();
        desiredAddress = null;
        desiredNetwork = null;
        if (server != null) { server.close(); server = null; }
        if (shortServer != null) { shortServer.close(); shortServer = null; }
        if (localName != null) { nameWorker.execute(localName::close); localName = null; }
        if (active != null) { active.reply.finish(503); active = null; }
        while (!gestures.isEmpty()) gestures.remove().reply.finish(503);
        if (pointer != null) {
            getSystemService(WindowManager.class).removeViewImmediate(pointer);
            pointer = null;
        }
    }

    @Override public void onDestroy() {
        current = null;
        main.removeCallbacks(networkCheck);
        stopListener();
        starter.shutdown();
        nameWorker.shutdown();
        super.onDestroy();
    }
    @Override public void onAccessibilityEvent(AccessibilityEvent event) {}
    @Override public void onInterrupt() {}
}
