package local.trackpad.tv;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.util.Log;
import java.io.IOException;
import java.net.InetAddress;
import javax.jmdns.JmDNS;
import javax.jmdns.ServiceInfo;

/** Publishes the hostname on the same LAN interface as the HTTP listener. */
final class LocalName {
    private volatile JmDNS advertised;
    private JmDNS dns;
    private WifiManager.MulticastLock multicast;

    // open and close run in order on the service's name-registration worker.
    void open(Context context, InetAddress address, int port, boolean wifi) {
        try {
            if (wifi) {
                WifiManager manager = context.getSystemService(WifiManager.class);
                multicast = manager.createMulticastLock("Wi-Fi Trackpad local name");
                multicast.acquire();
            }
            dns = JmDNS.create(address, "ugoos");
            dns.registerService(ServiceInfo.create("_http._tcp.local.", "Wi-Fi Trackpad", port, "path=/"));
            advertised = dns;
        } catch (IOException | RuntimeException ex) {
            Log.w("WiFiTrackpad", "Could not advertise the local name", ex);
            close();
        }
    }

    String hostname() {
        JmDNS current = advertised;
        if (current == null) return null;
        String name = current.getHostName();
        return name.endsWith(".") ? name.substring(0, name.length() - 1) : name;
    }

    void close() {
        advertised = null;
        try { if (dns != null) dns.close(); }
        catch (IOException ex) { Log.w("WiFiTrackpad", "Closing local name", ex); }
        finally {
            dns = null;
            if (multicast != null && multicast.isHeld()) multicast.release();
            multicast = null;
        }
    }
}
