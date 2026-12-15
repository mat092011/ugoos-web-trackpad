package local.trackpad.tv;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.os.Handler;
import android.os.SystemClock;
import java.util.function.IntConsumer;

/** One continuous Android touch, from one phone, across several HTTP requests. */
final class DragTouch {
    private final AccessibilityService service;
    private final Handler main;
    private final Runnable timeout = this::release;
    private String owner;
    private GestureDescription.StrokeDescription stroke;
    private float x, y;
    private boolean busy;
    private float startX, startY;
    private long started;
    private String completedId;
    private PhotoSwipe completedSwipe;

    DragTouch(AccessibilityService service, Handler main) {
        this.service = service;
        this.main = main;
    }

    boolean active() { return owner != null; }

    void input(String id, String type, int dx, int dy, PointerView pointer, IntConsumer reply) {
        if (type.equals("save-photo")) {
            if (active() || !id.equals(completedId)) { reply.accept(409); return; }
            if (completedSwipe == null) { reply.accept(422); return; }
            completedSwipe.save(service.getSharedPreferences("photoSwipe", 0));
            reply.accept(204);
            return;
        }
        boolean start = type.equals("start");
        if ((start ? active() : !id.equals(owner)) || busy) { reply.accept(409); return; }
        if (start) {
            owner = id;
            startX = pointer.x;
            startY = pointer.y;
            started = SystemClock.uptimeMillis();
        }
        pointer.showUntilIdle();
        main.removeCallbacks(timeout);
        main.postDelayed(timeout, 2500);
        if (type.equals("hold")) { reply.accept(204); return; }
        if (type.equals("move")) pointer.move(dx, dy);
        int[] origin = new int[2];
        pointer.getLocationOnScreen(origin);
        boolean end = type.equals("end");
        PhotoSwipe swipe = end ? completedPhotoSwipe(pointer) : null;
        segment(origin[0] + pointer.x, origin[1] + pointer.y, !end, code -> {
            if (end && code == 204) { completedId = id; completedSwipe = swipe; }
            reply.accept(code);
        });
    }

    private PhotoSwipe completedPhotoSwipe(PointerView pointer) {
        float width = pointer.getWidth() - 1, height = pointer.getHeight() - 1;
        float travel = Math.abs(pointer.x - startX);
        if (width < 1 || height < 1 || travel < 24 * pointer.scale() || travel <= Math.abs(pointer.y - startY)) return null;
        return new PhotoSwipe(startX / width, startY / height, pointer.x / width, pointer.y / height,
                SystemClock.uptimeMillis() - started);
    }

    void release() {
        if (active() && stroke != null && stroke.willContinue()) segment(x, y, false, ignored -> {});
    }

    private void segment(float endX, float endY, boolean keepDown, IntConsumer reply) {
        Path path = new Path();
        if (stroke == null) path.moveTo(endX, endY);
        else {
            path.moveTo(x, y);
            if (endX != x || endY != y) path.lineTo(endX, endY);
        }
        GestureDescription.StrokeDescription next = stroke == null
                ? new GestureDescription.StrokeDescription(path, 0, 32, keepDown)
                : stroke.continueStroke(path, 0, 32, keepDown);
        stroke = next;
        x = endX; y = endY; busy = true;
        GestureDescription gesture = new GestureDescription.Builder().addStroke(next).build();
        AccessibilityService.GestureResultCallback callback = new AccessibilityService.GestureResultCallback() {
            @Override public void onCompleted(GestureDescription g) { finish(true); }
            @Override public void onCancelled(GestureDescription g) { finish(false); }
            private void finish(boolean success) {
                if (stroke == next) {
                    busy = false;
                    if (!success || !keepDown) {
                        main.removeCallbacks(timeout);
                        owner = null;
                        stroke = null;
                    }
                }
                reply.accept(success ? 204 : 503);
            }
        };
        if (!service.dispatchGesture(gesture, callback, main)) callback.onCancelled(gesture);
    }
}
