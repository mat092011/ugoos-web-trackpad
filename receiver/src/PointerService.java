package local.trackpad.tv;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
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

public final class PointerService extends AccessibilityService {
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
    private PointerView pointer;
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
        main.removeCallbacks(networkCheck);
        if (enabled) networkCheck.run();
        else { stopListener(); status = "Sharing is stopped."; }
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
            if (!(name.endsWith(".html") || name.endsWith(".js") || name.endsWith(".css"))) continue;
            try (InputStream in = getAssets().open(name)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[4096];
                for (int n; (n = in.read(buffer)) != -1;) out.write(buffer, 0, n);
                String path = name.equals("receiver.html") ? "/" : name.equals("tv.html") ? "/tv" : "/" + name;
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
                LanServer next = new LanServer(ip, LanServer.PORT, assets, this::input, name::hostname);
                LanServer optional;
                try { optional = new LanServer(ip, 80, assets, this::input, name::hostname); }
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
        volatile int code = 503;
        void finish(int value) { code = value; done.countDown(); }
    }

    private static final class PendingGesture {
        final GestureDescription description;
        final Reply reply;
        PendingGesture(GestureDescription description, Reply reply) { this.description = description; this.reply = reply; }
    }

    // Each HTTP worker waits for Android to acknowledge its gesture. Moves and
    // gesture snapshots share the main thread; multiple phones share one pointer.
    private int input(LanServer source, String type, String dragId, int dx, int dy) {
        Reply reply = new Reply();
        main.post(() -> {
            if ((server != source && shortServer != source) || pointer == null || pointer.getWidth() == 0) { reply.finish(503); return; }
            if (dragId != null) {
                if (active != null) { reply.finish(409); return; }
                drag.input(dragId, type, dx, dy, pointer, reply::finish);
                return;
            }
            if (drag.active()) { reply.finish(409); return; }
            int systemAction = systemAction(type);
            if (systemAction != 0) { reply.finish(performGlobalAction(systemAction) ? 204 : 422); return; }
            if (type.equals("volume-up") || type.equals("volume-down")) {
                AudioManager audio = getSystemService(AudioManager.class);
                if (audio.isVolumeFixed()) { reply.finish(422); return; }
                try {
                    audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, type.equals("volume-up") ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI);
                    reply.finish(204);
                } catch (SecurityException ex) { reply.finish(422); }
                return;
            }
            if (type.equals("scroll") && dy == 0) { reply.finish(204); return; }
            boolean nextPost = type.equals("next-video");
            boolean nextPhoto = type.equals("next-photo");
            if (!nextPost && !nextPhoto) pointer.showUntilIdle();
            if (type.equals("move")) { pointer.move(dx, dy); reply.finish(204); return; }
            int[] origin = new int[2];
            pointer.getLocationOnScreen(origin);
            float x = origin[0] + pointer.x;
            float y = origin[1] + pointer.y;
            Path path = new Path();
            int duration = 65;
            if (nextPost || nextPhoto) {
                float center = origin[0] + pointer.getWidth() * 0.5f;
                duration = 215;
                PhotoSwipe saved = nextPhoto ? PhotoSwipe.load(getSharedPreferences("photoSwipe", MODE_PRIVATE)) : null;
                if (saved != null) {
                    saved.draw(path, origin, pointer.getWidth(), pointer.getHeight());
                    duration = saved.duration;
                } else if (nextPhoto) {
                    // Keep both ends inside a portrait carousel on a landscape display.
                    float halfSpan = Math.min(pointer.getWidth() * 0.30f, pointer.getHeight() * 0.20f);
                    float row = origin[1] + pointer.getHeight() * 0.45f;
                    path.moveTo(center + halfSpan, row);
                    path.lineTo(center - halfSpan, row);
                } else {
                    path.moveTo(center, origin[1] + pointer.getHeight() * 0.78f);
                    path.lineTo(center, origin[1] + pointer.getHeight() * 0.22f);
                }
            } else if (type.equals("scroll")) {
                float distance = Math.min(pointer.getHeight() * 0.35f, Math.max(32 * pointer.scale(), Math.abs(dy) * pointer.scale()));
                float delta = Math.copySign(distance, dy);
                // At the screen edge shift the start back just enough to fit the swipe.
                float end = Math.max(origin[1], Math.min(origin[1] + pointer.getHeight() - 1, y + delta));
                path.moveTo(x, end - delta);
                path.lineTo(x, end);
                duration = 190;
            } else {
                path.moveTo(x, y);
            }
            GestureDescription gesture = new GestureDescription.Builder()
                    .addStroke(new GestureDescription.StrokeDescription(path, 0, duration)).build();
            gestures.add(new PendingGesture(gesture, reply));
            dispatchNext();
        });
        try { return reply.done.await(3, TimeUnit.SECONDS) ? reply.code : 503; }
        catch (InterruptedException ex) { Thread.currentThread().interrupt(); return 503; }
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
