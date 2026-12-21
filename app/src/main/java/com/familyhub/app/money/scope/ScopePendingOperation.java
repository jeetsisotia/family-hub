package com.familyhub.app.money.scope;

import java.util.Arrays;
import java.util.Objects;

/**
 * Immutable metadata for a pending scope move. No business payload is retained.
 * Identity is always derived through the reviewed canonical codec; schema-1 freshness
 * also requires comparing the source fingerprint, even though its ID binds the revision.
 */
public final class ScopePendingOperation {
    private final String uid;
    private final String sourcePath;
    private final String destinationPath;
    private final int sourceSchema;
    private final Long sourceRevision;
    private final byte[] sourceFingerprint;
    private final byte[] payloadFingerprint;
    private final String operationId;
    private final String priorMoveId;

    public ScopePendingOperation(String uid, String sourcePath, String destinationPath,
                                 int sourceSchema, Long sourceRevision,
                                 byte[] sourceFingerprint, byte[] payloadFingerprint) {
        this(uid, sourcePath, destinationPath, sourceSchema, sourceRevision, sourceFingerprint, payloadFingerprint, null);
    }

    /** A reverse retains only the prior private event's ID for exact-path recovery.
     * It is bound by the original source fingerprint, not a new identity format. */
    public ScopePendingOperation(String uid, String sourcePath, String destinationPath,
                                 int sourceSchema, Long sourceRevision,
                                 byte[] sourceFingerprint, byte[] payloadFingerprint, String priorMoveId) {
        if (sourceSchema != 0 && sourceSchema != 1)
            throw new IllegalArgumentException("Unsupported source schema");
        if ((sourceSchema == 0) != (sourceRevision == null))
            throw new IllegalArgumentException("Invalid source version");
        // A successful move must be able to advance the revision.
        if (sourceRevision != null && (sourceRevision < 0 || sourceRevision == Long.MAX_VALUE))
            throw new IllegalArgumentException("Invalid source revision");
        this.sourceFingerprint = digestCopy(sourceFingerprint);
        this.payloadFingerprint = digestCopy(payloadFingerprint);
        this.operationId = ScopeIdentity.operationId(uid, sourcePath, destinationPath, sourceRevision,
                sourceSchema == 0 ? this.sourceFingerprint : null, this.payloadFingerprint);
        if (priorMoveId != null && (sourceSchema != 1 || !priorMoveId.matches("^[0-9a-f]{64}$") || priorMoveId.equals(operationId)))
            throw new IllegalArgumentException("Invalid previous move identity");
        this.priorMoveId = priorMoveId;
        this.uid = uid;
        this.sourcePath = sourcePath;
        this.destinationPath = destinationPath;
        this.sourceSchema = sourceSchema;
        this.sourceRevision = sourceRevision;
    }

    private static byte[] digestCopy(byte[] value) {
        if (value == null || value.length != 32)
            throw new IllegalArgumentException("Invalid fingerprint");
        return value.clone();
    }

    public String getUid() { return uid; }
    public String getSourcePath() { return sourcePath; }
    public String getDestinationPath() { return destinationPath; }
    public int getSourceSchema() { return sourceSchema; }
    public Long getSourceRevision() { return sourceRevision; }
    public byte[] getSourceFingerprint() { return sourceFingerprint.clone(); }
    public byte[] getPayloadFingerprint() { return payloadFingerprint.clone(); }
    public String getOperationId() { return operationId; }
    public String getPriorMoveId() { return priorMoveId; }

    boolean overlaps(ScopePendingOperation other) {
        return sourcePath.equals(other.sourcePath) || sourcePath.equals(other.destinationPath) ||
                destinationPath.equals(other.sourcePath) || destinationPath.equals(other.destinationPath);
    }

    @Override public boolean equals(Object value) {
        if (!(value instanceof ScopePendingOperation)) return false;
        ScopePendingOperation other = (ScopePendingOperation) value;
        return uid.equals(other.uid) && sourcePath.equals(other.sourcePath) &&
                destinationPath.equals(other.destinationPath) && sourceSchema == other.sourceSchema &&
                Objects.equals(sourceRevision, other.sourceRevision) && operationId.equals(other.operationId) &&
                Objects.equals(priorMoveId, other.priorMoveId) &&
                Arrays.equals(sourceFingerprint, other.sourceFingerprint) &&
                Arrays.equals(payloadFingerprint, other.payloadFingerprint);
    }

    @Override public int hashCode() {
        return operationId.hashCode();
    }

    @Override public String toString() { return "ScopePendingOperation"; }
}
