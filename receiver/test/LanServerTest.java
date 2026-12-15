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

    public static void main(String[] args) throws Exception {
        List<String> recorded = Collections.synchronizedList(new ArrayList<>());
        AtomicReference<String> alias = new AtomicReference<>("ugoos.local");
        try (LanServer server = new LanServer(InetAddress.getByName("127.0.0.1"), 0, Collections.singletonMap("/", new byte[0]),
                (source, type, id, x, y) -> { recorded.add(type + "/" + id + "/" + x + "/" + y); return 204; }, alias::get)) {
            server.start();
            String url = server.url();
            List<String> expected = new ArrayList<>();
            for (String key : List.of("tap", "back", "home", "left", "right", "up", "down", "ok",
                    "volume-up", "volume-down", "next-video", "next-photo", "next-photo", "next-video")) {
                check(url, key, url, 204);
                expected.add(key + "/null/0/0");
            }
            String id = "1234567890abcdef";
            for (String segment : List.of("start", "move/24/-5", "hold", "end", "save-photo")) {
                check(url, "drag/" + id + "/" + segment, url, 204);
            }
            expected.addAll(List.of("start/" + id + "/0/0", "move/" + id + "/24/-5", "hold/" + id + "/0/0", "end/" + id + "/0/0", "save-photo/" + id + "/0/0"));
            for (String bad : List.of("next-video/2", "next-photo/2", "key/99", "drag/x/start", "drag/" + id + "/move/1.5/3", "drag/" + id + "/move/99999/0")) {
                check(url, bad, url, 400);
            }
            check(url, "home", "http://example.invalid", 403);
            check(url, "next-photo", "http://example.invalid", 403);
            URI bound = URI.create(url);
            String named = URI.create(server.namedUrl()).getAuthority();
            viaHost(bound, "GET /", named, "", 200);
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
