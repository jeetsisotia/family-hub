package com.google.firebase.auth

data class FirebaseUser(val uid: String)
class FirebaseAuth private constructor() {
    @Volatile var currentUser: FirebaseUser? = null
    companion object {
        private val instance = FirebaseAuth()
        fun getInstance() = instance
    }
}
