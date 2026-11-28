package com.familyhub.app.ui.browser

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.common.ScreenTopBar

/** A service: its website and, when the phone has it, its app. */
data class Service(val name: String, val url: String, val pkg: String? = null)

data class ServiceGroup(val title: String, val icon: ImageVector, val items: List<Service>)

val SERVICE_GROUPS: List<ServiceGroup> = listOf(
    ServiceGroup("AI assistants (sign in with your account)", Icons.Outlined.AutoAwesome, listOf(
        Service("ChatGPT", "https://chatgpt.com", "com.openai.chatgpt"), Service("Claude", "https://claude.ai", "com.anthropic.claude"),
        Service("Gemini", "https://gemini.google.com", "com.google.android.apps.bard"), Service("Perplexity", "https://www.perplexity.ai", "ai.perplexity.app.android"),
        Service("Copilot", "https://copilot.microsoft.com", "com.microsoft.copilot"))),
    ServiceGroup("Rides", Icons.Outlined.LocalTaxi, listOf(
        Service("Uber", "https://m.uber.com", "com.ubercab"), Service("Ola", "https://book.olacabs.com", "com.olacabs.customer"),
        Service("Rapido", "https://www.rapido.bike", "com.rapido.passenger"), Service("Google Maps", "https://maps.google.com", "com.google.android.apps.maps"))),
    ServiceGroup("Social and messages", Icons.Outlined.Forum, listOf(
        Service("WhatsApp", "https://web.whatsapp.com", "com.whatsapp"), Service("WhatsApp Business", "https://web.whatsapp.com", "com.whatsapp.w4b"),
        Service("Instagram", "https://www.instagram.com", "com.instagram.android"), Service("Facebook", "https://m.facebook.com", "com.facebook.katana"),
        Service("Telegram", "https://web.telegram.org", "org.telegram.messenger"), Service("X", "https://x.com", "com.twitter.android"),
        Service("Snapchat", "https://www.snapchat.com", "com.snapchat.android"), Service("LinkedIn", "https://www.linkedin.com", "com.linkedin.android"))),
    ServiceGroup("Google", Icons.Outlined.Language, listOf(
        Service("Gmail", "https://mail.google.com", "com.google.android.gm"), Service("YouTube", "https://m.youtube.com", "com.google.android.youtube"),
        Service("Drive", "https://drive.google.com"), Service("Calendar", "https://calendar.google.com"), Service("Translate", "https://translate.google.com", "com.google.android.apps.translate"))),
    ServiceGroup("Shopping", Icons.Outlined.ShoppingBag, listOf(
        Service("Amazon.in", "https://www.amazon.in", "in.amazon.mShop.android.shopping"), Service("Flipkart", "https://www.flipkart.com", "com.flipkart.android"),
        Service("Myntra", "https://www.myntra.com", "com.myntra.android"), Service("Ajio", "https://www.ajio.com", "com.ril.ajio"),
        Service("Blinkit", "https://blinkit.com", "com.grofers.customerapp"), Service("Zepto", "https://www.zeptonow.com", "com.zeptoconsumerapp"),
        Service("BigBasket", "https://www.bigbasket.com", "com.bigbasket.mobileapp"))),
    ServiceGroup("Food", Icons.Outlined.Restaurant, listOf(
        Service("Swiggy", "https://www.swiggy.com", "in.swiggy.android"), Service("Zomato", "https://www.zomato.com", "com.application.zomato"))),
    ServiceGroup("Travel", Icons.Outlined.FlightTakeoff, listOf(
        Service("IRCTC trains", "https://www.irctc.co.in", "cris.org.in.prs.ima"), Service("MakeMyTrip", "https://www.makemytrip.com", "com.makemytrip"),
        Service("Google Flights", "https://www.google.com/travel/flights"), Service("Google Hotels", "https://www.google.com/travel/hotels"),
        Service("redBus", "https://www.redbus.in"))),
    ServiceGroup("Bills and payments", Icons.Outlined.ReceiptLong, listOf(
        Service("Paytm", "https://paytm.com", "net.one97.paytm"), Service("PhonePe", "https://www.phonepe.com", "com.phonepe.app"),
        Service("Google Pay", "https://pay.google.com", "com.google.android.apps.nbu.paisa.user"), Service("Bharat BillPay", "https://www.bharat-connect.com"))),
    ServiceGroup("Government", Icons.Outlined.AccountBalance, listOf(
        Service("DigiLocker", "https://www.digilocker.gov.in", "com.digilocker.android"), Service("UMANG", "https://web.umang.gov.in", "in.gov.umang.negd.g2c"),
        Service("Income Tax e-filing", "https://www.incometax.gov.in"), Service("Passport Seva", "https://www.passportindia.gov.in"),
        Service("Parivahan (vehicle, licence)", "https://parivahan.gov.in"), Service("EPFO", "https://www.epfindia.gov.in"),
        Service("mAadhaar / UIDAI", "https://uidai.gov.in"))),
    ServiceGroup("Banking and insurance", Icons.Outlined.Savings, listOf(
        Service("SBI", "https://www.onlinesbi.sbi"), Service("HDFC Bank", "https://www.hdfcbank.com"), Service("ICICI Bank", "https://www.icicibank.com"),
        Service("Axis Bank", "https://www.axisbank.com"), Service("LIC", "https://licindia.in"), Service("Policybazaar", "https://www.policybazaar.com"))),
    ServiceGroup("Jobs", Icons.Outlined.Work, listOf(
        Service("LinkedIn Jobs", "https://www.linkedin.com/jobs", "com.linkedin.android"), Service("Naukri", "https://www.naukri.com"),
        Service("Indeed", "https://in.indeed.com")))
)

