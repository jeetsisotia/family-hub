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

    // Package-local: the first-move planner/proof must use exactly the same
    // SDK typed canonicalization as the original read and fresh transaction.
    static Object special(Object value) {
        if (value instanceof Timestamp) {
            Timestamp time = (Timestamp)value;
            return new ScopeIdentity.Time(time.getSeconds(), time.getNanoseconds());
        }
        if (value instanceof Blob) return ((Blob)value).toBytes();
        // GeoPoint, DocumentReference, FieldValue, custom objects, Date, arbitrary
        // Number etc are intentionally outside this canonical contract.
        throw new IllegalArgumentException("Unsupported snapshot value");
    }

    /** Share the same typed Android canonicalizer for moved-live repository edits. */
    public static ScopeMovePlan.CanonicalSpecial canonicalAdapter() {
        return ScopeSnapshotFirebase::special;
    }

    /**
     * Capture this immediately before starting the async read. Both tokens and selected
     * family come from the repository, never from the request/form. Rotate the session
     * token after every auth transition (even a new session for the same uid) and rotate
     * selectionEpoch after every family selection transition, including A -> B -> A.
     * Use the same objects for snapshots within one stable session/selection.
     */
    public static ScopeSnapshot.SelectionContext captureSelection(
            FirebaseAuth auth, FirebaseUser captured, Object sessionToken,
            Object selectionEpoch, String selectedFamilyId) {
        requireAuth(auth, captured);
        ScopeSnapshot.SelectionContext result = new ScopeSnapshot.SelectionContext(
                captured.getUid(), captured, sessionToken, selectionEpoch, selectedFamilyId);
        requireAuth(auth, captured);
        return result;
    }

    /** A live repository state provider. Must not return a saved/form context or
     * manufacture a token when read; return the current auth/selection state. */
    public interface CurrentSelection { ScopeSnapshot.SelectionContext current(); }

    /** Committed cache may establish a form fingerprint; compare a fresh online
     * transaction snapshot before writes. Both selection arguments are required. */
    public static ScopeSnapshot.Read opened(FirebaseAuth auth, FirebaseUser captured,
            ScopeSnapshot.SelectionContext started, CurrentSelection live, DocumentSnapshot snapshot) {
        return adapt(auth, captured, started, live, snapshot, false);
    }

    /** For transaction/server reads that are about to authorize an edit or move. */
    public static ScopeSnapshot.Read fresh(FirebaseAuth auth, FirebaseUser captured,
            ScopeSnapshot.SelectionContext started, CurrentSelection live, DocumentSnapshot snapshot) {
        return adapt(auth, captured, started, live, snapshot, true);
    }

    private static void requireAuth(FirebaseAuth auth, FirebaseUser captured) {
        if (auth == null || captured == null || auth.getCurrentUser() != captured)
            throw new IllegalArgumentException("Your account changed. Reopen this record.");
    }

    /** Recheck both actual FirebaseUser and live session/selection tokens.
     * Call again before a write after any suspension; server rules are still required. */
    public static ScopeSnapshot.SelectionContext requireCurrentSelection(FirebaseAuth auth,
            FirebaseUser captured, ScopeSnapshot.SelectionContext started, CurrentSelection live) {
        requireAuth(auth, captured);
        if (started == null || live == null || !started.belongsTo(captured))
            throw new IllegalArgumentException("Missing authenticated selection context");
        ScopeSnapshot.SelectionContext current = live.current();
        started.requireSame(current);
        requireAuth(auth, captured);
        return current;
    }

    private static ScopeSnapshot.Read adapt(FirebaseAuth auth, FirebaseUser captured,
            ScopeSnapshot.SelectionContext started, CurrentSelection live, DocumentSnapshot snapshot,
            boolean requireServer) {
        requireCurrentSelection(auth, captured, started, live);
        if (snapshot == null || !snapshot.exists() || snapshot.getMetadata().hasPendingWrites()
                || (requireServer && snapshot.getMetadata().isFromCache()))
            throw new IllegalArgumentException("Connect and refresh this record.");
        ScopeSnapshot.Read result = ScopeSnapshot.fromCommittedSnapshot(snapshot.getReference().getPath(),
                started, snapshot.getData(DocumentSnapshot.ServerTimestampBehavior.NONE),
                ScopeSnapshotFirebase::special, requireServer);
        result.requireCurrent(requireCurrentSelection(auth, captured, started, live));
        return result;
    }
}
