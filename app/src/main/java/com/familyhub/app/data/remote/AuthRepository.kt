package com.familyhub.app.data.remote

import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.familyhub.app.BuildConfig
import com.familyhub.app.calling.CallSessions
import com.familyhub.app.data.model.UserProfile
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import androidx.credentials.exceptions.NoCredentialException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.crashlytics.FirebaseCrashlytics
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.SetOptions
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AuthRepository @Inject constructor(
    private val auth: FirebaseAuth,
    private val firestore: FirebaseFirestore
) {
    data class AuthState(val user: FirebaseUser?, val callAccount: CallSessions.Account?)

    private val callObservationLock = Any()
    private var observedCallAccount: CallSessions.Account? = null
    private var observedCallFamily: CallSessions.FamilyObservation? = null
    private var callProfileListener: ListenerRegistration? = null
    private var callMemberListener: ListenerRegistration? = null
    private val callAuthListener = FirebaseAuth.AuthStateListener { observeCallAccount(it.currentUser) }

    init {
        // A queued callback must fail closed even before Firebase dispatches the next auth event.
        CallSessions.installAuthIdentityProvider {
            val user = auth.currentUser
            user?.uid to user
        }
        observeCallAccount(auth.currentUser)
        // This singleton owns call identity while a foreground call service outlives its Activity.
        auth.addAuthStateListener(callAuthListener)
    }

    private fun observeCallAccount(user: FirebaseUser?): CallSessions.Account? = synchronized(callObservationLock) {
        if (auth.currentUser !== user) return@synchronized null
        val account = CallSessions.observeAccount(user?.uid, user)
        if (observedCallAccount !== account) {
            callProfileListener?.remove()
            callMemberListener?.remove()
            callProfileListener = null
            callMemberListener = null
            observedCallAccount = account
            observedCallFamily = null
            if (account != null) {
                callProfileListener = firestore.collection("users").document(account.uid)
                    .addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                        synchronized(callObservationLock) {
                            if (observedCallAccount !== account || !CallSessions.isCurrentAccount(account)) return@addSnapshotListener
                            val selectedFamily = if (error == null) {
                                runCatching { snapshot?.getString("activeFamilyId") }.getOrNull()
                            } else null
                            val familyId = selectedFamily.orEmpty()
                            val observation = CallSessions.observeFamily(account, familyId)
                            CallSessions.observeNotificationProfile(account, selectedFamily.takeIf {
                                snapshot != null && snapshot.exists() && !snapshot.metadata.isFromCache &&
                                    !snapshot.metadata.hasPendingWrites()
                            })
                            if (observedCallFamily !== observation) {
                                callMemberListener?.remove()
                                callMemberListener = null
                                observedCallFamily = observation
                                if (observation != null) observeCallMembership(account, observation)
                            }
                        }
                    }
            }
        }
        account
    }

    private fun observeCallMembership(account: CallSessions.Account, observation: CallSessions.FamilyObservation) {
        callMemberListener = firestore.collection("families").document(observation.familyId)
            .collection("members").document(account.uid)
            .addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                synchronized(callObservationLock) {
                    if (observedCallAccount !== account || observedCallFamily !== observation || !CallSessions.isCurrentAccount(account)) return@addSnapshotListener
                    val active = error == null && runCatching {
                        snapshot?.exists() == true && snapshot.getString("status") == "ACTIVE"
                    }.getOrDefault(false)
                    if (!active) {
                        // Actual errors/removal/revocation stop media; the UI's optimistic status fallback is not authority.
                        CallSessions.observeAccess(observation, false)
                    } else if (snapshot != null && !snapshot.metadata.isFromCache && !snapshot.metadata.hasPendingWrites()) {
                        // A cached or local pending ACTIVE value cannot resurrect an invalidated lifetime.
                        CallSessions.observeAccess(observation, true)
                    }
                }
            }
    }

    val authStateFlow: Flow<AuthState> = callbackFlow {
        val listener = FirebaseAuth.AuthStateListener {
            val user = it.currentUser
            trySend(AuthState(user, observeCallAccount(user)))
        }
        auth.addAuthStateListener(listener)
        awaitClose { auth.removeAuthStateListener(listener) }
    }

    fun observeUserProfile(uid: String): Flow<UserProfile?> = callbackFlow {
        val reg = firestore.collection("users").document(uid)
            .addSnapshotListener { snap, _ ->
                trySend(runCatching { snap?.toObject(UserProfile::class.java) }.getOrNull())
            }
        awaitClose { reg.remove() }
    }

    suspend fun signInWithGoogle(context: Context): Result<UserProfile> {
        return try {
            val webClientId = BuildConfig.GOOGLE_WEB_CLIENT_ID.trim()
            if (webClientId.isEmpty()) {
                return Result.failure(IllegalStateException(
                    "GOOGLE_WEB_CLIENT_ID is empty in this build. Add it under GitHub > Settings > Secrets > Actions and rebuild."))
            }
            val credentialManager = CredentialManager.create(context)
            // Explicit "Continue with Google" button flow: always shows the account chooser.
            val signInOption = GetSignInWithGoogleOption.Builder(webClientId).build()
            val request = GetCredentialRequest.Builder()
                .addCredentialOption(signInOption)
                .build()

            val result = credentialManager.getCredential(context = context, request = request)
            val credential = result.credential

            if (credential is CustomCredential &&
                credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
            ) {
                val googleCred = GoogleIdTokenCredential.createFrom(credential.data)
                val firebaseCred = GoogleAuthProvider.getCredential(googleCred.idToken, null)
                val authResult = auth.signInWithCredential(firebaseCred).await()
                val fbUser = authResult.user ?: return Result.failure(IllegalStateException("Missing Firebase user"))

                val existingSnap = firestore.collection("users").document(fbUser.uid).get().await()
                val existing = existingSnap.toObject(UserProfile::class.java)
                val profile = (existing ?: UserProfile(uid = fbUser.uid)).copy(
                    uid = fbUser.uid,
                    name = fbUser.displayName ?: existing?.name ?: "Family Member",
                    email = fbUser.email ?: existing?.email.orEmpty(),
                    photoUrl = fbUser.photoUrl?.toString() ?: existing?.photoUrl.orEmpty()
                )

                firestore.collection("users").document(fbUser.uid)
                    .set(profile, SetOptions.merge())
                    .await()

                Result.success(profile)
            } else {
                Result.failure(IllegalArgumentException("Unsupported credential type"))
            }
        } catch (e: GetCredentialCancellationException) {
            Result.failure(Exception("Sign-in cancelled."))
        } catch (e: NoCredentialException) {
            Result.failure(Exception(
                "No Google credential (${e.type}). Usually the APK signing SHA-1 or the Web client ID " +
                "does not match Firebase, or no Google account is added on this phone."))
        } catch (e: GetCredentialException) {
            report(e)
            Result.failure(Exception("${e.javaClass.simpleName} (${e.type}): ${e.message}"))
        } catch (e: Exception) {
            report(e)
            Result.failure(Exception("${e.javaClass.simpleName}: ${e.message}"))
        }
    }

    /** Sends a non-fatal sign-in error to Crashlytics so it can be checked in the Firebase console. */
    private fun report(e: Exception) {
        try {
            FirebaseCrashlytics.getInstance().recordException(e)
        } catch (_: Exception) {
        }
    }

    suspend fun signOutAndSwitchAccount(context: Context) {
        // This phone stops getting the old account's notifications before the account changes.
        try { PushHooks.beforeSignOut() } catch (_: Exception) { }
        CallSessions.invalidateAccount()
        try {
            CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
        } catch (e: Exception) {
            // Some phones have no credential provider to clear; signing out of Firebase is what matters.
        }
        // Safety contacts and the emergency card belong to the signed-in account only (see SafetySignOut).
        com.familyhub.app.safety.SafetySignOut.run(context, auth.currentUser?.uid)
        auth.signOut()
    }

    suspend fun deleteAccountWithOwnershipCheck(activeFamilyId: String): Result<Unit> {
        val user = auth.currentUser ?: return Result.failure(Exception("Not signed in"))
        if (activeFamilyId.isNotBlank()) {
            val familySnap = firestore.collection("families").document(activeFamilyId).get().await()
            if (familySnap.getString("ownerUid") == user.uid) {
                return Result.failure(Exception("Transfer Family Ownership before deleting your account."))
            }
            firestore.collection("families").document(activeFamilyId)
                .collection("members").document(user.uid).delete().await()
        }
        firestore.collection("users").document(user.uid).delete().await()
        user.delete().await()
        return Result.success(Unit)
    }
}
