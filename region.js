"use strict";

var FAKE_COUNTRY      = "US";
var FAKE_COUNTRY_LOWER = "us";
var FAKE_LANGUAGE     = "en";
var FAKE_SIM_OPERATOR = "310260"; 


var ENDPOINT_MAP = {
    "rabbitinstruction-eu.amazon.com": "rabbitinstruction-us.amazon.com",
    "otsms-eu-extern.amazon.com":      "otsms-us-extern.amazon.com",
    "-eu.":                            "-us.",
    "-eu-":                            "-us-",
};

function log(tag, msg) {
    console.log("[REGION][" + tag + "] " + msg);
}

function tryHook(tag, fn) {
    try { fn(); }
    catch (e) { console.warn("[REGION][" + tag + "] SKIP — " + e.message); }
}

function remapUrl(url) {
    if (!url) return url;
    var result = url;
    Object.keys(ENDPOINT_MAP).forEach(function (from) {
        if (result.indexOf(from) !== -1) {
            result = result.split(from).join(ENDPOINT_MAP[from]);
            log("URL remap", from + " → " + ENDPOINT_MAP[from]);
        }
    });
    return result;
}

Java.perform(function () {

    log("INIT", "Starting region spoof → " + FAKE_COUNTRY);

    tryHook("Locale.getDefault", function () {
        var Locale = Java.use("java.util.Locale");
        Locale.getDefault.overload().implementation = function () {
            
            var usLocale = Locale.$new("en", "US");
            log("Locale", "getDefault() → US");
            return usLocale;
        };
    });

    tryHook("Locale.getCountry", function () {
        var Locale = Java.use("java.util.Locale");
        Locale.getCountry.implementation = function () {
            var real = this.getCountry();
            if (real && (real.toUpperCase() === "GB" || real.toUpperCase() === "UK")) {
                log("Locale", "getCountry() " + real + " → US");
                return FAKE_COUNTRY;
            }
            return real;
        };
    });

    

    tryHook("TelephonyManager", function () {
        var TM = Java.use("android.telephony.TelephonyManager");

        
        TM.getSimCountryIso.overloads.forEach(function (overload) {
            overload.implementation = function () {
                log("TelephonyManager", "getSimCountryIso() → " + FAKE_COUNTRY_LOWER);
                return FAKE_COUNTRY_LOWER;
            };
        });

        TM.getNetworkCountryIso.overloads.forEach(function (overload) {
            overload.implementation = function () {
                log("TelephonyManager", "getNetworkCountryIso() → " + FAKE_COUNTRY_LOWER);
                return FAKE_COUNTRY_LOWER;
            };
        });

        TM.getSimOperator.overloads.forEach(function (overload) {
            overload.implementation = function () {
                log("TelephonyManager", "getSimOperator() → " + FAKE_SIM_OPERATOR);
                return FAKE_SIM_OPERATOR;
            };
        });

        TM.getSimOperatorName.overloads.forEach(function (overload) {
            overload.implementation = function () {
                log("TelephonyManager", "getSimOperatorName() → T-Mobile");
                return "T-Mobile";
            };
        });
    });
    

    tryHook("URL.$init", function () {
        var URL = Java.use("java.net.URL");

        URL.$init.overload("java.lang.String").implementation = function (url) {
            var remapped = remapUrl(url);
            if (remapped !== url) {
                log("URL", url + " → " + remapped);
            }
            return this.$init(remapped);
        };

        URL.$init.overload(
            "java.lang.String", "java.lang.String", "java.lang.String"
        ).implementation = function (protocol, host, file) {
            var remapped = remapUrl(host);
            if (remapped !== host) {
                log("URL(host)", host + " → " + remapped);
            }
            return this.$init(protocol, remapped, file);
        };

        URL.$init.overload(
            "java.lang.String", "java.lang.String", "int", "java.lang.String"
        ).implementation = function (protocol, host, port, file) {
            var remapped = remapUrl(host);
            if (remapped !== host) {
                log("URL(host,port)", host + " → " + remapped);
            }
            return this.$init(protocol, remapped, port, file);
        };
    });

    
    tryHook("okhttp3.Request.Builder.url(String)", function () {
        var RB = Java.use("okhttp3.Request$Builder");
        RB.url.overload("java.lang.String").implementation = function (url) {
            var remapped = remapUrl(url);
            if (remapped !== url) {
                log("okhttp3.Request", url + " → " + remapped);
            }
            return this.url(remapped);
        };
    });

    tryHook("okhttp3.Request.Builder.url(HttpUrl)", function () {
        var RB      = Java.use("okhttp3.Request$Builder");
        var HttpUrl = Java.use("okhttp3.HttpUrl");
        RB.url.overload("okhttp3.HttpUrl").implementation = function (url) {
            var str      = url.toString();
            var remapped = remapUrl(str);
            if (remapped !== str) {
                log("okhttp3.Request(HttpUrl)", str + " → " + remapped);
                return this.url(remapped); 
            }
            return this.url(url);
        };
    });
    

    tryHook("squareup.Request.Builder.url", function () {
        var RB = Java.use("com.squareup.okhttp.Request$Builder");
        RB.url.overloads.forEach(function (overload) {
            overload.implementation = function () {
                var url = arguments[0] ? arguments[0].toString() : "";
                var remapped = remapUrl(url);
                if (remapped !== url) {
                    log("squareup.Request", url + " → " + remapped);
                    return overload.call(this, remapped);
                }
                return overload.apply(this, arguments);
            };
        });
    });
    

    tryHook("HttpURLConnection", function () {
        var URL = Java.use("java.net.URL");
        var HC  = Java.use("java.net.HttpURLConnection");
        
        
        HC.getURL.implementation = function () {
            var url = this.getURL();
            try { log("HttpURLConnection", "getURL: " + url.toString()); } catch (_) {}
            return url;
        };
    });

    tryHook("SharedPreferences region", function () {
        var SPE = Java.use("android.app.SharedPreferencesImpl$EditorImpl");
        SPE.putString.implementation = function (key, value) {
            if (value && (
                value.indexOf("-eu.") !== -1 ||
                value.indexOf("eu.amazon") !== -1
            )) {
                var remapped = remapUrl(value);
                log("SharedPreferences", "putString(" + key + "): " + value + " → " + remapped);
                return this.putString(key, remapped);
            }
            return this.putString(key, value);
        };

        var SP = Java.use("android.app.SharedPreferencesImpl");
        SP.getString.implementation = function (key, def) {
            var value = this.getString(key, def);
            if (value && (
                value.indexOf("-eu.") !== -1 ||
                value.indexOf("eu.amazon") !== -1
            )) {
                var remapped = remapUrl(value);
                log("SharedPreferences", "getString(" + key + "): " + value + " → " + remapped);
                return remapped;
            }
            return value;
        };
    });

    log("INIT", "Region spoof active — all EU endpoints → US");
});