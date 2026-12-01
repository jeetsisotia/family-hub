package com.google.firebase.auth

data class UserInfo(val providerId: String, val email: String?)
data class FirebaseUser(val uid: String, val providerData: List<UserInfo>)
class FirebaseAuth private constructor() {
    @Volatile var currentUser: FirebaseUser? = null
    companion object {
        private val instance = FirebaseAuth()
        fun getInstance() = instance
    }
}
