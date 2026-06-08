"use strict";

var FAKE_LAT      = 40.7128;   
var FAKE_LNG      = -74.0060;
var FAKE_ALT      = 10.0;
var FAKE_ACCURACY = 5.0;
var FAKE_BEARING  = 0.0;
var FAKE_SPEED    = 0.0;
var FAKE_PROVIDER = "gps";


function log(tag, msg) {
    console.log("[LOCATION][" + tag + "] " + msg);
}

function tryHook(tag, fn) {
    try { fn(); }
    catch (e) { console.warn("[LOCATION][" + tag + "] SKIP — " + e.message); }
}

Java.perform(function () {

    log("INIT", "Starting location spoof — " + FAKE_LAT + ", " + FAKE_LNG);

    tryHook("Location", function () {
        var L = Java.use("android.location.Location");

        L.getLatitude.implementation  = function () { return FAKE_LAT; };
        L.getLongitude.implementation = function () { return FAKE_LNG; };
        L.getAltitude.implementation  = function () { return FAKE_ALT; };
        L.getAccuracy.implementation  = function () { return FAKE_ACCURACY; };
        L.getBearing.implementation   = function () { return FAKE_BEARING; };
        L.getSpeed.implementation     = function () { return FAKE_SPEED; };
        L.getProvider.implementation  = function () { return FAKE_PROVIDER; };
        L.hasAccuracy.implementation  = function () { return true; };
        L.hasAltitude.implementation  = function () { return true; };
        L.hasBearing.implementation   = function () { return false; };
        L.hasSpeed.implementation     = function () { return false; };
        L.isFromMockProvider.implementation = function () { return false; };

        log("Location", "all getters hooked");
    });


    tryHook("LocationManager", function () {
        var LM = Java.use("android.location.LocationManager");
        var L  = Java.use("android.location.Location");

        function fakeLocation() {
            var loc = L.$new(FAKE_PROVIDER);
            loc.setLatitude(FAKE_LAT);
            loc.setLongitude(FAKE_LNG);
            loc.setAltitude(FAKE_ALT);
            loc.setAccuracy(FAKE_ACCURACY);
            loc.setTime(Date.now());
            loc.setElapsedRealtimeNanos(
                Java.use("android.os.SystemClock").elapsedRealtimeNanos()
            );
            return loc;
        }

        
        LM.getLastKnownLocation.overload("java.lang.String")
                               .implementation = function (provider) {
            log("LocationManager", "getLastKnownLocation(" + provider + ") spoofed");
            return fakeLocation();
        };

        
        [
            ["java.lang.String", "long", "float", "android.location.LocationListener"],
            ["java.lang.String", "long", "float", "android.location.LocationListener", "android.os.Looper"],
            ["java.lang.String", "long", "float", "android.app.PendingIntent"],
        ].forEach(function (sig) {
            try {
                LM.requestLocationUpdates.overload.apply(
                    LM.requestLocationUpdates, sig
                ).implementation = function () {
                    log("LocationManager", "requestLocationUpdates intercepted");
                    
                    
                    this.requestLocationUpdates.apply(this, arguments);
                    try {
                        var listener = arguments[3];
                        if (listener && listener.onLocationChanged) {
                            listener.onLocationChanged(fakeLocation());
                        }
                    } catch (_) {}
                };
            } catch (_) {}
        });

        
        try {
            LM.getCurrentLocation.overload(
                "java.lang.String",
                "android.os.CancellationSignal",
                "java.util.concurrent.Executor",
                "java.util.function.Consumer"
            ).implementation = function (provider, signal, executor, consumer) {
                log("LocationManager", "getCurrentLocation spoofed");
                consumer.accept(fakeLocation());
            };
        } catch (_) {}

        log("LocationManager", "hooked");
    });


    tryHook("FusedLocationProviderClient", function () {
        var FLPC = Java.use(
            "com.google.android.gms.location.FusedLocationProviderClient"
        );
        var L = Java.use("android.location.Location");

        function fakeLocation() {
            var loc = L.$new(FAKE_PROVIDER);
            loc.setLatitude(FAKE_LAT);
            loc.setLongitude(FAKE_LNG);
            loc.setAltitude(FAKE_ALT);
            loc.setAccuracy(FAKE_ACCURACY);
            loc.setTime(Date.now());
            return loc;
        }

        
        tryHook("FusedLocationProviderClient.getLastLocation", function () {
            FLPC.getLastLocation.overload().implementation = function () {
                log("FusedLocationProviderClient", "getLastLocation spoofed");
                
                
                return this.getLastLocation();
            };
        });

        log("FusedLocationProviderClient", "hooked (partial — see LocationResult)");
    });

    
    
    
    

    tryHook("LocationResult", function () {
        var LR = Java.use("com.google.android.gms.location.LocationResult");
        var L  = Java.use("android.location.Location");

        function fakeLocation() {
            var loc = L.$new(FAKE_PROVIDER);
            loc.setLatitude(FAKE_LAT);
            loc.setLongitude(FAKE_LNG);
            loc.setAltitude(FAKE_ALT);
            loc.setAccuracy(FAKE_ACCURACY);
            loc.setTime(Date.now());
            return loc;
        }

        try {
            LR.getLastLocation.implementation = function () {
                log("LocationResult", "getLastLocation spoofed");
                return fakeLocation();
            };
        } catch (_) {}

        try {
            LR.getLocations.implementation = function () {
                log("LocationResult", "getLocations spoofed");
                var list = Java.use("java.util.ArrayList").$new();
                list.add(fakeLocation());
                return list;
            };
        } catch (_) {}

        log("LocationResult", "hooked");
    });
    

    tryHook("LocationListener", function () {
        var LL = Java.use("android.location.LocationListener");
        var L  = Java.use("android.location.Location");

        LL.onLocationChanged.overload("android.location.Location")
                            .implementation = function (location) {
            location.setLatitude(FAKE_LAT);
            location.setLongitude(FAKE_LNG);
            location.setAltitude(FAKE_ALT);
            location.setAccuracy(FAKE_ACCURACY);
            log("LocationListener", "onLocationChanged spoofed");
            this.onLocationChanged(location);
        };
    });


    tryHook("TelephonyManager", function () {
        var TM = Java.use("android.telephony.TelephonyManager");
        try {
            TM.getCellLocation.implementation = function () {
                log("TelephonyManager", "getCellLocation → null");
                return null;
            };
        } catch (_) {}
        try {
            TM.getAllCellInfo.implementation = function () {
                log("TelephonyManager", "getAllCellInfo → empty");
                return Java.use("java.util.ArrayList").$new();
            };
        } catch (_) {}
    });

    

    tryHook("WifiManager", function () {
        var WM = Java.use("android.net.wifi.WifiManager");
        try {
            WM.getScanResults.implementation = function () {
                log("WifiManager", "getScanResults → empty");
                return Java.use("java.util.ArrayList").$new();
            };
        } catch (_) {}
    });

    log("INIT", "Location spoof active — " + FAKE_LAT + ", " + FAKE_LNG);
});