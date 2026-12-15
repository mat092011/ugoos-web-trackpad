package local.trackpad.tv;

import android.content.SharedPreferences;
import android.graphics.Path;

/** Coordinates are fractions of the overlay, so a saved swipe follows display resizing. */
final class PhotoSwipe {
    final float fromX, fromY, toX, toY;
    final int duration;

    PhotoSwipe(float fromX, float fromY, float toX, float toY, long duration) {
        this.fromX = fromX; this.fromY = fromY;
        this.toX = toX; this.toY = toY;
        this.duration = (int) Math.max(80, Math.min(duration, 1000));
    }

    void save(SharedPreferences prefs) {
        prefs.edit().putFloat("fromX", fromX).putFloat("fromY", fromY)
                .putFloat("toX", toX).putFloat("toY", toY).putInt("duration", duration).apply();
    }

    static PhotoSwipe load(SharedPreferences prefs) {
        if (!prefs.contains("duration")) return null;
        return new PhotoSwipe(prefs.getFloat("fromX", 0), prefs.getFloat("fromY", 0),
                prefs.getFloat("toX", 0), prefs.getFloat("toY", 0), prefs.getInt("duration", 215));
    }

    void draw(Path path, int[] origin, int width, int height) {
        path.moveTo(origin[0] + fromX * (width - 1), origin[1] + fromY * (height - 1));
        path.lineTo(origin[0] + toX * (width - 1), origin[1] + toY * (height - 1));
    }
}
