package com.familyhub.app.storage;

import java.io.IOException;
import java.nio.file.FileVisitResult;
import java.nio.file.FileStore;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.EnumSet;
import java.util.Objects;

/**
 * Read-only, device-local storage diagnostics for the app's own data volume and internal cache.
 * No file contents, paths, account IDs, persistence, network calls, or cleanup operations.
 * Call on a background thread with Context.getFilesDir()/getCacheDir(); never use user input as roots.
 */
public final class StorageHealth {
    private StorageHealth() {}

    public enum Coverage { COMPLETE, PARTIAL, UNAVAILABLE }

    /** Usable space is the space available to the app, not total free blocks or guaranteed write capacity. */
    public static final class Volume {
        public final long totalBytes;
        public final long usableBytes;
        public final boolean available;

        private Volume(long totalBytes, long usableBytes, boolean available) {
            this.totalBytes = totalBytes;
            this.usableBytes = usableBytes;
            this.available = available;
        }
    }

    /** Logical regular-file bytes observed, not allocated blocks or necessarily reclaimable bytes. */
    public static final class Cache {
        public final long observedBytes;
        public final Coverage coverage;

        private Cache(long observedBytes, Coverage coverage) {
            this.observedBytes = observedBytes;
            this.coverage = coverage;
        }
    }

    public static Volume readVolume(Path appFilesDirectory) {
        try {
            if (!Files.isDirectory(appFilesDirectory, LinkOption.NOFOLLOW_LINKS)) {
                return new Volume(0, 0, false);
            }
            FileStore store = Files.getFileStore(appFilesDirectory);
            return volume(store.getTotalSpace(), store.getUsableSpace());
        } catch (IOException | SecurityException ex) {
            return new Volume(0, 0, false);
        }
    }

    /** For a caller that already asked the phone another way. Impossible values are reported as unavailable. */
    public static Volume volume(long total, long usable) {
        if (total <= 0 || usable < 0 || usable > total) return new Volume(0, 0, false);
        return new Volume(total, usable, true);
    }

    /** A finite walk even for very large caches. A partial result is never presented as an exact total. */
    public static Cache readCache(Path internalCacheDirectory) {
        return readCache(internalCacheDirectory, 10_000, 32);
    }

    static Cache readCache(Path root, int maxEntries, int maxDepth) {
        Objects.requireNonNull(root);
        if (maxEntries < 1 || maxDepth < 1) throw new IllegalArgumentException("Invalid scan limits");
        Counter counter = new Counter(maxEntries);
        try {
            if (!Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS)) return new Cache(0, Coverage.UNAVAILABLE);
            Files.walkFileTree(root, EnumSet.noneOf(java.nio.file.FileVisitOption.class), maxDepth,
                    new SimpleFileVisitor<Path>() {
                        @Override public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                            if (dir.equals(root)) return FileVisitResult.CONTINUE;
                            return counter.visit();
                        }

                        @Override public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                            FileVisitResult result = counter.visit();
                            if (result == FileVisitResult.TERMINATE) return result;
                            if (attrs.isDirectory()) {
                                // At the depth boundary, walkFileTree reports a directory as a file.
                                counter.partial = true;
                            } else if (attrs.isRegularFile()) {
                                counter.add(attrs.size());
                            }
                            // Symbolic links and special files are never followed or counted.
                            return FileVisitResult.CONTINUE;
                        }

                        @Override public FileVisitResult visitFileFailed(Path file, IOException ex) {
                            counter.partial = true;
                            return counter.visit();
                        }

                        @Override public FileVisitResult postVisitDirectory(Path dir, IOException ex) {
                            if (ex != null) counter.partial = true;
                            return FileVisitResult.CONTINUE;
                        }
                    });
        } catch (IOException | SecurityException ex) {
            return new Cache(counter.bytes, counter.entries == 0 ? Coverage.UNAVAILABLE : Coverage.PARTIAL);
        }
        return new Cache(counter.bytes, counter.partial ? Coverage.PARTIAL : Coverage.COMPLETE);
    }

    static final class Counter {
        private final int maxEntries;
        int entries;
        long bytes;
        boolean partial;

        Counter(int maxEntries) {
            this.maxEntries = maxEntries;
        }

        FileVisitResult visit() {
            if (entries >= maxEntries) {
                partial = true;
                return FileVisitResult.TERMINATE;
            }
            entries++;
            return FileVisitResult.CONTINUE;
        }

        void add(long size) {
            if (size < 0 || size > Long.MAX_VALUE - bytes) {
                partial = true;
                return;
            }
            bytes += size;
        }
    }
}
