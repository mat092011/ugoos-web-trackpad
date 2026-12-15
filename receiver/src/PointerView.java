package local.trackpad.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;

final class PointerView extends View {
    private static final long IDLE_TIMEOUT_MS = 3000;
    private final Runnable hideWhenIdle = () -> setAlpha(0f);
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path arrow = new Path();
    float x, y;
    // HTTP workers read only this immutable snapshot, never the Android View coordinates.
    volatile String position = "5000,5000";

    PointerView(Context context) {
        super(context);
        arrow.moveTo(1, 1);
        arrow.lineTo(3, 27);
        arrow.lineTo(10, 20);
        arrow.lineTo(16, 31);
        arrow.lineTo(21, 28);
        arrow.lineTo(15, 17);
        arrow.lineTo(25, 16);
        arrow.close();
        paint.setStrokeJoin(Paint.Join.ROUND);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    void showUntilIdle() {
        setAlpha(1f);
        removeCallbacks(hideWhenIdle);
        postDelayed(hideWhenIdle, IDLE_TIMEOUT_MS);
    }

    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        showUntilIdle();
    }

    @Override protected void onDetachedFromWindow() {
        removeCallbacks(hideWhenIdle);
        super.onDetachedFromWindow();
    }

    @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        x = oldW > 0 ? x * w / oldW : w / 2f;
        y = oldH > 0 ? y * h / oldH : h / 2f;
        clamp();
    }

    float scale() { return Math.max(1f, Math.min(4f, Math.max(getWidth(), getHeight()) / 960f)); }

    void center() {
        x = getWidth() / 2f;
        y = getHeight() / 2f;
        clamp();
        invalidate();
    }

    void move(int dx, int dy) {
        x += dx * scale();
        y += dy * scale();
        clamp();
        invalidate();
    }

    private void clamp() {
        x = Math.max(0, Math.min(getWidth() - 1, x));
        y = Math.max(0, Math.min(getHeight() - 1, y));
        position = Math.round(x * 10000 / Math.max(1, getWidth() - 1)) + ","
                + Math.round(y * 10000 / Math.max(1, getHeight() - 1));
    }

    @Override protected void onDraw(Canvas canvas) {
        canvas.save();
        canvas.translate(x, y);
        float scale = Math.max(0.8f, getResources().getDisplayMetrics().density);
        // Keep the tip on the target, even on the last row or column of pixels.
        canvas.scale(x + 27 * scale >= getWidth() ? -scale : scale,
                y + 33 * scale >= getHeight() ? -scale : scale);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(Color.WHITE);
        canvas.drawPath(arrow, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(Color.rgb(23, 42, 29));
        paint.setStrokeWidth(2);
        canvas.drawPath(arrow, paint);
        canvas.restore();
    }
}