fun installed(ctx: Context, pkg: String?): Boolean =
    pkg != null && ctx.packageManager.getLaunchIntentForPackage(pkg) != null

fun openApp(ctx: Context, pkg: String): Boolean {
    val i = ctx.packageManager.getLaunchIntentForPackage(pkg) ?: return false
    ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true
}

/**
 * Every service in one place. Each opens in Family Hub's browser, or in its own app when the phone has it.
 * You sign in yourself inside the service; Family Hub never sees or stores those passwords.
 */
@Composable
fun ServicesScreen(env: AppEnv) {
    val ctx = LocalContext.current
    var q by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize()) {
        ScreenTopBar("Services", env.onBack)
        OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp), singleLine = true,
            placeholder = { Text("Find a service or type a website") }, leadingIcon = { Icon(Icons.Outlined.Search, null) })
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (q.contains('.') && !q.contains(' ')) item {
                GlassCard(onClick = { env.navigate("browser:" + BrowserStore.toUrl(q)) }) {
                    Text("Open $q in the browser", Modifier.padding(16.dp), fontWeight = FontWeight.SemiBold)
                }
            }
            items(SERVICE_GROUPS.mapNotNull { g -> g.copy(items = g.items.filter { q.isBlank() || it.name.contains(q, true) || g.title.contains(q, true) }).takeIf { it.items.isNotEmpty() } }, key = { it.title }) { g ->
                GlassCard {
                    Row(Modifier.padding(start = 16.dp, top = 14.dp, end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(g.icon, null); Spacer(Modifier.width(10.dp)); Text(g.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    }
                    g.items.forEach { s ->
                        val hasApp = remember(s.pkg) { installed(ctx, s.pkg) }
                        ListItem(
                            headlineContent = { Text(s.name) },
                            supportingContent = { Text(s.url.removePrefix("https://").removePrefix("www.")) },
                            trailingContent = {
                                Row {
                                    if (hasApp) TextButton(onClick = { openApp(ctx, s.pkg!!) }) { Text("App") }
                                    TextButton(onClick = { env.navigate("browser:" + s.url) }) { Text("Web") }
                                }
                            },
                            colors = ListItemDefaults.colors(containerColor = androidx.compose.ui.graphics.Color.Transparent),
                            modifier = Modifier.clickable { if (hasApp) openApp(ctx, s.pkg!!) else env.navigate("browser:" + s.url) }
                        )
                    }
                }
            }
        }
    }
}
