import com.familyhub.app.core.security.WebUrlPolicy as Policy

private var failures = 0
private var checks = 0
private fun check(name: String, ok: Boolean) {
    checks++
    if (!ok) { failures++; println("FAIL: $name") }
}

fun main() {
    check("ordinary secure address", Policy.isHttpsUrl("https://example.com/path?q=one#part"))
    check("scheme and DNS host are case-insensitive", Policy.isHttpsUrl("HTTPS://EXAMPLE.COM"))
    check("HTTPS is not confused with HTTP", !Policy.isHttpsUrl("http://example.com"))
    check("HTTP is a web URL", Policy.isWebUrl("http://example.com"))
    check("blank browser page is permitted", Policy.isBrowserUrl("about:blank"))
    check("IPv6 remains a valid web address", Policy.isHttpsUrl("https://[::1]:8443/path"))

    val invalid = listOf(
        "", "https:", "https:///example.com", "https://", "https://example.com:0/", "https://example.com:65536/",
        "https://user:password@example.com/", "https://trusted.example@evil.example/",
        "https://example.com\\@evil.example/", "https://example.com\n.evil.example/",
        "https://example.com\u0000/path", "https://example.com/a b", "https://example.com/%zz",
        "javascript:alert(document.cookie)", "file:///data/data/com.familyhub.app/secret",
        "content://com.familyhub.app.fileprovider/private", "data:text/html,<script>alert(1)</script>",
        "blob:https://example.com/snapshot", "//example.com", "about:config"
    )
    invalid.forEach { check("reject unsafe browser address: ${it.take(60)}", !Policy.isBrowserUrl(it)) }
    listOf("https://user:password@example.com", "file:///private/data", "data:text/plain,private text", "javascript:alert(1)", "http://").forEach {
        check("do not leak a rejected address to a search engine: $it", Policy.isRejectedAddress(it))
    }
    check("ordinary question can be searched", !Policy.isRejectedAddress("weather in Delhi"))
    check("search operators still work", !Policy.isRejectedAddress("site:example.com security"))

    check("host comes from parser", Policy.host("https://EXAMPLE.COM:8443/path") == "example.com")
    check("spoofed credentials never become a host", Policy.host("https://trusted.example@evil.example/").isEmpty())
    check("normal HTTPS origin", Policy.origin("https://EXAMPLE.COM/path?q=x") == "https://example.com")
    check("default HTTPS port canonicalized", Policy.origin("https://example.com:443/x") == "https://example.com")
    check("default HTTP port canonicalized", Policy.origin("http://example.com:80/x") == "http://example.com")
    check("non-default port retained", Policy.origin("https://example.com:8443/x") == "https://example.com:8443")
    check("fragment never alters origin", Policy.origin("https://example.com/#https://other.example") == "https://example.com")
    check("same secure origin may request a permission", Policy.mayRequestPermission("https://example.com/", "https://example.com/call"))
    check("equivalent port accepted", Policy.mayRequestPermission("https://example.com:443", "https://example.com/call"))
    check("different port is a different permission origin", !Policy.mayRequestPermission("https://example.com:8443", "https://example.com/call"))
    check("subframe from another origin cannot request", !Policy.mayRequestPermission("https://ads.example.com", "https://example.com/call"))
    check("HTTP origin cannot request", !Policy.mayRequestPermission("http://example.com", "http://example.com/call"))
    check("navigation invalidates previous origin request", !Policy.mayRequestPermission("https://example.com", "https://other.example/call"))
    check("two invalid origins do not match", !Policy.mayRequestPermission("about:blank", "about:blank"))
    check("same hostname with credentials rejected", !Policy.mayRequestPermission("https://example.com", "https://user@example.com/call"))
    listOf("tel:+9112345", "mailto:person@example.com", "upi://pay?pa=person%40bank", "whatsapp://send?text=Hello").forEach {
        check("user-confirmed app link supported: $it", Policy.isExternalAppUrl(it))
    }
    listOf("file:///secret", "content://private/items", "javascript:alert(1)", "data:text/html,test", "android.resource://com.example/raw/x", "intent://x#Intent;scheme=tel;end", "about:blank", "https://example.com", "relative/path").forEach {
        check("internal scheme cannot become an external app link: $it", !Policy.isExternalAppUrl(it))
    }
    check("malformed custom URI rejected", !Policy.isExternalAppUrl("tel:+91123\n456"))
    println(if (failures == 0) "ALL PASSED ($checks URL/permission checks)" else "$failures FAILED")
    if (failures > 0) kotlin.system.exitProcess(1)
}
