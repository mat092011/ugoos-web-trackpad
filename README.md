# UGOOS Web Trackpad

Turn an Android or iPhone browser into a mouse and basic remote for the UGOOS X5M Pro running Android 15. The phone and TV box are on the same home network. No public hosting, cloud account, or internet-exposed control endpoint.

## Install the Wi-Fi Trackpad receiver

1. Open the signed **WiFiTrackpad.apk** download in the **TV box’s browser**. If installation from this source is blocked, select **Settings → Allow from this source** for the browser or file manager that opened the APK. Press **Back → Install**. If the dialog closed, reopen the APK in **Downloads**. You can turn off that source permission afterward. [Android installation permissions](https://support.google.com/pixelphone/answer/7391672)
2. Launch **Wi-Fi Trackpad → Open Accessibility**. Select **Wi-Fi Trackpad** under downloaded or installed services and turn it on. If Android marks this setting as restricted and offers an override, open **Settings → Apps → Wi-Fi Trackpad → More → Allow restricted settings**, then return to Accessibility. Menu names vary by firmware. [Android’s restricted settings guide](https://support.google.com/android/answer/12623953)
3. Return to **Wi-Fi Trackpad**. Open the **address shown on the TV** in Safari or Chrome on any phone on the same home network. The receiver accepts everyone who can reach its Wi-Fi or Ethernet address. There is no account, PIN, or per-phone approval.
4. Press **Home** on the stock remote to open the app you want to control. Slide one finger on the phone to move the arrow, tap briefly to click at its tip, and slide two fingers up or down to scroll the content under it. All phones share one pointer. The PC can be turned off after installation.

### Bookmark the TV on your home network

With sharing on, the receiver advertises `ugoos.local` over multicast DNS on the TV’s active Wi-Fi or Ethernet connection. Open the full URL shown on the TV, including `http://`. On firmware that allows the app to use port 80, the address is `http://ugoos.local`. Otherwise use `http://ugoos.local:8765`. You can bookmark that name even if the router changes the TV's IP address.

If another device already uses the name, use the name the app displays. If your phone or router cannot resolve local names, open the numeric address underneath. The PC only serves the installer.

### Phone controls in version 1.4

Install the signed update over the existing receiver and reload the receiver address on the phone.

- **Drag mode** lets you grab an item under the TV arrow. First position the arrow, turn on **Drag mode**, then touch the pad, slide, and lift to drop. Switch drag mode off to resume ordinary tapping and two-finger scrolling. Other phones can use the pointer again once the drag ends. If the dragging phone loses contact with the receiver, the receiver releases the touch after about 2.5 seconds.
- In the TikTok feed, **Next post** swipes up to the following post. **Next photo** defaults to a leftward swipe in the center of the display. To set it for your layout, place the arrow over the picture, turn on **Drag mode**, and drag until the dots advance one place. On that phone, tap **Use last drag for Next photo**. The TV remembers the swipe’s start, end and duration for all phones and reuses it when you tap **Next photo**. You can turn Drag mode off and move the arrow elsewhere afterward.
- **Back**, **Home**, and **↑ ↓ ← → / OK** use Android navigation actions. Directional actions require firmware that provides the Android 13+ D-pad actions.
- **Volume − / +** adjusts the box’s media volume by one step per press. If the box uses fixed volume, use the TV or sound system’s volume control.

The arrow hides after three seconds without trackpad input. Its position is preserved, and the next move, tap, or scroll shows it again. Clicks and scrolling use Android accessibility touch gestures, so apps receive taps and swipes. The service requests gesture capability and does not request access to the contents of windows. Apps that ignore touch may still require the stock remote. [Android gesture API](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService#dispatchGesture(android.accessibilityservice.GestureDescription,%20android.accessibilityservice.AccessibilityService.GestureResultCallback,%20android.os.Handler))

Open **Wi-Fi Trackpad → Stop sharing** on the box to close the listener and remove the arrow. **Start sharing** resumes it. To remove the receiver, turn off its Accessibility entry and uninstall **Wi-Fi Trackpad**. After a Wi-Fi address change, reopen the TV app for the new address. If a phone cannot reach it, check both devices are on the same reachable LAN; guest Wi-Fi may isolate clients.

**If Google Play Protect blocks installation because the app can request access to sensitive data**, leave Play Protect enabled. Google documents this warning for browser-downloaded APKs that declare an Accessibility service. Allowing the browser to install apps does not clear this separate block. The receiver needs that service to send taps and swipes to other TV apps. For a classification review, Google's appeal form asks for the package name (`local.trackpad.tv`), a contact email, and the SHA-256 of the exact APK uploaded to VirusTotal. Uploading the APK shares it outside your network. [Google’s explanation](https://developers.google.com/android/play-protect/warning-dev-guidance) · [Play Protect appeal form](https://support.google.com/googleplay/android-developer/contact/protectappeals)

### Build and serve the APK from Windows

Use a full JDK 17, Android SDK Platform 35, and Android Build Tools 35.0.0. Point `JAVA_HOME` and `ANDROID_HOME` at those installations, or pass `-Jdk` and `-Sdk` to the build script. From the project directory run

```powershell
.\receiver\build.ps1
node server.js --installer --host 192.168.1.100 --port 8767
```

Use your computer’s current private address for `--host`. Open the installer address printed by Node on the TV. It serves only the APK. Stop that download server with **Ctrl+C** when finished. The build produces `receiver/dist/WiFiTrackpad.apk` and verifies its signature. The signing key and its password are stored under `%LOCALAPPDATA%\ugoos-web-trackpad\signing` on the build computer. Keep these files private and retain them for updates.

The first build downloads checksum-pinned JmDNS and SLF4J jars from Maven Central into `receiver/build/dependencies`. The APK includes both libraries and their license notices. [JmDNS](https://github.com/jmdns/jmdns)

### Verify the receiver

Run `node --test` for phone gesture recognition and the existing fake adapter API. For an end-to-end check, open `/tv` at the receiver address in the **TV browser**, then use the touchpad page on a **phone**. Check that the arrow moves, both targets count taps, and the list position changes in both directions. The receiver scrolls using swipes, so the wheel counters can stay at zero. Also try Android Settings, a second phone, and **Stop sharing**.

On the X5M Pro, the user confirmed that **Next post** and a manual drag across a TikTok photo carousel work. The default **Next photo** gesture missed that carousel. The Android 15 emulator test for 1.4 opened the phone page at `http://ugoos.local:8765`, saved a manual drag, moved the pointer, then checked that **Next photo** reproduced both endpoints within three pixels. **Next post** still swiped upward. The same run checked pointer movement, tap, scroll, idle hiding, drag, D-pad, volume, Back and Home. On the box, check that tapping the calibrated **Next photo** advances the row of dots by one.

To run the APK command-parser checks with a recording input adapter on a JDK 17 machine, run the following in the project directory. The suite covers all button routes, drag sequences, malformed commands, and rejection of cross-origin input.

```powershell
New-Item -ItemType Directory -Force receiver/build/protocol-test | Out-Null
javac -d receiver/build/protocol-test receiver/src/LanServer.java receiver/test/LanServerTest.java
java -cp receiver/build/protocol-test local.trackpad.tv.LanServerTest
```

## Try the fake adapter

Run the server on a computer connected to your home network. It requires Node.js 22 or newer and uses only built-in modules. On Windows, run `ipconfig` and find the IPv4 address of the Wi-Fi or Ethernet adapter connected to your home router. From this project directory, start the server with that address. For example, on a computer with address `192.168.1.100`, run

```powershell
node server.js --host 192.168.1.100
```

1. Open the printed HTTP address in your phone browser while connected to the same home network.
2. Tap **Pair this device**, then swipe with one finger inside **Touch surface**.
3. Watch the **Fake adapter** table. A swipe to the right gives a positive ΔX and a swipe up gives a negative ΔY. Lift your finger to start a new swipe from anywhere on the surface.
4. To watch from a computer, open the same address and pair that browser too. All paired browsers see the latest 64 movement events, newest first. The device number identifies the sender.

Anyone who can reach the LAN address can pair without an account, password, or host approval. Pairing sets a session cookie in that browser. The movement endpoint and event table require this cookie. Pairing here grants access to the in-memory fake adapter. For actual TV input use the address displayed by the Android receiver.

For a single-computer trial, run `node server.js` and open `http://127.0.0.1:8765/`. For the API tests, run `node --test`. They cover two independently paired browsers, refusal of unpaired movement, and command validation. Physical testing still needs a phone on Wi-Fi to confirm LAN reachability and touch behavior in its browser.

To stop a foreground server, press **Ctrl+C** in its terminal. Stopping the process clears the event history and pairing sessions. Restart with the current LAN address and pair again. The server installs no service and makes no network configuration changes.

## Test input on the TV

Open `/tv` on the project server in the **TV box’s browser**. This page observes the input Android delivers to that browser. The counters stay on the TV. Reload between methods.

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

## MVP
- Mobile touchpad: relative pointer motion, tap to click, two-finger scroll, and a drag mode.
- Basic TV controls: Back, Home, volume, and directional navigation.
- Separate the web UI from the device-input adapter. Start with a fake adapter that shows events, then compare supported Android input routes on this firmware. Prefer the least-privileged route that meets latency and reliability requirements; do not assume that ADB input can move a visible cursor.
- Allow any browser on the home network to pair itself explicitly for the fake adapter. Validate all commands, reject arbitrary command execution, bind to the intended private interface only, and do not enable unauthenticated ADB, change router/firewall settings, or introduce persistent privileged services during development.

## Definition of done
Automate the gesture and API checks with the fake adapter, including rejection of unpaired requests. Document setup, rollback, and what requires a physical test. Then verify pointer motion, click, scrolling, latency, and reconnect from a phone on Wi-Fi against the actual TV box. Keep the build local; no remote repository is required.
