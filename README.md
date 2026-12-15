# UGOOS Web Trackpad

Use a phone browser as a Wi-Fi trackpad, TV remote and optional keyboard for the UGOOS X5M Pro. The Android receiver serves the entire remote on your home network. After installation, the PC can be turned off.

**[Download WiFiTrackpad.apk](https://github.com/mat092011/ugoos-web-trackpad/releases/latest/download/WiFiTrackpad.apk)** · [Release notes](https://github.com/mat092011/ugoos-web-trackpad/releases/latest) · [Installation](#install-the-wi-fi-trackpad-receiver) · [Local preview](#try-the-local-preview)

The receiver requires Android 11 or later. Phone typing and directional navigation require compatible Android 13+ firmware. To update from 1.4, install the signed APK over the existing app and reload the phone page. The TV keeps its saved photo swipe.

**Use a trusted home network.** Anyone who can reach the receiver can control the TV while sharing is on. Phone typing is off by default. Keep passwords and private information out of the remote.

## Screenshots

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/screenshots/portrait.png" alt="Portrait phone remote with a trackpad above the D-pad and media controls" width="100%"></td>
    <td width="67%" align="center">
      <img src="docs/screenshots/landscape.png" alt="Landscape phone remote with the trackpad beside the TV controls" width="100%"><br>
      <img src="docs/screenshots/tv-setup.png" alt="Android receiver showing the QR code, sharing controls and optional phone typing" width="100%">
    </td>
  </tr>
</table>

The TV screenshot shows an emulator. Scan the QR code on your own TV to connect.

## Install the Wi-Fi Trackpad receiver

1. Open the signed **WiFiTrackpad.apk** download in the **TV box’s browser**. If installation from this source is blocked, select **Settings → Allow from this source** for the browser or file manager that opened the APK. Press **Back → Install**. If the dialog closed, reopen the APK in **Downloads**. You can turn off that source permission afterward. [Android installation permissions](https://support.google.com/pixelphone/answer/7391672)
2. Launch **Wi-Fi Trackpad → Open Accessibility**. Select **Wi-Fi Trackpad** under downloaded or installed services and turn it on. If Android marks this setting as restricted and offers an override, open **Settings → Apps → Wi-Fi Trackpad → More → Allow restricted settings**, then return to Accessibility. Menu names vary by firmware. [Android’s restricted settings guide](https://support.google.com/android/answer/12623953)
3. Return to **Wi-Fi Trackpad**. Scan the **QR code** with a phone on the same home network, or open the displayed address in Safari or Chrome. The QR code is generated on the TV and uses its numeric address. The receiver accepts everyone who can reach its Wi-Fi or Ethernet address. There is no account, PIN, or per-phone approval.
4. Press **Home** on the stock remote to open the app you want to control. Slide one finger on the phone to move the arrow, tap briefly to click at its tip, and slide two fingers up or down to scroll the content under it. All phones share one pointer.

### Bookmark the TV on your home network

With sharing on, the receiver advertises `ugoos.local` over multicast DNS on the TV’s active Wi-Fi or Ethernet connection. Open the full URL shown on the TV, including `http://`. On firmware that allows the app to use port 80, the address is `http://ugoos.local`. Otherwise use `http://ugoos.local:8765`. You can bookmark that name even if the router changes the TV's IP address.

If another device already uses the name, use the name the app displays. If your phone or router cannot resolve local names, open the numeric address underneath. The PC only serves the installer.

### Phone controls in version 2.0

Install the signed update over the existing receiver and reload the page on your phone. The update keeps the TV’s saved photo swipe. The browser remembers its preferences for each address you use.

| To do this | On the phone |
| --- | --- |
| Move the pointer | Slide one finger anywhere on the pad. Lift and start again for more travel. The small arrow tracks the TV pointer’s relative position. |
| Click or long-press | Tap briefly or hold still for 0.6 seconds. TV apps can take a moment to respond to a long press. |
| Find the arrow | Tap the crosshair to move it to the center of the screen. The TV hides it after three idle seconds and remembers its position. |
| Scroll | Slide two fingers vertically, use a mouse wheel over the pad, or enable **Settings → One-finger scroll strip** and start a swipe on the right edge. |
| Drag | Position the arrow, turn on **Drag**, touch the pad, slide, then lift to drop. Turn off **Drag** to resume normal tapping and scrolling. |
| Navigate or adjust volume | Tap **Back**, **Home**, an arrow, **OK**, **−**, **+** or mute. Hold arrows or volume buttons to repeat. Slide off a button to stop repeating. |
| Control media | Use previous track, play/pause and next track with the active player. Support depends on the app. |
| Get more space | Use the expand button in the pad toolbar. Tap it again to restore the remote. For a permanent change, turn off **Show feed shortcuts** in Settings. |

**Settings** also has pointer and scroll speed, reverse scrolling, tap and hold controls, a light theme, and vibration on supported browsers. **Reset preferences** resets this browser’s settings. It leaves the TV’s photo swipe alone. Open **Help → Keyboard shortcuts** for desktop keys.

**Feed shortcuts.** Next post swipes up and the up-arrow button goes back. Next photo swipes left across the center by default. The left-arrow button reverses that swipe. To train both photo buttons for a TikTok carousel, position the pointer on the picture, enable **Drag**, and swipe horizontally until the dots advance once. Lift, tap **Photo swipe** below the pad, and select **Use last drag for Next photo**. This turns Drag off and stores the start, end and duration on the TV for all phones. You can also use **Settings → Photo swipe settings** to save or restore the default.

**Typing is optional and off by default.** On Android 13 or later, select **Enable phone typing** in the TV app. Select an editable field in the TV app you want to use, then press the keyboard icon on the phone. **Send text** inserts one line of up to 256 UTF-16 code units. **Backspace** and **Enter on TV** act directly on that field. Use **Disable phone typing** in the TV app to turn this feature off.

Use typing only on a trusted network. Anyone who can reach the receiver can send these commands while sharing and typing are enabled. The receiver uses plain HTTP, so avoid passwords and private information. It rejects fields Android marks as passwords. It sends text in a request body, never in the address, and does not log the text, read surrounding text or access the clipboard. Some apps use custom input fields that ignore these commands. [Android accessibility input method](https://developer.android.com/reference/android/accessibilityservice/InputMethod.AccessibilityInputConnection)

The service uses [accessibility gestures](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService#dispatchGesture(android.accessibilityservice.GestureDescription,%20android.accessibilityservice.AccessibilityService.GestureResultCallback,%20android.os.Handler)) with window content retrieval disabled. D-pad actions require compatible Android 13+ firmware. [Media keys](https://developer.android.com/reference/android/media/AudioManager#dispatchMediaKeyEvent(android.view.KeyEvent)) depend on an active player. For fixed-volume boxes, use the TV or sound system’s volume control. Each drag reserves the shared pointer until release. If a dragging phone loses contact, the TV releases the touch after about 2.5 seconds.

**If a direction button highlights an item after a touch gesture**, Android has restored keyboard focus. Press the arrow again to move the highlight.

**If the connection drops**, check Wi-Fi and sharing. The phone retries automatically or you can tap **Retry now**. Commands waiting when a connection fails are discarded. After a network address change, scan the new QR code or use the local name. Guest Wi-Fi can isolate clients.

**To stop or remove the receiver**, open **Wi-Fi Trackpad → Stop sharing** on the box. This closes the listeners, disables phone input and removes the arrow. **Start sharing** restores sharing and the previous typing preference. To remove the app, turn off its Accessibility entry and uninstall **Wi-Fi Trackpad**.

**If Google Play Protect blocks installation because the app can request access to sensitive data**, leave Play Protect enabled. Google documents this warning for browser-downloaded APKs that declare an Accessibility service. Allowing the browser to install apps does not clear this separate block. The receiver needs that service to send taps and swipes to other TV apps. For a classification review, Google's appeal form asks for the package name (`local.trackpad.tv`), a contact email, and the SHA-256 of the exact APK uploaded to VirusTotal. Uploading the APK shares it outside your network. [Google’s explanation](https://developers.google.com/android/play-protect/warning-dev-guidance) · [Play Protect appeal form](https://support.google.com/googleplay/android-developer/contact/protectappeals)

### Build and serve the APK from Windows

Use a full JDK 17, Android SDK Platform 35, and Android Build Tools 35.0.0. Point `JAVA_HOME` and `ANDROID_HOME` at those installations, or pass `-Jdk` and `-Sdk` to the build script. From the project directory run

```powershell
.\receiver\build.ps1
node server.js --installer --host 192.168.1.100 --port 8767
```

Use your computer’s current private address for `--host`. Open the installer address printed by Node on the TV. It serves only the APK. Stop that download server with **Ctrl+C** when finished. The build produces `receiver/dist/WiFiTrackpad.apk` and verifies its signature. The signing key and its password are stored under `%LOCALAPPDATA%\ugoos-web-trackpad\signing` on the build computer. Keep these files private and retain them for updates.

The first build downloads checksum-pinned JmDNS, SLF4J and QR Code generator jars from Maven Central into `receiver/build/dependencies`. The app bundles the [Manrope font](https://fonts.google.com/specimen/Manrope) and license notices, including [JmDNS](https://github.com/jmdns/jmdns) and [Project Nayuki’s QR Code generator](https://www.nayuki.io/page/qr-code-generator-library). The browser makes no external font or script requests.

### Verify the receiver

Run `node --test` for gestures, motion scaling, keyboard shortcuts, command ordering, reconnection, privacy and the preview API. The Java checks exercise the same allowlisted command parser the APK uses. They cover origin and host checks, drag IDs, input validation, text limits and the cursor status response.

```powershell
New-Item -ItemType Directory -Force receiver/build/protocol-test | Out-Null
javac -d receiver/build/protocol-test receiver/src/LanServer.java receiver/test/LanServerTest.java
java -cp receiver/build/protocol-test local.trackpad.tv.LanServerTest
```

Open `/tv` on the receiver in the TV browser to check pointer movement, both tap targets, scrolling and optional text entry. Test the TV’s actual apps, a second phone, reconnecting after the phone sleeps, and **Stop sharing**. Check responsiveness on your own Wi-Fi. On the X5M Pro the original manual drag advanced a TikTok photo carousel while the default Next photo gesture missed it. Verify the saved forward and reverse swipes against the carousel dots on your box.

## Try the local preview

The preview uses Node.js 22+ with built-in modules only. It displays the same controls as the receiver and records events in a fake adapter. To try it from a phone, find your computer’s private IPv4 address with `ipconfig` on Windows and substitute it in this example.

```powershell
node server.js --host 192.168.1.100
```

1. On the same network open the printed address, then tap **Pair this device**.
2. Slide, tap, drag or try the buttons. **Activity** shows the last 64 commands from paired browsers, newest first. Moving right gives a positive ΔX and moving up gives a negative ΔY. Preview typing records only an action name. Your text stays in the browser.
3. Pair a second browser at the same address to watch the shared virtual pointer and event log. **Activity → Unpair this device** revokes the current session.

Any reachable browser can pair itself. Preview commands and events require a session cookie. Press **Ctrl+C** in the terminal to stop the server and clear all sessions and events. For actual TV control, use the receiver’s QR code or address.

## Test input on the TV

Open `/tv` on the project server in the **TV box’s browser**. This page observes the input Android delivers to that browser. The counters stay on the TV. Press **Reset** between methods.

1. With the remote or mouse, move left and right without clicking. Confirm by eye that the system arrow follows on the TV. Aim at targets A and B and check the hover label.
2. Click A, then B. Each target should increment once. Record the activation source shown by the browser.
3. Point inside the list and scroll down, then up. Record whether the rows move in both directions and whether the wheel counters increase. A remote key or touch gesture can scroll content while both wheel counters stay at zero.
4. Repeat in the Android Settings list to check behavior outside the browser. Note the Android version and build from the box’s About screen when comparing firmware. For a candidate that passes, repeat several short movements and try again after reconnecting. Record visible lag, missed clicks, and any extra setup needed.

### Observations on the X5M Pro

| Input method | Visible cursor on TV | Click under cursor | Scroll |
| --- | --- | --- | --- |
| Stock UGOOS remote in pointer mode | Passed in Android Settings. Tilting moved the arrow freely. | Passed in Settings. OK opened the row under the arrow. | Passed in the TV browser. The operator observed wheel counts and list position change during the down/up test. |
| PC virtual HID mouse (USB AOA) | Untested | Untested | Untested |
| PC virtual HID mouse (UHID) or SDK mouse over authorized ADB | Untested | Untested | Untested |

The stock remote establishes a physical reference for a future phone-to-TV adapter. The exact build, latency, and reconnect behavior have yet to be measured. On a Bluetooth-paired UR02, the ↖ button toggles air-mouse mode. [UR02 manual](https://ugoos.com/files/uploads/6270845f05e2882d8fb7968d77fb0dfd.pdf)

### Compare a PC input route

To test without debugging when a compatible PC-to-box data connection is available, try scrcpy’s USB accessory mode. Connect the UGOOS through its OTG data port with the device running normally. From the scrcpy folder, run `.\scrcpy.exe --otg --keyboard=disabled` with the UGOOS as the only attached Android device, then repeat the TV checks with the computer’s mouse or trackpad. Close scrcpy and unplug the cable when finished. Accessory mode support on this box still needs a hardware test. [scrcpy OTG mode](https://github.com/Genymobile/scrcpy/blob/v5.0.1/doc/otg.md)

For a computer-driven comparison, scrcpy supports a relative virtual HID mouse (UHID) and an absolute-coordinate Android API mouse (SDK). With an authorized device listed by `adb devices -l`, run one of the following from the scrcpy folder in PowerShell. Set `$deviceId` to the exact UGOOS serial from that list. Close the scrcpy window between runs. Watch the TV during each test. [scrcpy mouse modes](https://github.com/Genymobile/scrcpy/blob/v5.0.1/doc/mouse.md)

```powershell
.\scrcpy.exe -s $deviceId --mouse=uhid --keyboard=disabled --no-audio --no-clipboard-autosync
.\scrcpy.exe -s $deviceId --mouse=sdk --keyboard=disabled --no-audio --no-clipboard-autosync
```

For wireless pairing, use the box’s **Wireless debugging → Pair device with pairing code** screen if available. Run `.\adb.exe pair IP:PAIRING_PORT` and enter the code at the local prompt. If the device does not then appear in `.\adb.exe devices -l`, use `.\adb.exe connect IP:CONNECTION_PORT` with the separate address on the main Wireless debugging screen. After testing, close scrcpy, disconnect the device, and turn off wireless debugging if it was enabled for this test. The box can forget the paired workstation from the same menu. [Android wireless debugging](https://developer.android.com/tools/adb#wireless)

## License

The project code is available under the [MIT License](LICENSE). Bundled libraries and fonts retain their own [licenses and notices](receiver/licenses/).
