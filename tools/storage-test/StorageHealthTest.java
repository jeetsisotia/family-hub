package com.familyhub.app.storage;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.FileVisitResult;
import java.util.Comparator;

public final class StorageHealthTest {
    private static int checks;
    private static void check(boolean condition, String name) {
        checks++;
        if (!condition) throw new AssertionError(name);
    }

    public static void main(String[] args) throws Exception {
        Path base = Files.createTempDirectory("storage-health-test");
        try {
            Path cache = Files.createDirectory(base.resolve("cache"));
            Path outside = Files.createDirectory(base.resolve("outside"));
            Files.write(outside.resolve("not-cache"), new byte[500]);
            Path first = Files.write(cache.resolve("first"), new byte[7]);
            Path nested = Files.createDirectory(cache.resolve("nested"));
            Files.write(nested.resolve("second"), new byte[13]);
            Files.createSymbolicLink(cache.resolve("linked"), outside);
            Files.createSymbolicLink(cache.resolve("loop"), cache);
            StorageHealth.Cache full = StorageHealth.readCache(cache);
            check(full.coverage == StorageHealth.Coverage.COMPLETE, "complete regular-file walk");
            check(full.observedBytes == 20, "nested files counted; symlinks excluded");
            check(StorageHealth.readCache(cache, 1, 32).coverage == StorageHealth.Coverage.PARTIAL, "entry cap");
            check(StorageHealth.readCache(cache, 100, 1).coverage == StorageHealth.Coverage.PARTIAL, "depth cap");
            check(StorageHealth.readCache(base.resolve("missing")).coverage == StorageHealth.Coverage.UNAVAILABLE, "missing root");
            check(StorageHealth.readCache(first).coverage == StorageHealth.Coverage.UNAVAILABLE, "non-directory root");
            check(StorageHealth.readCache(cache.resolve("linked")).coverage == StorageHealth.Coverage.UNAVAILABLE, "symlink root");
            Path empty = Files.createDirectory(base.resolve("empty"));
            check(StorageHealth.readCache(empty).coverage == StorageHealth.Coverage.COMPLETE, "empty directory known");
            check(StorageHealth.readCache(empty).observedBytes == 0, "empty is zero");
            check(StorageHealth.readCache(cache, 5, 32).coverage == StorageHealth.Coverage.COMPLETE, "exact entry cap completes");
            StorageHealth.Volume volume = StorageHealth.readVolume(cache);
            check(volume.available && volume.totalBytes > 0 && volume.usableBytes >= 0 && volume.usableBytes <= volume.totalBytes, "actual volume");
            check(!StorageHealth.readVolume(base.resolve("missing")).available, "unavailable volume");
            check(!StorageHealth.volume(0, 0).available, "unknown total is not full disk");
            check(!StorageHealth.volume(10, 11).available, "inconsistent volume");
            check(!StorageHealth.volume(10, -1).available, "negative usable");
            check(StorageHealth.volume(10, 0).available, "actual full volume");
            StorageHealth.Counter counter = new StorageHealth.Counter(1);
            check(counter.visit() == FileVisitResult.CONTINUE, "first entry");
            check(counter.visit() == FileVisitResult.TERMINATE && counter.partial, "stop on extra entry");
            counter.add(Long.MAX_VALUE);
            counter.add(1);
            check(counter.partial && counter.bytes == Long.MAX_VALUE, "overflow stays bounded");
            StorageHealth.Counter negative = new StorageHealth.Counter(1);
            negative.add(-1);
            check(negative.partial && negative.bytes == 0, "negative size flagged");
            check(Files.size(first) == 7 && Files.size(outside.resolve("not-cache")) == 500 &&
                    Files.isSymbolicLink(cache.resolve("linked")), "read only; no cache or external mutation");
            System.out.println("StorageHealth: " + checks + " checks ALL PASSED");
        } finally {
            try (java.util.stream.Stream<Path> paths = Files.walk(base)) {
                for (Path path : (Iterable<Path>) paths.sorted(Comparator.reverseOrder())::iterator) Files.delete(path);
            }
        }
    }
}
