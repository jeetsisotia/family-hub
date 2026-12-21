package com.familyhub.app.money.scope;

import com.google.firebase.Timestamp;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.Blob;
import com.google.firebase.firestore.DocumentSnapshot;

/**
 * Native Android SDK bridge. Numeric type tags are known in Android Firestore snapshots:
 * Long = integer, Double = binary64. A web SDK's untyped JS number cannot distinguish
 * 42L from 42.0; it must use a proven typed wire adapter and identical golden vectors
 * before enabling schema-aware writes. This bridge is not that proof.
 */
public final class ScopeSnapshotFirebase {
    private ScopeSnapshotFirebase() {}

    private static Object special(Object value) {
        if (value instanceof Timestamp) {
            Timestamp time = (Timestamp)value;
            return new ScopeIdentity.Time(time.getSeconds(), time.getNanoseconds());
        }
        if (value instanceof Blob) return ((Blob)value).toBytes();
        // GeoPoint, DocumentReference, FieldValue, custom objects, Date, arbitrary
        // Number etc are intentionally outside this canonical contract.
        throw new IllegalArgumentException("Unsupported snapshot value");
    }

    /**
     * Call with the actual Firebase user captured when starting the read, never a UID
     * supplied by a form. Committed cache may establish an opened fingerprint; a fresh
     * online transaction must still compare the authoritative server read before writes.
     */
    public static ScopeSnapshot.Read opened(FirebaseAuth auth, FirebaseUser captured, DocumentSnapshot snapshot) {
        return adapt(auth, captured, snapshot, false);
    }

    /** For transaction/server reads that are about to authorize an edit or move. */
    public static ScopeSnapshot.Read fresh(FirebaseAuth auth, FirebaseUser captured, DocumentSnapshot snapshot) {
        return adapt(auth, captured, snapshot, true);
    }

    private static ScopeSnapshot.Read adapt(FirebaseAuth auth, FirebaseUser captured,
                                            DocumentSnapshot snapshot, boolean requireServer) {
        if (auth == null || captured == null || auth.getCurrentUser() != captured)
            throw new IllegalArgumentException("Your account changed. Reopen this record.");
        if (snapshot == null || !snapshot.exists() || snapshot.getMetadata().hasPendingWrites()
                || (requireServer && snapshot.getMetadata().isFromCache()))
            throw new IllegalArgumentException("Connect and refresh this record.");
        ScopeSnapshot.Read result = ScopeSnapshot.fromCommittedSnapshot(snapshot.getReference().getPath(),
                captured.getUid(), snapshot.getData(DocumentSnapshot.ServerTimestampBehavior.NONE),
                ScopeSnapshotFirebase::special, requireServer);
        if (auth.getCurrentUser() != captured)
            throw new IllegalArgumentException("Your account changed. Reopen this record.");
        return result;
    }
}
