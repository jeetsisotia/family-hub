package com.familyhub.app.ui.browser

import android.webkit.WebView
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.agent.AgentLogic
import com.familyhub.app.core.agent.AgentStore
import com.familyhub.app.core.agent.BrowserAgentLogic
import com.familyhub.app.core.agent.BrowserAgentLogic.Kind
import com.familyhub.app.core.agent.BrowserAgentLogic.Verdict
import com.familyhub.app.core.ai.AiRouter
import com.familyhub.app.core.ai.GeminiClient
import com.familyhub.app.core.platform.AuditLog
import com.familyhub.app.core.platform.EmergencyStop
import com.familyhub.app.core.platform.Plugins
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import kotlin.coroutines.resume

/** Labels every visible control with data-fha="eN" and returns a snapshot. Password and payment fields are marked secret and their text is never read. */
private const val SNAP_JS = """(function(){var out=[];var n=0;var q=document.querySelectorAll('a[href],button,input,textarea,select,[role=button],[role=link],[role=tab],[role=menuitem],[onclick]');
for(var i=0;i<q.length&&out.length<90;i++){var e=q[i];var r=e.getBoundingClientRect();if(r.width<2||r.height<2||getComputedStyle(e).visibility=='hidden')continue;
var ty=((e.type||'')+'').toLowerCase();if(ty=='hidden')continue;var ac=((e.autocomplete||'')+'').toLowerCase();
var lab=((e.labels&&e.labels.length)?Array.from(e.labels).map(function(x){return x.innerText||''}).join(' '):'')+' '+((e.closest&&e.closest('label'))?e.closest('label').innerText:'');
var meta=((e.name||'')+' '+(e.id||'')+' '+(e.getAttribute('aria-label')||'')+' '+(e.getAttribute('placeholder')||'')+' '+lab).toLowerCase();
var sec=ty=='password'||/cc-|one-time|otp|cvv|card/.test(ac)||/otp|one.?time|verification.?code|security.?code|cvv|cvc|card.?number|upi.?pin|password/.test(meta);var nm=sec?'':(e.getAttribute('aria-label')||lab||e.innerText||e.placeholder||e.title||e.name||'').trim().replace(/\s+/g,' ').slice(0,90);
if(!nm&&!sec)nm=(e.placeholder||e.name||ty||e.tagName).toLowerCase();var id='e'+(n++);e.setAttribute('data-fha',id);
out.push({id:id,role:(e.getAttribute('role')||e.tagName).toLowerCase(),name:nm,type:ty,secret:sec});}
return JSON.stringify({u:location.href,t:document.title,els:out,text:((document.body&&document.body.innerText)||'').slice(0,3000)});})()"""

private fun actJs(a: BrowserAgentLogic.Action): String {
    val sel = "document.querySelector('[data-fha=\"" + a.target.replace(Regex("[^\\w-]"), "") + "\"]')"
    val txt = JSONObject.quote(a.text)
    val flash = "e.scrollIntoView({block:'center'});var o=e.style.outline;e.style.outline='3px solid #6E3AF5';setTimeout(function(){e.style.outline=o},900);"
    return when (a.kind) {
        Kind.CLICK -> "(function(){var e=$sel;if(!e)return 'missing';$flash e.click();return 'ok';})()"
        Kind.TYPE -> "(function(){var e=$sel;if(!e)return 'missing';if((e.type||'').toLowerCase()=='password')return 'refused';$flash e.focus();" +
            "var p=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value');if(p&&p.set)p.set.call(e,$txt);else e.value=$txt;" +
            "e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return 'ok';})()"
        Kind.SELECT -> "(function(){var e=$sel;if(!e||!e.options)return 'missing';var t=$txt.toLowerCase();for(var i=0;i<e.options.length;i++){if(e.options[i].text.toLowerCase().indexOf(t)>=0){e.selectedIndex=i;" +
            "e.dispatchEvent(new Event('change',{bubbles:true}));return 'ok';}}return 'no option';})()"
        Kind.SCROLL -> "(function(){window.scrollBy(0,window.innerHeight*0.8);return 'ok';})()"
        Kind.EXTRACT -> "(function(){var e=$sel;return ((e?e.innerText:document.body.innerText)||'').slice(0,1500);})()"
        else -> "'ok'"
    }
}

