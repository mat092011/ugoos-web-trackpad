package local.trackpad.tv;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.InputMethod;
import android.text.InputType;
import android.view.KeyEvent;
import android.view.inputmethod.EditorInfo;

/** Loaded only on Android 13+ when the owner enables typing on the TV. */
final class PhoneKeyboard {
    static int send(AccessibilityService service, String action, String text) {
        InputMethod method = service.getInputMethod();
        if (method == null) return 422;
        EditorInfo editor = method.getCurrentInputEditorInfo();
        InputMethod.AccessibilityInputConnection connection = method.getCurrentInputConnection();
        if (editor == null || connection == null || editor.inputType == InputType.TYPE_NULL) return 409;
        int kind = editor.inputType & (InputType.TYPE_MASK_CLASS | InputType.TYPE_MASK_VARIATION);
        switch (kind) {
            case InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD:
            case InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD:
            case InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD:
            case InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD:
                return 422;
        }
        // Never query surrounding text or take key codes from the client.
        int key;
        switch (action) {
            case "text":
                connection.commitText(text, 1, null);
                return 204;
            case "backspace": key = KeyEvent.KEYCODE_DEL; break;
            case "enter": key = KeyEvent.KEYCODE_ENTER; break;
            default: return 400;
        }
        KeyEvent down = new KeyEvent(KeyEvent.ACTION_DOWN, key);
        connection.sendKeyEvent(down);
        connection.sendKeyEvent(KeyEvent.changeAction(down, KeyEvent.ACTION_UP));
        return 204;
    }
}
