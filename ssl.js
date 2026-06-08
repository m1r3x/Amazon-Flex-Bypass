"use strict";

function log(tag, msg) {
    console.log("[UNPIN][" + tag + "] " + msg);
}

function tryHook(tag, fn) {
    try { fn(); }
    catch (e) { console.warn("[UNPIN][" + tag + "] SKIP — " + e.message); }
}

Java.perform(function () {

    log("INIT", "Starting v6 — " + new Date().toISOString());

    tryHook("okhttp3.CP.check", function () {
        var CP = Java.use("okhttp3.CertificatePinner");
        CP.check.overload("java.lang.String", "java.util.List")
                .implementation = function (host, certs) {
            log("okhttp3.CP.check", "bypassed → " + host);
        };
    });

    
    tryHook("okhttp3.CP.$init(Set,Cleaner)", function () {
        var CP = Java.use("okhttp3.CertificatePinner");
        CP.$init.overload("java.util.Set", "okhttp3.internal.tls.CertificateChainCleaner")
                .implementation = function (pins, cleaner) {
            log("okhttp3.CP.$init", "wiped pins set");
            this.$init(Java.use("java.util.LinkedHashSet").$new(), cleaner);
        };
    });
    

    tryHook("squareup.CP.$init", function () {
        var CP = Java.use("com.squareup.okhttp.CertificatePinner");
        CP.$init.overload("com.squareup.okhttp.CertificatePinner$Builder")
                .implementation = function (builder) {
            builder.hostnameToPins.value = Java.use("java.util.LinkedHashMap").$new();
            log("squareup.CP.$init", "wiped builder.hostnameToPins");
            this.$init(builder);
        };
    });

    tryHook("squareup.CP.sha1", function () {
        var CP = Java.use("com.squareup.okhttp.CertificatePinner");
        CP.sha1.overload("java.security.cert.X509Certificate")
               .implementation = function (cert) {
            try {
                CP.DEFAULT.value.hostnameToPins.value =
                    Java.use("java.util.LinkedHashMap").$new();
                log("squareup.CP.sha1", "wiped DEFAULT.hostnameToPins");
            } catch (e) {}
            return this.sha1(cert);
        };
    });

    tryHook("squareup.CP.pin", function () {
        var CP = Java.use("com.squareup.okhttp.CertificatePinner");
        CP.pin.overload("java.security.cert.Certificate")
              .implementation = function (cert) {
            var r = this.pin(cert);
            log("squareup.CP.pin", r);
            return r;
        };
    });


    tryHook("okhttp3.BasicCertificateChainCleaner", function () {
        var C = Java.use("okhttp3.internal.tls.BasicCertificateChainCleaner");
        C.clean.overload("java.util.List", "java.lang.String")
               .implementation = function (chain, host) {
            log("BasicChainCleaner", "passthrough → " + host);
            return chain;
        };
    });

    tryHook("okhttp3.CertificateChainCleaner", function () {
        var C = Java.use("okhttp3.internal.tls.CertificateChainCleaner");
        C.clean.overload("java.util.List", "java.lang.String")
               .implementation = function (chain, host) {
            log("ChainCleaner", "passthrough → " + host);
            return chain;
        };
    });

    
    tryHook("okhttp3.AndroidCertificateChainCleaner", function () {
        var C = Java.use("okhttp3.internal.platform.AndroidPlatform$AndroidCertificateChainCleaner");
        C.clean.overload("java.util.List", "java.lang.String")
               .implementation = function (chain, host) {
            log("AndroidChainCleaner", "passthrough → " + host);
            return chain;
        };
    });

    
    tryHook("okhttp3.RealConnection.isEligible", function () {
        var RC = Java.use("okhttp3.internal.connection.RealConnection");
        var original = RC.isEligible.overload("okhttp3.Address", "okhttp3.Route");
        original.implementation = function (address, route) {
            try {
                return original.call(this, address, route);
            } catch (e) {
                var msg = e.getMessage ? e.getMessage() : String(e);
                if (msg.indexOf("SSL") !== -1 || msg.indexOf("Certificate") !== -1) {
                    log("RealConnection.isEligible", "SSL error suppressed → true");
                    return true;
                }
                throw e;
            }
        };
    });

    
    tryHook("okhttp3.RealConnection.connectTls", function () {
        var RC = Java.use("okhttp3.internal.connection.RealConnection");
        var methods = RC.class.getDeclaredMethods();
        var found = false;
        methods.forEach(function (m) {
            if (m.getName().indexOf("connectTls") !== -1 ||
                m.getName().indexOf("ConnectTls") !== -1) {
                found = true;
                log("RealConnection", "found TLS method: " + m.getName()
                    + " — " + m.toString());
                try {
                    RC[m.getName()].implementation = function () {
                        try { return this[m.getName()].apply(this, arguments); }
                        catch (e) {
                            log("RealConnection." + m.getName(),
                                "suppressed: " + e.message);
                        }
                    };
                } catch (_) {}
            }
        });
        if (!found) {
            
            RC.establishProtocol.overload(
                "okhttp3.internal.connection.ConnectionSpecSelector",
                "int",
                "okhttp3.EventListener"
            ).implementation = function () {
                try { return this.establishProtocol.apply(this, arguments); }
                catch (e) { log("establishProtocol", "suppressed: " + e.message); }
            };
        }
    });


    tryHook("okhttp3.RetryInterceptor.recover", function () {
        var RI = Java.use("okhttp3.internal.http.RetryAndFollowUpInterceptor");
        var original = RI.recover.overload(
            "java.io.IOException",
            "okhttp3.internal.connection.StreamAllocation",
            "boolean",
            "okhttp3.Request"
        );
        original.implementation = function (e, alloc, sent, req) {
            var msg = e.getMessage ? e.getMessage() : "";
            if (msg.indexOf("SSL")         !== -1 ||
                msg.indexOf("Certificate") !== -1 ||
                msg.indexOf("pinning")     !== -1) {
                log("RetryInterceptor.recover", "SSL error → forced true: " + msg.split("\n")[0]);
                return true;
            }
            return original.call(this, e, alloc, sent, req);
        };
    });


    tryHook("squareup.HttpEngine.connect", function () {
        var HE = Java.use("com.squareup.okhttp.internal.http.HttpEngine");
        HE.connect.overload().implementation = function () {
            try {
                this.connect();
                log("HttpEngine.connect", "OK");
            } catch (e) {
                var msg = e.getMessage ? e.getMessage() : String(e);
                if (msg && (
                    msg.indexOf("pinning failure")    !== -1 ||
                    msg.indexOf("not verified")        !== -1 ||
                    msg.indexOf("SSLPeerUnverified")   !== -1 ||
                    msg.indexOf("Certificate pinning") !== -1
                )) {
                    log("HttpEngine.connect", "suppressed: " + msg.split("\n")[0]);
                } else { throw e; }
            }
        };
    });
 

    tryHook("squareup.OkHostnameVerifier", function () {
        var V = Java.use("com.squareup.okhttp.internal.tls.OkHostnameVerifier");
        V.verify.overload("java.lang.String", "javax.net.ssl.SSLSession")
                .implementation = function (host) {
            log("squareup.OkHostnameVerifier", "→ true for " + host);
            return true;
        };
        try {
            V.verify.overload("java.lang.String", "java.security.cert.X509Certificate")
                    .implementation = function (host) {
                log("squareup.OkHostnameVerifier(cert)", "→ true for " + host);
                return true;
            };
        } catch (_) {}
    });

    tryHook("okhttp3.OkHostnameVerifier", function () {
        var V = Java.use("okhttp3.internal.tls.OkHostnameVerifier");
        V.verify.overload("java.lang.String", "javax.net.ssl.SSLSession")
                .implementation = function (host) {
            log("okhttp3.OkHostnameVerifier", "→ true for " + host);
            return true;
        };
    });

    tryHook("squareup.HttpsURLConnectionImpl.setHostnameVerifier", function () {
        var HUC = Java.use("com.squareup.okhttp.internal.huc.HttpsURLConnectionImpl");
        HUC.setHostnameVerifier.implementation = function (v) {
            log("HttpsURLConnectionImpl", "replaced with allow-all");
            var AV = Java.registerClass({
                name: "com.frida.bypass.AllowAllHV_huc",
                implements: [Java.use("javax.net.ssl.HostnameVerifier")],
                methods: { verify: function (h, s) { return true; } }
            });
            this.setHostnameVerifier(AV.$new());
        };
    });


    tryHook("okhttp3.Handshake.get", function () {
        var HS = Java.use("okhttp3.Handshake");
        HS.get.overload("javax.net.ssl.SSLSession")
              .implementation = function (session) {
            try { return this.get(session); }
            catch (e) { log("Handshake.get", "suppressed: " + e.message); return null; }
        };
    });


    [
        "org.conscrypt.ActiveSession",
        "org.conscrypt.NativeSslSession",
        "org.conscrypt.ExternalSession",
        "org.conscrypt.Java7ExtendedSSLSession",
        "org.conscrypt.SSLNullSession",
        "org.conscrypt.ConscryptSession",
    ].forEach(function (cls) {
        tryHook(cls, function () {
            var C = Java.use(cls);
            ["getPeerCertificates", "getPeerCertificateChain"].forEach(function (m) {
                try {
                    C[m].implementation = function () {
                        log(cls, m + "() → []");
                        return Java.array("java.security.cert.X509Certificate", []);
                    };
                } catch (_) {}
            });
            try {
                C.getPeerPrincipal.implementation = function () { return null; };
            } catch (_) {}
            try {
                C.checkPeerCertificatesPresent.implementation = function () {
                    log(cls, "checkPeerCertificatesPresent bypassed");
                };
            } catch (_) {}
        });
    });

    tryHook("conscrypt.SSLUtils.toCertificateChain", function () {
        var SU = Java.use("org.conscrypt.SSLUtils");
        SU.toCertificateChain.overload("[Ljava.security.cert.X509Certificate;")
                             .implementation = function (certs) { return certs; };
    });

    tryHook("conscrypt.TrustManagerImpl", function () {
        var TMI = Java.use("org.conscrypt.TrustManagerImpl");

        [
            ["[Ljava.security.cert.X509Certificate;", "java.lang.String"],
            ["[Ljava.security.cert.X509Certificate;", "java.lang.String", "java.lang.String"],
            ["[Ljava.security.cert.X509Certificate;", "java.lang.String", "java.net.Socket"],
            ["[Ljava.security.cert.X509Certificate;", "java.lang.String", "javax.net.ssl.SSLEngine"],
            ["[Ljava.security.cert.X509Certificate;", "java.lang.String", "javax.net.ssl.SSLSession"],
        ].forEach(function (sig) {
            try {
                TMI.checkServerTrusted.overload.apply(
                    TMI.checkServerTrusted, sig
                ).implementation = function () {
                    log("TrustManagerImpl", "checkServerTrusted(" + sig.length + " args) bypassed");
                    return Java.use("java.util.ArrayList").$new();
                };
            } catch (_) {}
        });

        try {
            TMI.verifyChain.implementation = function () {
                log("TrustManagerImpl", "verifyChain() bypassed");
                return Java.use("java.util.ArrayList").$new();
            };
        } catch (_) {}
    });


    tryHook("conscrypt.CertPinManager", function () {
        var CPM = Java.use("org.conscrypt.CertPinManager");
        CPM.checkChainPinning.overload("java.lang.String", "java.util.List")
                             .implementation = function (host) {
            log("CertPinManager", "checkChainPinning bypassed → " + host);
        };
    });


    tryHook("conscrypt.Platform", function () {
        var P = Java.use("org.conscrypt.Platform");
        try {
            P.checkServerTrusted.overload(
                "javax.net.ssl.X509TrustManager",
                "[Ljava.security.cert.X509Certificate;",
                "java.lang.String",
                "org.conscrypt.AbstractConscryptSocket"
            ).implementation = function (tm, chain, authType, socket) {
                log("Platform", "checkServerTrusted(Socket) bypassed");
            };
        } catch (_) {}
        try {
            P.checkServerTrusted.overload(
                "javax.net.ssl.X509TrustManager",
                "[Ljava.security.cert.X509Certificate;",
                "java.lang.String",
                "org.conscrypt.ConscryptEngine"
            ).implementation = function (tm, chain, authType, engine) {
                log("Platform", "checkServerTrusted(Engine) bypassed");
            };
        } catch (_) {}
    });


    [
        "org.conscrypt.ConscryptEngine",
        "org.conscrypt.ConscryptFileDescriptorSocket",
        "org.conscrypt.ConscryptEngineSocket",
    ].forEach(function (cls) {
        tryHook(cls + ".verifyCertificateChain", function () {
            var C = Java.use(cls);
            try {
                C.verifyCertificateChain.overload("[[B", "java.lang.String")
                                        .implementation = function () {
                    log(cls, "verifyCertificateChain bypassed");
                };
            } catch (_) {}
        });
    });

    
    tryHook("ConscryptEngineSocket$2", function () {
        var C = Java.use("org.conscrypt.ConscryptEngineSocket$2");
        [
            ["[Ljava.security.cert.X509Certificate;", "java.lang.String"],
            ["[Ljava.security.cert.X509Certificate;", "java.lang.String", "java.net.Socket"],
            ["[Ljava.security.cert.X509Certificate;", "java.lang.String", "javax.net.ssl.SSLEngine"],
        ].forEach(function (sig) {
            try {
                C.checkServerTrusted.overload.apply(C.checkServerTrusted, sig)
                 .implementation = function () {
                    log("ConscryptEngineSocket$2", "checkServerTrusted bypassed");
                    return Java.use("java.util.ArrayList").$new();
                };
            } catch (_) {}
        });
    });


    [
        "com.amazon.identity.auth.device.api.AuthenticatedURLConnection",
        "com.amazon.identity.auth.device.api.AuthenticatedHttpsURLConnection",
        "com.amazon.identity.auth.device.dq",
        "com.amazon.identity.auth.device.dy",
    ].forEach(function (cls) {
        tryHook(cls, function () {
            var C = Java.use(cls);
            try { C.getPeerPrincipal.implementation = function () { return null; }; } catch (_) {}
            try {
                C.getServerCertificates.implementation = function () {
                    return Java.array("java.security.cert.Certificate", []);
                };
            } catch (_) {}
            try {
                C.setHostnameVerifier.implementation = function (v) {
                    log(cls, "setHostnameVerifier → allow-all");
                    var AV = Java.registerClass({
                        name: "com.frida.bypass.AV_" + cls.split(".").pop(),
                        implements: [Java.use("javax.net.ssl.HostnameVerifier")],
                        methods: { verify: function (h, s) { return true; } }
                    });
                    this.setHostnameVerifier(AV.$new());
                };
            } catch (_) {}
            
            try {
                C.class.getDeclaredMethods().forEach(function (m) {
                    m.getExceptionTypes().forEach(function (ex) {
                        if (ex.getName().indexOf("SSLPeerUnverified") !== -1) {
                            try {
                                C[m.getName()].implementation = function () {
                                    log(cls, m.getName() + "() suppressed");
                                    return null;
                                };
                            } catch (_) {}
                        }
                    });
                });
            } catch (_) {}
        });
    });

    tryHook("rabbit.CertificateInterceptor", function () {
        var CI = Java.use("com.amazon.rabbit.android.data.gateway.CertificateInterceptor");
        CI.intercept.implementation = function (chain) {
            var request = chain.request();
            try { log("CertificateInterceptor", "URL: " + request.url()); } catch (_) {}
            try { log("CertificateInterceptor", "headers: " + request.headers()); } catch (_) {}
            return chain.proceed(request);
        };
        try {
            CI.logX509CertificateToAma.implementation = function (host) {
                log("CertificateInterceptor", "logX509 suppressed → " + host);
            };
        } catch (_) {}
    });


    tryHook("mapbox.CertificatePinnerFactory", function () {
        var CPF = Java.use("com.mapbox.android.telemetry.CertificatePinnerFactory");
        CPF.provideCertificatePinnerFor.implementation = function () {
            log("mapbox.CPF", "returning DEFAULT pinner");
            return Java.use("okhttp3.CertificatePinner").DEFAULT.value;
        };
    });

    tryHook("mapbox.TelemetryClientSettings.Builder.hostnameVerifier", function () {
        var B = Java.use("com.mapbox.android.telemetry.TelemetryClientSettings$Builder");
        B.hostnameVerifier.overload("javax.net.ssl.HostnameVerifier")
                          .implementation = function (v) {
            log("TelemetryClientSettings.Builder", "hostnameVerifier() skipped");
            return this;
        };
    });


    tryHook("paho.SSLNetworkModule", function () {
        var SNM = Java.use("org.eclipse.paho.client.mqttv3.internal.SSLNetworkModule");
        SNM.start.implementation = function () {
            try { this.start.apply(this, arguments); }
            catch (e) {
                if (e.getMessage && e.getMessage().indexOf("SSLPeerUnverified") !== -1) {
                    log("SSLNetworkModule", "suppressed");
                } else { throw e; }
            }
        };
    });
    

    [
        "com.amazon.identity.auth.device.activity.ActorEnrollActivity$3",
        "com.amazon.identity.auth.device.activity.ActorSignUpAndEnrollActivity$3",
        "com.amazon.identity.auth.device.activity.AuthChallengeHandleActivity$3",
        "com.amazon.identity.auth.device.api.MAPAndroidWebViewClient",
        "com.amazon.identity.auth.device.df",
    ].forEach(function (cls) {
        tryHook(cls + ".onReceivedSslError", function () {
            var C = Java.use(cls);
            C.onReceivedSslError.overload(
                "android.webkit.WebView",
                "android.webkit.SslErrorHandler",
                "android.net.http.SslError"
            ).implementation = function (view, handler, error) {
                log(cls, "onReceivedSslError — calling proceed()");
                handler.proceed();
            };
        });
    });

    
    tryHook("WebViewClient.onReceivedSslError", function () {
        var WVC = Java.use("android.webkit.WebViewClient");
        WVC.onReceivedSslError.overload(
            "android.webkit.WebView",
            "android.webkit.SslErrorHandler",
            "android.net.http.SslError"
        ).implementation = function (view, handler, error) {
            log("WebViewClient", "onReceivedSslError — calling proceed()");
            handler.proceed();
        };
    });


    tryHook("CentralKeyVaultImpl.acceptX509Certificate", function () {
        var C = Java.use("com.amazon.bivis.middleware.crypto.impl.CentralKeyVaultImpl");
        C.acceptX509Certificate.overload("[B").implementation = function (cert) {
            log("CentralKeyVaultImpl", "acceptX509Certificate() → always accept");
        };
    });

    tryHook("CentralKeyVaultImpl$mCaCertificate$2", function () {
        var C = Java.use(
            "com.amazon.bivis.middleware.crypto.impl.CentralKeyVaultImpl$mCaCertificate$2"
        );
        
        C.invoke.overloads.forEach(function (overload, i) {
            overload.implementation = function () {
                log("CentralKeyVaultImpl$2", "invoke() overload[" + i + "] bypassed");
                return null;
            };
        });
    });


    tryHook("conscrypt.CTVerifier", function () {
        var CTV = Java.use("org.conscrypt.ct.CTVerifier");
        
        try {
            CTV.verifyCertificateTransparency.implementation = function () {
                log("CTVerifier", "verifyCertificateTransparency() bypassed");
                
                var result = Java.use("org.conscrypt.ct.CTVerificationResult").$new();
                return result;
            };
        } catch (_) {}
    });

    tryHook("conscrypt.CTPolicy", function () {
        var CTP = Java.use("org.conscrypt.ct.CTPolicy");
        try {
            CTP.doesResultConformToPolicy.implementation = function () {
                log("CTPolicy", "doesResultConformToPolicy() → true");
                return true;
            };
        } catch (_) {}
    });


    tryHook("conscrypt.SSLUtils.decodeX509Certificate", function () {
        var SU = Java.use("org.conscrypt.SSLUtils");
        try {
            SU.decodeX509Certificate.overload(
                "java.security.cert.CertificateFactory",
                "[B"
            ).implementation = function (factory, bytes) {
                log("SSLUtils", "decodeX509Certificate passthrough");
                return this.decodeX509Certificate(factory, bytes);
            };
        } catch (_) {}
    });

    tryHook("conscrypt.SSLUtils.decodeX509CertificateChain", function () {
        var SU = Java.use("org.conscrypt.SSLUtils");
        try {
            SU.decodeX509CertificateChain.overload(
                "[[B"
            ).implementation = function (bytes) {
                log("SSLUtils", "decodeX509CertificateChain passthrough");
                return this.decodeX509CertificateChain(bytes);
            };
        } catch (_) {}
    });


    tryHook("DebugCertificate.fromInputStream", function () {
        var DC = Java.use("com.amazon.android.yatagarasu.DebugCertificate");
        DC.fromInputStream.overload("java.io.InputStream")
                          .implementation = function (stream) {
            log("DebugCertificate", "fromInputStream() — returning null to skip pin");
            return null;
        };
    });


    tryHook("NetworkSecurityTrustManager.checkServerTrusted", function () {
        var NSTM = Java.use(
            "android.security.net.config.NetworkSecurityTrustManager"
        );
        NSTM.checkServerTrusted.overloads.forEach(function (overload, i) {
            var returnType = overload.returnType;
            overload.implementation = function () {
                log("NetworkSecurityTrustManager", "checkServerTrusted[" + i + "] bypassed");
                
                if (returnType && returnType.className !== "void") {
                    return Java.use("java.util.ArrayList").$new();
                }
                
            };
        });
    });

    tryHook("NetworkSecurityTrustManager.checkPins", function () {
        var NSTM = Java.use(
            "android.security.net.config.NetworkSecurityTrustManager"
        );
        NSTM.checkPins.overloads.forEach(function (overload, i) {
            overload.implementation = function () {
                log("NetworkSecurityTrustManager", "checkPins[" + i + "] bypassed");
            };
        });
    });

    tryHook("NetworkSecurityTrustManager.isPinningEnforced", function () {
        var NSTM = Java.use(
            "android.security.net.config.NetworkSecurityTrustManager"
        );
        NSTM.isPinningEnforced.overloads.forEach(function (overload, i) {
            overload.implementation = function () {
                log("NetworkSecurityTrustManager", "isPinningEnforced[" + i + "] → false");
                return false;
            };
        });
    });
    

    tryHook("okhttp3.OkHttpClient$Builder.sslSocketFactory", function () {
        var X509TM    = Java.use("javax.net.ssl.X509TrustManager");
        var SSLContext = Java.use("javax.net.ssl.SSLContext");

        var TrustAllB = Java.registerClass({
            name: "com.frida.bypass.TrustAllB",
            implements: [X509TM],
            methods: {
                checkClientTrusted: function (chain, authType) {},
                checkServerTrusted: function (chain, authType) {},
                getAcceptedIssuers: function () {
                    return Java.array("java.security.cert.X509Certificate", []);
                }
            }
        });

        var tm      = TrustAllB.$new();
        var ctx     = SSLContext.getInstance("TLS");
        ctx.init(null, Java.array("javax.net.ssl.TrustManager", [tm]), null);
        var sf      = ctx.getSocketFactory();

        var B = Java.use("okhttp3.OkHttpClient$Builder");
        B.sslSocketFactory.overload(
            "javax.net.ssl.SSLSocketFactory",
            "javax.net.ssl.X509TrustManager"
        ).implementation = function (origSf, origTm) {
            log("OkHttpClient$Builder", "sslSocketFactory — injecting trust-all");
            return this.sslSocketFactory(sf, tm);
        };
    });

    
    tryHook("okhttp3.OkHttpClient.newCall", function () {
        var OC = Java.use("okhttp3.OkHttpClient");
        var original = OC.newCall.overload("okhttp3.Request");
        original.implementation = function (request) {
            try {
                log("OkHttpClient.newCall", request.url() + "");
            } catch (_) {}
            return original.call(this, request);
        };
    });
    

    tryHook("TrustManager", function () {
        var X509TM    = Java.use("javax.net.ssl.X509TrustManager");
        var SSLContext = Java.use("javax.net.ssl.SSLContext");
        var TrustAll  = Java.registerClass({
            name: "com.frida.bypass.TrustAll",
            implements: [X509TM],
            methods: {
                checkClientTrusted: function (chain, authType) {},
                checkServerTrusted: function (chain, authType) {},
                getAcceptedIssuers: function () {
                    return Java.array("java.security.cert.X509Certificate", []);
                }
            }
        });
        var ctx = SSLContext.getInstance("TLS");
        ctx.init(null, Java.array("javax.net.ssl.TrustManager", [TrustAll.$new()]), null);
        SSLContext.setDefault(ctx);
        log("TrustManager", "trust-all installed");
    });

    tryHook("HostnameVerifier", function () {
        var HUC      = Java.use("javax.net.ssl.HttpsURLConnection");
        var AllowAll = Java.registerClass({
            name: "com.frida.bypass.AllowAllHV",
            implements: [Java.use("javax.net.ssl.HostnameVerifier")],
            methods: { verify: function (host, session) { return true; } }
        });
        var instance = AllowAll.$new();
        HUC.setDefaultHostnameVerifier.implementation = function (v) {
            log("HostnameVerifier", "replaced with allow-all");
            this.setDefaultHostnameVerifier(instance);
        };
        HUC.setDefaultHostnameVerifier(instance);
        log("HostnameVerifier", "allow-all set immediately");
    });

    log("INIT", "v6 — all hooks installed.");
});