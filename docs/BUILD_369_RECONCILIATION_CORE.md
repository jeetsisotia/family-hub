# Build 369 reconciliation source checkpoint (parallel slice)

Developed against reverse base 7ea550b418fd1e777f0d89e3b3443d5368b0b52c; published atop non-overlapping moved-live successor 50140cac8a5fc9adeb73f698110070fcfd0d2d89; claim #118 comment 7912395120.
Only new files. Does not overlap the moved-live lifecycle claim.

Read-only core classifies cross-scope same ID or lineage, conservative exact
typed expense/income business-key matches, malformed schema or move metadata,
and missing/inconsistent/unverified reciprocal pairs. Only covered collections
and authorized family paths are accepted, and the report includes only paths
of documents already present in the scan. A missing collection cannot prove
an orphan; a foreign member's private counterpart is never constructed or
reported. An edited/deleted moved-live row may have an advanced revision
while the paired move tombstone remains frozen. Candidates are NOT proof
of duplication, commitment, or permission to repair. No writes or auto-delete.

Local Java 17 source/target (JDK 21 compiler API) regression: 31 checks passed.
This is neither Firebase rules nor Android integration testing.

Remaining: trusted server-only adapter must enumerate accessible family paths
and validate current account/session/membership and finance permissions before
and after scans and before display; report incomplete coverage (including
revoked family access). UI must display actual dates, amounts and dependency
links from current authorized docs, not infer them; review connected graphs
before any explicit repair. Immutable event reconciliation and exact journal
completion proof are separate mandatory work. Add this test to the integration
unit workflow and have independent QA review the exact integrated head. Do
not activate moves, deploy rules or publish this checkpoint.
