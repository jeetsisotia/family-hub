package com.familyhub.app.ui.profile

import com.familyhub.app.core.theme.GlassDialog
import android.widget.Toast
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import kotlinx.coroutines.launch
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.security.AppLock
import com.familyhub.app.core.theme.AccentCard
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.data.model.UserProfile
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.data.remote.RecordRepository
import com.familyhub.app.ui.common.*
import com.google.firebase.firestore.FieldValue

/** Text fields kept in the person's own (private) user document. */
private val TEXT_KEYS = listOf(
    "displayName", "gender", "bloodGroup", "phone", "altPhone", "address",
    "emergency1Name", "emergency1Relation", "emergency1Phone",
    "emergency2Name", "emergency2Relation", "emergency2Phone",
    "allergies", "conditions", "occupation", "healthInsurer",
    "idAadhaar", "idPan", "idVoter", "idPassport", "idDl", "idAbha", "idHealthPolicy"
)
private val NUMBER_KEYS = listOf("heightCm", "weightKg")
private val DATE_KEYS = listOf("dobMillis", "anniversaryMillis", "idPassportExpiry", "idDlExpiry")
private val SHARE_KEYS = mapOf(
    "sharePhoto" to false, "shareContact" to false, "shareDob" to false, "shareBlood" to false, "shareBody" to false
)

private val ID_FIELDS = listOf(
    Triple("idAadhaar", "Aadhaar number", KeyboardType.Number),
    Triple("idPan", "PAN", KeyboardType.Text),
    Triple("idVoter", "Voter ID (EPIC)", KeyboardType.Text),
    Triple("idPassport", "Passport number", KeyboardType.Text),
    Triple("idDl", "Driving licence", KeyboardType.Text),
    Triple("idAbha", "ABHA health ID", KeyboardType.Number),
    Triple("idHealthPolicy", "Health insurance policy no.", KeyboardType.Text)
)

private val BLOOD_GROUPS = listOf("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-")

/** Shows only the last 4 characters, e.g. "XXXX XXXX 1234". */
fun maskId(v: String): String {
    val t = v.replace(" ", "")
    if (t.length <= 4) return if (t.isEmpty()) "" else "••••"
    return "•••• •••• " + t.takeLast(4)
}

@Composable
fun ProfileScreen(
    uid: String,
    profile: UserProfile,
    userDoc: Rec,
    familyIds: List<String>,
    repo: RecordRepository,
    onBack: () -> Unit
) {
    if (userDoc.isEmpty() || uid.isBlank() || uid != profile.uid) {
        Column {
            ScreenTopBar(title = "My Profile", onBack = onBack)
            Text("Waiting for your profile. Check your connection.", Modifier.padding(16.dp))
        }
        return
    }
    key(uid) { ProfileEditor(uid, profile, userDoc, familyIds, repo, onBack) }
}

