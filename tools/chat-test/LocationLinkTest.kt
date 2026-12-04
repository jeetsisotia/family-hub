import com.familyhub.app.ui.chat.ChatLocationLink

fun main() {
    val actual = ChatLocationLink.url("Shared location\nhttps://www.openstreetmap.org/?mlat=28.6100&mlon=77.2100#map=16/28.6100/77.2100")
    check(actual == "https://www.openstreetmap.org/?mlat=28.6100&mlon=77.2100#map=16/28.6100/77.2100")
    check(ChatLocationLink.url("https://evil.com/?mlat=28.6100&mlon=77.2100#map=16/28.6100/77.2100") == null)
    check(ChatLocationLink.url("https://www.openstreetmap.org/?mlat=95.0000&mlon=77.2100#map=16/95.0000/77.2100") == null)
    check(ChatLocationLink.url("https://www.openstreetmap.org/?mlat=28.6100&mlon=77.2100#map=16/0.0000/0.0000") == null)
    check(ChatLocationLink.url("Random text") == null)
    println("ALL PASSED: validated shared map links")
}
