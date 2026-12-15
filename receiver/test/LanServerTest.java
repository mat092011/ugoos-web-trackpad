package local.trackpad.tv;

import java.net.InetAddress;
import java.net.URI;
import java.net.Socket;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.nio.charset.StandardCharsets;

/** Exercises the APK's actual command parser against a recording input adapter on loopback. */
public final class LanServerTest {
    private static final HttpClient client = HttpClient.newHttpClient();

    private static void check(String url, String command, String origin, int expected) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(url + "/input/" + command))
                .header("Origin", origin).header("X-Trackpad", "1")
                .POST(HttpRequest.BodyPublishers.noBody()).build();
        int status = client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
        if (status != expected) throw new AssertionError(command + " returned " + status + ", expected " + expected);
    }

    private static void checkText(String url, String origin, String contentType, byte[] data, int expected) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(url + "/input/text"))
                .header("Origin", origin).header("X-Trackpad", "1").header("Content-Type", contentType)
                .POST(HttpRequest.BodyPublishers.ofByteArray(data)).build();
        HttpResponse<byte[]> response = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() != expected || response.body().length != 0) {
            throw new AssertionError("Unexpected text response " + response.statusCode());
        }
    }

    public static void main(String[] args) throws Exception {
        List<String> recorded = Collections.synchronizedList(new ArrayList<>());
        AtomicReference<String> alias = new AtomicReference<>("ugoos.local");
        LanServer.Input input = new LanServer.Input() {
            @Override public int apply(LanServer source, String type, String id, int x, int y) {
                recorded.add(type + "/" + id + "/" + x + "/" + y);
                return 204;
            }
            @Override public int keyboard(LanServer source, String action, String text) {
                recorded.add(action + "/" + text);
                return 204;
            }
            @Override public String state() { return "2500,7500,on,custom"; }
        };
        try (LanServer server = new LanServer(InetAddress.getByName("127.0.0.1"), 0,
                java.util.Map.of("/", new byte[0], "/manrope.woff2", new byte[]{1, 2}), input, alias::get)) {
            server.start();
            String url = server.url();
            List<String> expected = new ArrayList<>();
            HttpResponse<Void> status = client.send(HttpRequest.newBuilder(URI.create(url + "/status")).build(),
                    HttpResponse.BodyHandlers.discarding());
            if (status.statusCode() != 204 || !status.headers().firstValue("X-Trackpad-State").orElse("").equals(input.state())) {
                throw new AssertionError("Missing or incorrect pointer state");
            }
            HttpResponse<Void> font = client.send(HttpRequest.newBuilder(URI.create(url + "/manrope.woff2")).build(),
                    HttpResponse.BodyHandlers.discarding());
            if (!font.headers().firstValue("Content-Type").orElse("").equals("font/woff2")) throw new AssertionError("Font type");
            for (String key : List.of("tap", "long-press", "center", "back", "home", "left", "right", "up", "down", "ok",
                    "volume-up", "volume-down", "mute", "play-pause", "next-track", "previous-track",
                    "next-video", "next-photo", "previous-photo", "previous-video", "reset-photo")) {
                check(url, key, url, 204);
                expected.add(key + "/null/0/0");
            }
            String id = "1234567890abcdef";
            for (String segment : List.of("start", "move/24/-5", "hold", "end", "save-photo")) {
                check(url, "drag/" + id + "/" + segment, url, 204);
            }
            expected.addAll(List.of("start/" + id + "/0/0", "move/" + id + "/24/-5", "hold/" + id + "/0/0", "end/" + id + "/0/0", "save-photo/" + id + "/0/0"));
            check(url, "move/-9999/9999", url, 204);
            check(url, "scroll/-82", url, 204);
            expected.addAll(List.of("move/null/-9999/9999", "scroll/null/0/-82"));
            for (String bad : List.of("next-video/2", "next-photo/2", "key/99", "drag/x/start", "drag/" + id + "/move/1.5/3",
                    "drag/" + id + "/move/99999/0", "text", "text/hello", "move/40000/10", "scroll/3.5", "mute/5")) {
                check(url, bad, url, 400);
            }
            String sample = "K\u00f6ln \u65e5\u672c\u8a9e \ud83c\udfb5";
            byte[] data = sample.getBytes(StandardCharsets.UTF_8);
            checkText(url, url, "text/plain;charset=UTF-8", data, 204);
            expected.add("text/" + sample);
            check(url, "enter", url, 204);
            check(url, "backspace", url, 204);
            check(url, "enter/2", url, 400);
            check(url, "backspace", "http://example.invalid", 403);
            expected.addAll(List.of("enter/null", "backspace/null"));
            checkText(url, "http://example.invalid", "text/plain", data, 403);
            checkText(url, url, "application/json", data, 400);
            checkText(url, url, "text/plain;charset=latin1", data, 400);
            checkText(url, url, "text/plain", new byte[]{(byte) 0xC3, 0x28}, 400);
            for (String bad : List.of("", "   ", "a\nb", "a\rb", "a\u0000b", "a\u2028b", "a".repeat(257), "a".repeat(1025))) {
                checkText(url, url, "text/plain", bad.getBytes(StandardCharsets.UTF_8), 400);
            }
            check(url, "home", "http://example.invalid", 403);
            check(url, "next-photo", "http://example.invalid", 403);
            URI bound = URI.create(url);
            String named = URI.create(server.namedUrl()).getAuthority();
            viaHost(bound, "GET /", named, "", 200);
            viaHost(bound, "POST /input/text", named, "", 403);
            viaHost(bound, "POST /input/tap", named, "http://" + named, 204);
            expected.add("tap/null/0/0");
            viaHost(bound, "POST /input/tap", named, url, 403);
            viaHost(bound, "POST /input/tap", bound.getAuthority(), "http://" + named, 403);
            viaHost(bound, "GET /status", "unknown.local:" + bound.getPort(), "", 403);
            alias.set("ugoos-2.local");
            viaHost(bound, "GET /status", named, "", 403);
            viaHost(bound, "GET /status", "ugoos-2.local:" + bound.getPort(), "", 204);
            alias.set(null);
            viaHost(bound, "GET /status", bound.getAuthority(), "", 204);
            if (!recorded.equals(expected)) throw new AssertionError("Unexpected commands: " + recorded);
        }
        System.out.println("Receiver command checks passed.");
    }

    private static void viaHost(URI bound, String request, String host, String origin, int code) throws Exception {
        try (Socket socket = new Socket(bound.getHost(), bound.getPort())) {
            String headers = request + " HTTP/1.1\r\nHost: " + host + "\r\nOrigin: " + origin + "\r\nX-Trackpad: 1\r\n\r\n";
            socket.getOutputStream().write(headers.getBytes(StandardCharsets.US_ASCII));
            String response = new String(socket.getInputStream().readAllBytes(), StandardCharsets.US_ASCII);
            if (!response.startsWith("HTTP/1.1 " + code + " ")) throw new AssertionError(request + " via " + host + ": " + response);
        }
    }
}