@Composable
private fun ProfileEditor(
    uid: String, profile: UserProfile, userDoc: Rec, familyIds: List<String>,
    repo: RecordRepository, onBack: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var opened by remember { mutableStateOf(userDoc) }
    val recipients = remember { familyIds.toList() }
    var saveError by remember { mutableStateOf<String?>(null) }

    // Editable copy; starts from what is saved and is written only when Save is tapped.
    val text = remember {
        mutableStateMapOf<String, String>().also { m ->
            for (k in TEXT_KEYS) m[k] = (userDoc[k] as? String).orEmpty()
            if (m["displayName"].isNullOrBlank()) m["displayName"] = profile.name
            for (k in NUMBER_KEYS) m[k] = numberText(userDoc[k])
        }
    }
    val dates = remember {
        mutableStateMapOf<String, Long?>().also { m -> for (k in DATE_KEYS) m[k] = (userDoc[k] as? Number)?.toLong() }
    }
    val share = remember {
        mutableStateMapOf<String, Boolean>().also { m ->
            for ((k, def) in SHARE_KEYS) m[k] = (userDoc[k] as? Boolean) ?: def
        }
    }
    var photo by remember { mutableStateOf((userDoc["photoData"] as? String).orEmpty()) }
    var photoThumb by remember { mutableStateOf((userDoc["photoThumb"] as? String).orEmpty()) }
    var idsUnlocked by remember { mutableStateOf(false) }
    val owner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    DisposableEffect(owner) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_STOP) idsUnlocked = false
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    var appLock by remember { mutableStateOf(AppLock.isEnabled(context)) }
    var saving by remember { mutableStateOf(false) }

    // What was last saved, to know whether there are changes to keep before leaving.
    fun snapshot(): List<Any?> = listOf(text.toMap(), dates.toMap(), share.toMap(), photo, photoThumb)
    var baseline by remember { mutableStateOf(snapshot()) }
    val dirty = snapshot() != baseline
    var askLeave by remember { mutableStateOf(false) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            // Saved on this phone only. The family sees your Google photo instead.
            val ref = com.familyhub.app.ui.common.LocalPhotos.save(context, uri, 640, 85)
            if (ref != null) {
                photo = ref
                photoThumb = ""
            } else {
                Toast.makeText(context, "Could not read that picture.", Toast.LENGTH_LONG).show()
            }
        }
    }

    fun save(leave: Boolean = false) {
        if (saving) return
        if (text["displayName"].isNullOrBlank()) {
            saveError = "Enter a name for your profile."
            return
        }
        if (NUMBER_KEYS.any { key ->
                val value = text[key].orEmpty()
                value.isNotBlank() && parseNumber(value)?.let { it.isFinite() && it > 0 } != true
            }) {
            saveError = "Enter positive numbers for height and weight, or leave them blank."
            return
        }
        saveError = null
        saving = true
        val submitted = snapshot()
        val data = HashMap<String, Any?>()
        for (k in TEXT_KEYS) data[k] = text[k].orEmpty().trim()
        for (k in NUMBER_KEYS) data[k] = parseNumber(text[k].orEmpty())
        for (k in DATE_KEYS) data[k] = dates[k]
        for (k in SHARE_KEYS.keys) data[k] = share[k] ?: false
        data["photoData"] = photo
        data["photoThumb"] = photoThumb
        val name = text["displayName"].orEmpty().trim()
        if (name.isNotBlank()) data["name"] = name

        // What the family sees on the member card. Anything not shared is removed.
        val card = HashMap<String, Any?>()
        if (name.isNotBlank()) card["name"] = name
        card["photoData"] = if (share["sharePhoto"] == true && photoThumb.isNotBlank()) photoThumb else FieldValue.delete()
        val contact = share["shareContact"] == true
        card["phone"] = if (contact) text["phone"].orEmpty().trim() else FieldValue.delete()
        card["emergencyName"] = if (contact) text["emergency1Name"].orEmpty().trim() else FieldValue.delete()
        card["emergencyPhone"] = if (contact) text["emergency1Phone"].orEmpty().trim() else FieldValue.delete()
        card["dobMillis"] = if (share["shareDob"] == true && dates["dobMillis"] != null) dates["dobMillis"] else FieldValue.delete()
        card["anniversaryMillis"] =
            if (share["shareDob"] == true && dates["anniversaryMillis"] != null) dates["anniversaryMillis"] else FieldValue.delete()
        card["bloodGroup"] = if (share["shareBlood"] == true) text["bloodGroup"].orEmpty() else FieldValue.delete()
        val body = share["shareBody"] == true
        card["heightCm"] = if (body && data["heightCm"] != null) data["heightCm"] else FieldValue.delete()
        card["weightKg"] = if (body && data["weightKg"] != null) data["weightKg"] else FieldValue.delete()

        scope.launch {
            try {
                repo.saveProfile(uid, opened, data, recipients, card)
                opened = opened + data
                baseline = submitted
                if (leave && submitted == snapshot()) onBack()
                else Toast.makeText(context, if (submitted == snapshot()) "Profile saved" else
                    "Earlier changes saved. You have newer edits.", Toast.LENGTH_SHORT).show()
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (_: IllegalArgumentException) {
                saveError = "Your profile or family list changed. Review your edits before reopening the profile."
            } catch (_: Exception) {
                saveError = "Save not confirmed. Your edits are still here. Check your connection and try again."
            } finally {
                saving = false
            }
        }
    }

    androidx.activity.compose.BackHandler(enabled = dirty || saving) { if (!saving) askLeave = true }
    if (askLeave) {
        GlassDialog(
            onDismissRequest = { askLeave = false },
            title = { Text("Save your changes?") },
            text = { Text("You changed your profile. Save before leaving?") },
            confirmButton = {
                TextButton(onClick = {
                    askLeave = false
                    save(leave = true)
                }) { Text("Save", fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = {
                    askLeave = false
                    onBack()
                }) { Text("Discard") }
            }
        )
    }

    Column(modifier = Modifier.fillMaxSize()) {
        ScreenTopBar(title = "My Profile", onBack = { if (!saving) { if (dirty) askLeave = true else onBack() } }) {
            Button(
                onClick = { save() },
                enabled = dirty && !saving,
                shape = RoundedCornerShape(50),
                contentPadding = PaddingValues(horizontal = 18.dp, vertical = 6.dp),
                modifier = Modifier.padding(end = 8.dp)
            ) { Text(if (saving) "Saving…" else "Save", fontWeight = FontWeight.Bold) }
        }
        saveError?.let { message ->
            Text(message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite })
        }
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                GlassCard(shape = RoundedCornerShape(26.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        PersonAvatar(
                            name = text["displayName"].orEmpty(),
                            photoData = photo,
                            photoUrl = profile.photoUrl,
                            size = 104.dp
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(text["displayName"].orEmpty(), style = MaterialTheme.typography.titleLarge)
                        Text(
                            profile.email,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(top = 8.dp)) {
                            FilledTonalButton(onClick = {
                                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                            }) {
                                Icon(Icons.Outlined.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(if (photo.isBlank()) "Add photo" else "Change photo")
                            }
                            if (photo.isNotBlank()) {
                                TextButton(onClick = { photo = ""; photoThumb = "" }) { Text("Remove") }
                            }
                        }
                    }
                }
            }

            item { SectionTitle("About you") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextInput("Name", text["displayName"].orEmpty(), { text["displayName"] = it })
                        DatePickField("Date of birth", dates["dobMillis"], { dates["dobMillis"] = it })
                        DatePickField("Anniversary", dates["anniversaryMillis"], { dates["anniversaryMillis"] = it })
                        TextInput("Occupation", text["occupation"].orEmpty(), { text["occupation"] = it })
                        Text("Gender", style = MaterialTheme.typography.labelLarge)
                        ChoiceChips(listOf("Female", "Male", "Other"), text["gender"].orEmpty(), { text["gender"] = it })
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TextInput(
                                "Height (cm)", text["heightCm"].orEmpty(), { text["heightCm"] = it },
                                modifier = Modifier.weight(1f), keyboard = KeyboardType.Decimal
                            )
                            TextInput(
                                "Weight (kg)", text["weightKg"].orEmpty(), { text["weightKg"] = it },
                                modifier = Modifier.weight(1f), keyboard = KeyboardType.Decimal
                            )
                        }
                        val h = parseNumber(text["heightCm"].orEmpty())
                        val w = parseNumber(text["weightKg"].orEmpty())
                        val bmiNow = com.familyhub.app.health.HealthMath.bmi(h, w)
                        if (bmiNow != null) {
                            Text(
                                "BMI " + com.familyhub.app.health.HealthMath.bmiText(bmiNow),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                        Text("Blood group", style = MaterialTheme.typography.labelLarge)
                        ChoiceChips(BLOOD_GROUPS, text["bloodGroup"].orEmpty(), { text["bloodGroup"] = it })
                    }
                }
            }

            item { SectionTitle("Contact") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextInput("Mobile number", text["phone"].orEmpty(), { text["phone"] = it }, keyboard = KeyboardType.Phone)
                        TextInput("Other number", text["altPhone"].orEmpty(), { text["altPhone"] = it }, keyboard = KeyboardType.Phone)
                        TextInput("Address", text["address"].orEmpty(), { text["address"] = it }, singleLine = false)
                    }
                }
            }

            item { SectionTitle("Emergency contacts") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (n in 1..2) {
                            Text("Contact $n", style = MaterialTheme.typography.labelLarge)
                            TextInput("Name", text["emergency${n}Name"].orEmpty(), { text["emergency${n}Name"] = it })
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                TextInput(
                                    "Relation", text["emergency${n}Relation"].orEmpty(), { text["emergency${n}Relation"] = it },
                                    modifier = Modifier.weight(1f)
                                )
                                TextInput(
                                    "Phone", text["emergency${n}Phone"].orEmpty(), { text["emergency${n}Phone"] = it },
                                    modifier = Modifier.weight(1.3f), keyboard = KeyboardType.Phone
                                )
                            }
                        }
                    }
                }
            }

            item { SectionTitle("Health notes (only you)") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextInput("Allergies", text["allergies"].orEmpty(), { text["allergies"] = it }, singleLine = false)
                        TextInput("Conditions", text["conditions"].orEmpty(), { text["conditions"] = it }, singleLine = false)
                        TextInput("Health insurer (policy number goes in ID numbers)", text["healthInsurer"].orEmpty(), { text["healthInsurer"] = it })
                    }
                }
            }

            item { SectionTitle("ID numbers (only you)") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (!idsUnlocked) {
                            for ((key, label, _) in ID_FIELDS) {
                                val v = text[key].orEmpty()
                                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                                    Text(
                                        if (v.isBlank()) "Not added" else maskId(v),
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = if (v.isBlank()) 0.45f else 0.85f)
                                    )
                                }
                            }
                            Button(
                                onClick = {
                                    AppLock.authenticate(
                                        context, "Unlock ID numbers", "Confirm it's you to view or edit",
                                        onSuccess = { idsUnlocked = true },
                                        onFail = { msg -> Toast.makeText(context, msg, Toast.LENGTH_SHORT).show() }
                                    )
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Outlined.Fingerprint, contentDescription = null)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Unlock to view or edit")
                            }
                        } else {
                            for ((key, label, kb) in ID_FIELDS) {
                                TextInput(label, text[key].orEmpty(), { text[key] = it }, keyboard = kb)
                                if (key == "idPassport") {
                                    DatePickField("Passport expiry", dates["idPassportExpiry"], { dates["idPassportExpiry"] = it })
                                }
                                if (key == "idDl") {
                                    DatePickField("Licence expiry", dates["idDlExpiry"], { dates["idDlExpiry"] = it })
                                }
                            }
                            TextButton(onClick = { idsUnlocked = false }) {
                                Icon(Icons.Outlined.Lock, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Lock again")
                            }
                        }
                        Text(
                            "ID numbers are never shown to your family or sent to the AI assistant.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    }
                }
            }

            item { SectionTitle("Share with my family") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)) {
                        Text("Your name appears on active family cards. Choose which other details to share. When you save, details switched off are removed from your current family cards, including pending memberships.",
                            style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 8.dp))
                        ShareRow("Profile photo", "sharePhoto", share)
                        ShareRow("Phone and emergency contact", "shareContact", share)
                        ShareRow("Birthday and anniversary", "shareDob", share)
                        ShareRow("Blood group", "shareBlood", share)
                        ShareRow("Height and weight", "shareBody", share)
                    }
                }
            }

            item { SectionTitle("Security") }
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Lock SARAH AI", fontWeight = FontWeight.SemiBold)
                            Text(
                                "Ask for fingerprint or screen lock when the app opens",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                            )
                        }
                        Switch(checked = appLock, onCheckedChange = { on ->
                            if (on && !AppLock.canUse(context)) {
                                Toast.makeText(context, "Set up a fingerprint or screen lock on this phone first.", Toast.LENGTH_LONG).show()
                            } else {
                                AppLock.setEnabled(context, on)
                                appLock = on
                            }
                        })
                    }
                }
            }

        }
    }
}

@Composable
private fun ShareRow(label: String, key: String, share: MutableMap<String, Boolean>) {
    val checked = share[key] == true
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(checked, role = Role.Switch) { share[key] = it },
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = null)
    }
}
