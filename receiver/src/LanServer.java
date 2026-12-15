package local.trackpad.tv;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Serves bundled assets and allowlisted same-origin input commands. */
final class LanServer implements Closeable {
    interface Input {
        int apply(LanServer source, String type, String dragId, int x, int y);
        default int keyboard(LanServer source, String action, String text) { return 422; }
        default String state() { return null; }
    }
    static final int PORT = 8765;
    private static final Pattern MOVE = Pattern.compile("/input/move/(-?[0-9]{1,4})/(-?[0-9]{1,4})");
    private static final Pattern SCROLL = Pattern.compile("/input/scroll/(-?[0-9]{1,4})");
    private static final Pattern BUTTON = Pattern.compile("/input/(tap|long-press|center|back|home|up|down|left|right|ok"
            + "|volume-up|volume-down|mute|play-pause|previous-track|next-track"
            + "|next-video|previous-video|next-photo|previous-photo|reset-photo)");
    private static final Pattern DRAG = Pattern.compile("/input/drag/([0-9a-f]{16})/(start|hold|end|save-photo|move/(-?[0-9]{1,4})/(-?[0-9]{1,4}))");
    private final ServerSocket listener;
    private final Input input;
    private final Map<String, byte[]> assets;
    private final String authority;
    private final Supplier<String> localName;
    private final ThreadPoolExecutor pool = new ThreadPoolExecutor(6, 6, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(12));

    LanServer(InetAddress address, int port, Map<String, byte[]> assets, Input input, Supplier<String> localName) throws IOException {
        this.assets = assets;
        this.input = input;
        this.localName = localName;
        listener = new ServerSocket();
        try {
            listener.setReuseAddress(true);
            listener.bind(new InetSocketAddress(address, port), 24);
        } catch (IOException ex) {
            listener.close();
            throw ex;
        }
        authority = authorityFor(address.getHostAddress());
    }

    String url() { return "http://" + authority; }

    private String authorityFor(String host) {
        return listener.getLocalPort() == 80 ? host : host + ":" + listener.getLocalPort();
    }

    String namedUrl() {
        String name = localName.get();
        return name == null ? null : "http://" + authorityFor(name);
    }

    void start() {
        new Thread(() -> {
            while (!listener.isClosed()) {
                try {
                    Socket socket = listener.accept();
                    try { pool.execute(() -> serve(socket)); }
                    catch (RejectedExecutionException ex) { socket.close(); }
                } catch (IOException ex) { if (listener.isClosed()) break; }
            }
        }, "Trackpad LAN").start();
    }

    public void close() {
        try { listener.close(); } catch (IOException ignored) {}
        // Queued connections still enter serve() to close their sockets.
        pool.shutdown();
    }