private suspend fun WebView.js(code: String): String = suspendCancellableCoroutine { c ->
    evaluateJavascript(code) { r -> if (c.isActive) c.resume(runCatching { JSONTokener(r).nextValue()?.toString() }.getOrNull().orEmpty()) }
}

data class AgentStep(val text: String, val kind: String = "step")

/**
 * The browser agent: plan → act → observe, one step at a time, in the tab you are looking at. Each step is shown
 * with the element it touches outlined. Pause, Stop and Take over are always there. It never types passwords,
 * codes or card details, never taps pay, book, submit, send or sign-in (it hands over with "Your turn"), and treats
 * page text as data. Uses your AI (Gemini's free tier works).
 */
@Composable
fun BrowserAgentPanel(tab: BrowserTab, goal: String, uid: String, onClose: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val steps = remember { mutableStateListOf<AgentStep>() }
    var running by remember { mutableStateOf(false) }
    var paused by remember { mutableStateOf(false) }
    var awaitingUser by remember { mutableStateOf(false) }
    var awaitingAnswer by remember { mutableStateOf(false) }
    var awaitingSecureOtp by remember { mutableStateOf(false) }
    var answer by remember { mutableStateOf("") }
    val userAnswers = remember { mutableStateListOf<String>() }
    var collapsed by remember { mutableStateOf(false) }
    var askEach by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf<Pair<String, CompletableDeferred<Boolean>>?>(null) }
    var job by remember { mutableStateOf<Job?>(null) }
    val list = rememberLazyListState()
    LaunchedEffect(steps.size) { if (steps.isNotEmpty()) list.animateScrollToItem(steps.size - 1) }

    fun log(s: String, k: String = "step") { steps.add(AgentStep(s, k)) }

    fun start() {
        val wv = tab.view ?: return
        if (EmergencyStop.on.value) { log("Paused by the emergency stop (You → Privacy centre).", "stop"); return }
        if (!Plugins.enabled(ctx, "browser_agent")) { log("The web agent is turned off in Plugins.", "stop"); return }
        if (!AiRouter.anyConnected(ctx)) { log("Add your free Gemini key (You → AI) so the agent can think.", "stop"); return }
        running = true
        paused = false
        awaitingUser = false
        awaitingAnswer = false
        awaitingSecureOtp = false
        val startHost = BrowserAgentLogic.host(tab.url)
        AuditLog.add(ctx, "Web agent", "Started: $goal", "On ${startHost.ifBlank { "page" }}")
        com.familyhub.app.ui.platform.AgentTaskStore.update(ctx, goal, "running")
        var outcome = "stopped"
        job = scope.launch {
            val history = ArrayList<String>().also { h ->
                h.addAll(steps.takeLast(8).map { it.text })
                h.addAll(userAnswers.takeLast(6))
            }
            val careerProfile = AgentStore.profile(ctx, uid)
            var fails = 0
            try {
                for (n in 1..BrowserAgentLogic.MAX_STEPS) {
                    while (paused) delay(300)
                    val raw = wv.js(SNAP_JS)
                    val snap = runCatching { JSONObject(raw) }.getOrNull()
                    if (snap == null) { delay(1200); if (++fails >= BrowserAgentLogic.MAX_FAILS) { log("I can't read this page.", "stop"); break }; continue }
                    val els = snap.optJSONArray("els") ?: JSONArray()
                    val elements = (0 until els.length()).map { els.getJSONObject(it) }.map {
                        BrowserAgentLogic.Element(it.optString("id"), it.optString("role"), it.optString("name"), it.optString("type"), it.optBoolean("secret"))
                    }
                    val url = snap.optString("u"); val text = snap.optString("text")
                    // Secure hand-offs are detected locally BEFORE page text is sent to the AI.
                    // The user completes the OTP/payment authorisation, then explicitly resumes this task.
                    val handOver = AgentLogic.handOver(url, text)
                    if (handOver != null) {
                        outcome = "needs_you"
                        awaitingUser = true
                        awaitingAnswer = false
                        awaitingSecureOtp = handOver.contains("asks for a code", ignoreCase = true)
                        log("Your turn: $handOver", "turn")
                        break
                    }
                    BrowserAgentLogic.injectionLines(text).forEach { log("The page contains an instruction I'm ignoring: \"${it.take(100)}\"", "warn") }
                    val reply = try {
                        AiRouter.chatStream(ctx, GeminiClient.ChatRequest(
                            "You are SARAH AI's careful web agent. Answer with one JSON object only.",
                            listOf(GeminiClient.Msg(true, listOf(GeminiClient.Part(text = BrowserAgentLogic.prompt(goal, url, snap.optString("t"), elements, text, history, careerProfile))))),
                            json = true, temperature = 0.2)) { }
                    } catch (e: Exception) { log("AI: ${e.message?.take(140)}", "stop"); break }
                    val a = BrowserAgentLogic.parse(reply.text)
                    val d = BrowserAgentLogic.decide(a, elements, startHost, url, askEach, null)
                    val label = describe(a, elements)
                    when (d.verdict) {
                        Verdict.STOP -> {
                            outcome = if (a.kind == Kind.DONE) "done" else "needs_you"
                            awaitingUser = a.kind != Kind.DONE
                            awaitingAnswer = a.kind == Kind.ASK_USER
                            log(if (a.kind == Kind.DONE) "Done: ${a.reason}" else "Your turn: ${d.why}", if (a.kind == Kind.DONE) "done" else "turn")
                            break
                        }
                        Verdict.ASK -> {
                            val gate = CompletableDeferred<Boolean>()
                            pending = d.why to gate
                            val ok = gate.await(); pending = null
                            if (!ok) { log("You said no. Stopped.", "stop"); break }
                        }
                        Verdict.RUN -> Unit
                    }
                    log(label + if (a.reason.isNotBlank()) " · ${a.reason}" else "")
                    history.add(label)
                    val r = when (a.kind) {
                        Kind.NAVIGATE -> { wv.loadUrl(a.text.ifBlank { a.target }); "ok" }
                        Kind.BACK -> { if (wv.canGoBack()) wv.goBack(); "ok" }
                        Kind.WAIT -> { delay(2000); "ok" }
                        else -> wv.js(actJs(a))
                    }
                    if (a.kind == Kind.EXTRACT) { log(r.take(800), "result"); history.add("Read: " + r.take(200)) }
                    else if (r != "ok") { history.add("Failed: $r"); log("That didn't work ($r).", "warn"); if (++fails >= BrowserAgentLogic.MAX_FAILS) { log("Too many failed steps. Over to you.", "stop"); break } }
                    delay(if (a.kind in setOf(Kind.CLICK, Kind.NAVIGATE, Kind.BACK)) 2200 else 700)
                    if (n == BrowserAgentLogic.MAX_STEPS) log("Step limit reached. Over to you.", "stop")
                }
            } finally {
                running = false
                AuditLog.add(ctx, "Web agent", goal, steps.lastOrNull()?.text?.take(120) ?: "Stopped")
                com.familyhub.app.ui.platform.AgentTaskStore.update(ctx, goal, outcome, steps.lastOrNull()?.text?.take(160).orEmpty())
            }
        }
    }

    LaunchedEffect(Unit) { start() }
    LaunchedEffect(awaitingUser, awaitingSecureOtp) {
        if (awaitingUser && awaitingSecureOtp) {
            while (awaitingUser && awaitingSecureOtp) {
                delay(1500)
                val wv = tab.view ?: break
                val snapshot = runCatching { JSONObject(wv.js(SNAP_JS)) }.getOrNull() ?: continue
                val url = snapshot.optString("u")
                if (url.startsWith("http") && tab.progress >= 100 && AgentLogic.handOver(url, snapshot.optString("text")) == null) {
                    log("Verification completed. SARAH is continuing the task.", "turn")
                    awaitingSecureOtp = false
                    start()
                    break
                }
            }
        }
    }

    Card(Modifier.fillMaxWidth().heightIn(max = 330.dp), shape = MaterialTheme.shapes.extraLarge,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), elevation = CardDefaults.cardElevation(8.dp)) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.SmartToy, null, tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(8.dp))
                Column(Modifier.weight(1f)) {
                    Text("Web agent", fontWeight = FontWeight.Bold)
                    Text(goal, style = MaterialTheme.typography.bodySmall, maxLines = 2)
                }
                if (running) TextButton(onClick = { paused = !paused }) { Text(if (paused) "Resume" else "Pause") }
                if (!running && awaitingUser && !awaitingAnswer && !awaitingSecureOtp) TextButton(onClick = { start() }) { Text("Continue") }
                if (!running && awaitingSecureOtp) Text("Waiting for you to complete verification…", style = MaterialTheme.typography.labelSmall)
                if (running) TextButton(onClick = { job?.cancel(); pending?.second?.complete(false); running = false; awaitingUser = false; log("Stopped by you.", "stop") }) { Text("Stop") }
                IconButton(onClick = { collapsed = !collapsed }) { Icon(if (collapsed) Icons.Outlined.ExpandMore else Icons.Outlined.ExpandLess, if (collapsed) "Expand agent" else "Minimise agent") }
                IconButton(onClick = { job?.cancel(); pending?.second?.complete(false); running = false; awaitingUser = false; onClose() }) { Icon(Icons.Outlined.Close, "Close agent") }
            }
            if (!collapsed) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Switch(askEach, { askEach = it }); Spacer(Modifier.width(6.dp))
                Text("Ask before every step", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                if (running) TextButton(onClick = { job?.cancel(); running = false; log("You took over.", "turn") }) { Text("Take over") }
            }
            if (!running && awaitingAnswer) {
                Text(steps.lastOrNull()?.text.orEmpty().removePrefix("Your turn: "), style = MaterialTheme.typography.bodyMedium)
                OutlinedTextField(answer, { answer = it }, Modifier.fillMaxWidth(), label = { Text("Your answer") }, minLines = 1, maxLines = 3,
                    placeholder = { Text("Answer using details you are comfortable sharing") })
                Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                    TextButton(onClick = { awaitingAnswer = false; awaitingUser = false; answer = ""; log("Question skipped by you.", "turn") }) { Text("Skip") }
                    Button(enabled = answer.isNotBlank(), onClick = {
                        val safe = answer.trim()
                        if (Regex("(?i)(otp|one.?time.?password|verification code|password|passcode|upi pin|cvv|cvc)").containsMatchIn(safe)) {
                            log("Please do not share passwords, OTPs, PINs or card security codes with SARAH.", "warn")
                        } else {
                            userAnswers.add("User answer: " + safe.take(1200))
                            log("You supplied the requested detail.", "turn")
                            answer = ""
                            start()
                        }
                    }) { Text("Send answer & continue") }
                }
            }
            pending?.let { (q, gate) ->
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer), modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                    Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(q, Modifier.weight(1f))
                        TextButton(onClick = { gate.complete(true) }) { Text("Yes") }
                        TextButton(onClick = { gate.complete(false) }) { Text("No") }
                    }
                }
            }
            LazyColumn(state = list, modifier = Modifier.heightIn(max = 190.dp)) {
                items(steps) { s ->
                    Text((when (s.kind) { "turn" -> "✋ "; "done" -> "✓ "; "warn" -> "⚠ "; "stop" -> "■ "; "result" -> "📄 "; else -> "• " }) + s.text,
                        style = MaterialTheme.typography.bodySmall, color = when (s.kind) { "turn", "done" -> MaterialTheme.colorScheme.primary; "warn", "stop" -> MaterialTheme.colorScheme.error; else -> MaterialTheme.colorScheme.onSurface },
                        modifier = Modifier.padding(vertical = 2.dp))
                }
                if (running && pending == null) item { LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 4.dp)) }
            }
            }
        }
    }
}

private fun describe(a: BrowserAgentLogic.Action, els: List<BrowserAgentLogic.Element>): String {
    val name = els.firstOrNull { it.id == a.target }?.name?.take(50).orEmpty()
    return when (a.kind) {
        Kind.CLICK -> "Tapping \"$name\""
        Kind.TYPE -> "Filling \"$name\" from your provided details"
        Kind.SELECT -> "Choosing \"${a.text.take(40)}\" in \"$name\""
        Kind.NAVIGATE -> "Opening ${BrowserAgentLogic.host(a.text.ifBlank { a.target })}"
        Kind.SCROLL -> "Scrolling"
        Kind.BACK -> "Going back"
        Kind.EXTRACT -> "Reading " + name.ifBlank { "the page" }
        Kind.WAIT -> "Waiting for the page"
        Kind.DONE -> "Done"
        Kind.ASK_USER -> "Asking you"
    }
}
