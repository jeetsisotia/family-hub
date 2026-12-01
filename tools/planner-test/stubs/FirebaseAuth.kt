package com.google.firebase.auth

class FirebaseUser(val uid: String)

class FirebaseAuth private constructor() {
    var currentUser: FirebaseUser? = null
    companion object {
        private val instance = FirebaseAuth()
        fun getInstance(): FirebaseAuth = instance
    }
}
