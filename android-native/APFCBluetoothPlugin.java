package com.apfc.monitor;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(name = "APFCBluetooth")
public class APFCBluetoothPlugin extends Plugin {
    private static final UUID SPP_UUID =
            UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private BluetoothAdapter adapter;
    private BluetoothSocket activeSocket;
    private OutputStream activeOut;
    private Thread readerThread;
    private volatile boolean keepReading = false;
    private volatile boolean scanning = false;
    private String activeAddress = "";
    private String activeName = "";
    private BroadcastReceiver discoveryReceiver;

    @Override
    public void load() {
        adapter = BluetoothAdapter.getDefaultAdapter();
    }

    private boolean hasBtPermissions() {
        Context ctx = getContext();
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            boolean connectOk = ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT)
                    == PackageManager.PERMISSION_GRANTED;
            boolean scanOk = ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_SCAN)
                    == PackageManager.PERMISSION_GRANTED;
            return connectOk && scanOk;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private void triggerPermissionDialog() {
        if (getActivity() == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            List<String> needed = new ArrayList<>();
            if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT)
                    != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.BLUETOOTH_CONNECT);
            }
            if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_SCAN)
                    != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.BLUETOOTH_SCAN);
            }
            if (!needed.isEmpty()) {
                ActivityCompat.requestPermissions(
                        getActivity(),
                        needed.toArray(new String[0]),
                        MainActivity.REQ_BT_PERMS
                );
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{Manifest.permission.ACCESS_FINE_LOCATION},
                        MainActivity.REQ_BT_PERMS
                );
            }
        }
    }

    private void emitState(String state, String address, String name, String message) {
        JSObject obj = new JSObject();
        obj.put("state", state);
        if (address != null) obj.put("address", address);
        if (name != null) obj.put("name", name);
        if (message != null) obj.put("message", message);
        notifyListeners("btState", obj);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("supported", adapter != null);
        boolean enabled = false;
        try {
            enabled = adapter != null && adapter.isEnabled();
        } catch (SecurityException ignored) {
            enabled = false;
        }
        ret.put("enabled", enabled);
        ret.put("hasPermissions", hasBtPermissions());
        ret.put("connected", activeSocket != null && activeSocket.isConnected());
        ret.put("address", activeAddress);
        ret.put("name", activeName);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        boolean already = hasBtPermissions();
        if (!already) {
            triggerPermissionDialog();
        }
        JSObject ret = new JSObject();
        ret.put("granted", already);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void enableBluetooth(PluginCall call) {
        JSObject ret = new JSObject();
        if (adapter == null) {
            ret.put("requested", false);
            ret.put("enabled", false);
            call.resolve(ret);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !hasBtPermissions()) {
            triggerPermissionDialog();
            ret.put("requested", true);
            ret.put("enabled", false);
            call.resolve(ret);
            return;
        }
        if (getActivity() == null) {
            ret.put("requested", false);
            ret.put("enabled", false);
            call.resolve(ret);
            return;
        }
        try {
            if (adapter.isEnabled()) {
                ret.put("requested", false);
                ret.put("enabled", true);
                call.resolve(ret);
                return;
            }
            Intent enableBtIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
            getActivity().startActivity(enableBtIntent);
            ret.put("requested", true);
            ret.put("enabled", false);
            call.resolve(ret);
        } catch (Exception e) {
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
            } catch (Exception ignored) {
            }
            ret.put("requested", true);
            ret.put("enabled", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void openBluetoothSettings(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open Bluetooth settings: " + e.getMessage());
        }
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void getPairedDevices(PluginCall call) {
        if (adapter == null) {
            call.reject("Bluetooth is not supported on this device");
            return;
        }
        if (!hasBtPermissions()) {
            triggerPermissionDialog();
            call.reject("Bluetooth permissions required. Please allow Nearby Devices permission and try again.");
            return;
        }
        try {
            if (!adapter.isEnabled()) {
                call.reject("Bluetooth is turned OFF. Please enable Bluetooth first.");
                return;
            }
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            JSArray list = new JSArray();
            if (bonded != null) {
                for (BluetoothDevice dev : bonded) {
                    JSObject item = new JSObject();
                    String devName = dev.getName();
                    item.put("name", (devName != null && !devName.isEmpty()) ? devName : "Bluetooth Device");
                    item.put("address", dev.getAddress());
                    item.put("paired", true);
                    list.put(item);
                }
            }
            JSObject ret = new JSObject();
            ret.put("devices", list);
            call.resolve(ret);
        } catch (SecurityException se) {
            call.reject("Bluetooth permission denied: " + se.getMessage());
        } catch (Exception e) {
            call.reject("Failed to read paired devices: " + e.getMessage());
        }
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void startScan(PluginCall call) {
        if (adapter == null) {
            call.reject("Bluetooth is not supported on this device");
            return;
        }
        if (!hasBtPermissions()) {
            triggerPermissionDialog();
            call.reject("Bluetooth permissions required. Please allow Nearby Devices and retry.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Bluetooth is turned OFF.");
            return;
        }

        stopDiscoveryInternal();

        discoveryReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String action = intent.getAction();
                if (BluetoothDevice.ACTION_FOUND.equals(action)) {
                    BluetoothDevice device = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                            ? intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class)
                            : intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                    if (device != null) {
                        JSObject obj = new JSObject();
                        String devName = "";
                        boolean isPaired = false;
                        try {
                            devName = device.getName();
                            isPaired = device.getBondState() == BluetoothDevice.BOND_BONDED;
                        } catch (SecurityException ignored) {
                        }
                        obj.put("name", (devName != null && !devName.isEmpty()) ? devName : "Unknown Device");
                        obj.put("address", device.getAddress());
                        obj.put("paired", isPaired);
                        notifyListeners("btDeviceFound", obj);
                    }
                } else if (BluetoothAdapter.ACTION_DISCOVERY_FINISHED.equals(action)) {
                    scanning = false;
                    notifyListeners("btScanFinished", new JSObject());
                }
            }
        };

        IntentFilter filter = new IntentFilter();
        filter.addAction(BluetoothDevice.ACTION_FOUND);
        filter.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(discoveryReceiver, filter, Context.RECEIVER_EXPORTED);
        } else {
            getContext().registerReceiver(discoveryReceiver, filter);
        }

        try {
            if (adapter.isDiscovering()) {
                adapter.cancelDiscovery();
            }
            boolean started = adapter.startDiscovery();
            scanning = started;
            JSObject ret = new JSObject();
            ret.put("started", started);
            call.resolve(ret);
        } catch (Exception e) {
            stopDiscoveryInternal();
            call.reject("Could not start Bluetooth scan: " + e.getMessage());
        }
    }

    @SuppressLint("MissingPermission")
    private void stopDiscoveryInternal() {
        try {
            if (adapter != null && hasBtPermissions() && adapter.isDiscovering()) {
                adapter.cancelDiscovery();
            }
        } catch (Exception ignored) {
        }
        if (discoveryReceiver != null) {
            try {
                getContext().unregisterReceiver(discoveryReceiver);
            } catch (Exception ignored) {
            }
            discoveryReceiver = null;
        }
        scanning = false;
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        stopDiscoveryInternal();
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void connect(PluginCall call) {
        String address = call.getString("address");
        if (address == null || address.trim().isEmpty()) {
            call.reject("Bluetooth MAC address is required.");
            return;
        }
        if (adapter == null) {
            call.reject("Bluetooth not supported on this device.");
            return;
        }
        if (!hasBtPermissions()) {
            triggerPermissionDialog();
            call.reject("Bluetooth permissions required. Allow Nearby Devices and try again.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Bluetooth is turned OFF. Turn it on first.");
            return;
        }

        closeConnectionInternal(false);
        stopDiscoveryInternal();

        final String targetAddress = address.trim();
        JSObject started = new JSObject();
        started.put("started", true);
        call.resolve(started);

        emitState("connecting", targetAddress, null, "Connecting...");

        readerThread = new Thread(() -> {
            BluetoothSocket socket = null;
            String devName = targetAddress;
            Exception lastError = null;

            try {
                adapter.cancelDiscovery();
                BluetoothDevice device = adapter.getRemoteDevice(targetAddress);
                if (device.getName() != null && !device.getName().isEmpty()) {
                    devName = device.getName();
                }

                // Strategy 1: Standard secure SPP RFCOMM socket
                try {
                    socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
                    socket.connect();
                } catch (Exception e1) {
                    lastError = e1;
                    closeQuietly(socket);
                    socket = null;

                    // Strategy 2: Insecure SPP RFCOMM socket (essential for many HC-06 clones)
                    try {
                        socket = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
                        socket.connect();
                        lastError = null;
                    } catch (Exception e2) {
                        lastError = e2;
                        closeQuietly(socket);
                        socket = null;

                        // Strategy 3: Reflection RFCOMM channel 1 fallback
                        try {
                            Method m = device.getClass().getMethod("createRfcommSocket", int.class);
                            socket = (BluetoothSocket) m.invoke(device, 1);
                            if (socket != null) {
                                socket.connect();
                                lastError = null;
                            }
                        } catch (Exception e3) {
                            lastError = e3;
                            closeQuietly(socket);
                            socket = null;
                        }
                    }
                }

                if (socket == null || !socket.isConnected()) {
                    String errMsg = lastError != null ? lastError.getMessage() : "Socket connect failed";
                    emitState("error", targetAddress, devName, errMsg);
                    return;
                }

                activeSocket = socket;
                activeOut = socket.getOutputStream();
                activeAddress = targetAddress;
                activeName = devName;
                keepReading = true;

                emitState("connected", targetAddress, devName, "Connected");

                BufferedReader reader = new BufferedReader(
                        new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8)
                );
                while (keepReading && activeSocket != null && activeSocket.isConnected()) {
                    String line = reader.readLine();
                    if (line == null) {
                        break;
                    }
                    String trimmed = line.trim();
                    if (!trimmed.isEmpty()) {
                        JSObject data = new JSObject();
                        data.put("line", trimmed);
                        notifyListeners("btLine", data);
                    }
                }

                if (keepReading) {
                    emitState("disconnected", targetAddress, devName, "Connection closed by HC-06");
                }
            } catch (IOException ioe) {
                if (keepReading) {
                    emitState("disconnected", targetAddress, devName, ioe.getMessage());
                }
            } catch (Exception ex) {
                emitState("error", targetAddress, devName, ex.getMessage());
            } finally {
                if (activeSocket == socket) {
                    keepReading = false;
                    closeQuietly(activeOut);
                    activeOut = null;
                    activeSocket = null;
                    activeAddress = "";
                    activeName = "";
                }
                closeQuietly(socket);
            }
        }, "APFC-BT-Reader");
        readerThread.start();
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        closeConnectionInternal(true);
        call.resolve();
    }

    @PluginMethod
    public void write(PluginCall call) {
        String data = call.getString("data");
        if (data == null || activeOut == null || activeSocket == null || !activeSocket.isConnected()) {
            call.reject("Not connected to HC-06.");
            return;
        }
        try {
            activeOut.write(data.getBytes(StandardCharsets.UTF_8));
            activeOut.flush();
            call.resolve();
        } catch (Exception e) {
            call.reject("Write failed: " + e.getMessage());
        }
    }

    private void closeConnectionInternal(boolean notify) {
        String prevAddr = activeAddress;
        String prevName = activeName;
        keepReading = false;
        closeQuietly(activeOut);
        closeQuietly(activeSocket);
        activeOut = null;
        activeSocket = null;
        activeAddress = "";
        activeName = "";
        if (readerThread != null) {
            readerThread.interrupt();
            readerThread = null;
        }
        if (notify) {
            emitState("disconnected", prevAddr, prevName, "Disconnected");
        }
    }

    private void closeQuietly(java.io.Closeable c) {
        if (c == null) return;
        try {
            c.close();
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopDiscoveryInternal();
        closeConnectionInternal(false);
        super.handleOnDestroy();
    }
}