    private static String line(InputStream stream) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        for (int i = 0; i < 2048; i++) {
            int c = stream.read();
            if (c < 0) throw new IOException("Closed request");
            if (c == '\r' && stream.read() == '\n') return bytes.toString("US-ASCII");
            if (c < 32 || c > 126) throw new IOException("Invalid header");
            bytes.write(c);
        }
        throw new IOException("Header too long");
    }

    private void reply(OutputStream out, int code, String type, byte[] data) throws IOException {
        String reason;
        switch (code) {
            case 200: reason = "OK"; break;
            case 204: reason = "No Content"; break;
            case 400: reason = "Bad Request"; break;
            case 403: reason = "Forbidden"; break;
            case 404: reason = "Not Found"; break;
            case 409: reason = "Conflict"; break;
            case 422: reason = "Unprocessable Content"; break;
            default: reason = "Service Unavailable";
        }
        String state = code == 204 ? input.state() : null;
        String headers = "HTTP/1.1 " + code + " " + reason + "\r\nConnection: close\r\nCache-Control: no-store\r\n"
                + "X-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'\r\n"
                + (state == null ? "" : "X-Trackpad-State: " + state + "\r\n")
                + (code == 204 ? "" : "Content-Type: " + type + "\r\nContent-Length: " + data.length + "\r\n") + "\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        out.write(data);
    }

    private void serve(Socket socket) {
        try (Socket client = socket) {
            if (listener.isClosed()) return;
            client.setSoTimeout(2500);
            client.setTcpNoDelay(true);
            InputStream in = new BufferedInputStream(client.getInputStream());
            OutputStream out = client.getOutputStream();
            String[] request = line(in).split(" ", -1);
            Map<String, String> headers = new HashMap<>();
            for (int i = 0; ; i++) {
                String entry = line(in);
                if (entry.isEmpty()) break;
                int separator = entry.indexOf(':');
                if (i >= 32 || separator < 1) return;
                String name = entry.substring(0, separator).toLowerCase(Locale.ROOT);
                if (headers.put(name, entry.substring(separator + 1).trim()) != null) return;
            }
            byte[] empty = new byte[0];
            int result = 400;
            String host = headers.getOrDefault("host", "");
            String origin = "http://" + host;
            if (!authority.equalsIgnoreCase(host) && !origin.equalsIgnoreCase(namedUrl())) result = 403;
            else if (request.length == 3 && request[0].equals("GET")) {
                byte[] data = assets.get(request[1]);
                if (data != null) {
                    String type = request[1].endsWith(".js") ? "text/javascript" : request[1].endsWith(".css") ? "text/css" : "text/html";
                    reply(out, 200, request[1].endsWith(".woff2") ? "font/woff2" : type + "; charset=utf-8", data);
                    return;
                }
                result = request[1].equals("/status") ? 204 : 404;
            } else if (request.length == 3 && request[0].equals("POST")) {
                if (!origin.equalsIgnoreCase(headers.get("origin")) || !"1".equals(headers.get("x-trackpad"))) result = 403;
                else if (!headers.containsKey("transfer-encoding")) {
                    if (request[1].equals("/input/text")) result = readText(headers, in);
                    else if ("0".equals(headers.getOrDefault("content-length", "0"))) result = command(request[1]);
                }
            }
            reply(out, result, "text/plain", empty);
        } catch (IOException ignored) { /* Browser disconnected or sent an incomplete request. */ }
    }

    // Text is the only command with a body. Never put it in a URL, log, or response.
    private int readText(Map<String, String> headers, InputStream in) throws IOException {
        String length = headers.getOrDefault("content-length", "");
        if (!length.matches("[1-9][0-9]{0,3}") || Integer.parseInt(length) > 1024
                || !headers.getOrDefault("content-type", "").matches("(?i)text/plain(;\\s*charset=utf-8)?")) return 400;
        byte[] bytes = new byte[Integer.parseInt(length)];
        for (int offset = 0; offset < bytes.length;) {
            int n = in.read(bytes, offset, bytes.length - offset);
            if (n < 0) return 400;
            offset += n;
        }
        String text;
        try { text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString(); }
        catch (CharacterCodingException ex) { return 400; }
        if (text.length() > 256 || text.trim().isEmpty()) return 400;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (Character.isISOControl(c) || c == '\u2028' || c == '\u2029') return 400;
        }
        return input.keyboard(this, "text", text);
    }

    private int command(String path) {
        if (path.equals("/input/backspace") || path.equals("/input/enter")) {
            return input.keyboard(this, path.substring("/input/".length()), null);
        }
        Matcher button = BUTTON.matcher(path);
        if (button.matches()) return input.apply(this, button.group(1), null, 0, 0);
        Matcher move = MOVE.matcher(path);
        if (move.matches()) return input.apply(this, "move", null, Integer.parseInt(move.group(1)), Integer.parseInt(move.group(2)));
        Matcher scroll = SCROLL.matcher(path);
        if (scroll.matches()) return input.apply(this, "scroll", null, 0, Integer.parseInt(scroll.group(1)));
        Matcher drag = DRAG.matcher(path);
        if (drag.matches()) {
            if (drag.group(3) == null) return input.apply(this, drag.group(2), drag.group(1), 0, 0);
            return input.apply(this, "move", drag.group(1), Integer.parseInt(drag.group(3)), Integer.parseInt(drag.group(4)));
        }
        return 400;
    }
}
