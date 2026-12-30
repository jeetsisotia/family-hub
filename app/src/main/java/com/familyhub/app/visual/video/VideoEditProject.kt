package com.familyhub.app.visual.video

/**
 * Immutable edit decision model for SARAH AI Video Studio.
 *
 * Keeps the edit recipe separate from media decoding/export so the timeline can be
 * previewed, revised, undone and eventually rendered by Media3 Transformer.
 */
data class VideoClip(
    val id: String,
    val uri: String,
    val sourceDurationMs: Long,
    val trimStartMs: Long = 0L,
    val trimEndMs: Long = sourceDurationMs,
    val playbackSpeed: Float = 1f,
    val muted: Boolean = false,
    val volume: Float = 1f,
    val rotationDegrees: Int = 0
) {
    init {
        require(id.isNotBlank())
        require(uri.isNotBlank())
        require(sourceDurationMs > 0)
        require(trimStartMs >= 0 && trimEndMs <= sourceDurationMs && trimStartMs < trimEndMs)
        require(playbackSpeed in 0.25f..4f)
        require(volume in 0f..2f)
        require(rotationDegrees % 90 == 0)
    }

    val sourceLengthMs: Long get() = trimEndMs - trimStartMs
    val timelineLengthMs: Long get() = (sourceLengthMs / playbackSpeed).toLong()
}

enum class VideoAspectRatio(val width: Int, val height: Int) {
    ORIGINAL(0, 0),
    LANDSCAPE_16_9(16, 9),
    PORTRAIT_9_16(9, 16),
    SQUARE_1_1(1, 1),
    CLASSIC_4_3(4, 3)
}

enum class VideoResolution(val width: Int, val height: Int) {
    HD_720(1280, 720),
    FULL_HD_1080(1920, 1080),
    UHD_4K(3840, 2160)
}

enum class VideoCodec { H264, H265 }

data class VideoExportSettings(
    val resolution: VideoResolution = VideoResolution.FULL_HD_1080,
    val frameRate: Int = 30,
    val bitrateBitsPerSecond: Int = 8_000_000,
    val codec: VideoCodec = VideoCodec.H264,
    val preserveAudio: Boolean = true
) {
    init {
        require(frameRate in setOf(24, 25, 30, 50, 60))
        require(bitrateBitsPerSecond in 500_000..100_000_000)
    }

    /** Never offer an output larger than the source unless the user explicitly enables upscale. */
    fun supportedFor(sourceWidth: Int, sourceHeight: Int, allowUpscale: Boolean = false): Boolean {
        if (sourceWidth <= 0 || sourceHeight <= 0) return false
        return allowUpscale ||
            (resolution.width <= maxOf(sourceWidth, sourceHeight) &&
                resolution.height <= minOf(sourceWidth, sourceHeight) ||
                resolution == VideoResolution.UHD_4K && maxOf(sourceWidth, sourceHeight) >= 3840)
    }
}

data class VideoEditProject(
    val clips: List<VideoClip> = emptyList(),
    val aspectRatio: VideoAspectRatio = VideoAspectRatio.ORIGINAL,
    val export: VideoExportSettings = VideoExportSettings()
) {
    val durationMs: Long get() = clips.sumOf { it.timelineLengthMs }
    val isExportable: Boolean get() = clips.isNotEmpty() && durationMs > 0

    fun add(clip: VideoClip): VideoEditProject {
        require(clips.none { it.id == clip.id }) { "Clip IDs must be unique" }
        return copy(clips = clips + clip)
    }

    fun remove(clipId: String): VideoEditProject =
        copy(clips = clips.filterNot { it.id == clipId })

    fun move(fromIndex: Int, toIndex: Int): VideoEditProject {
        require(fromIndex in clips.indices && toIndex in clips.indices)
        val reordered = clips.toMutableList()
        val item = reordered.removeAt(fromIndex)
        reordered.add(toIndex, item)
        return copy(clips = reordered)
    }

    fun updateClip(clipId: String, transform: (VideoClip) -> VideoClip): VideoEditProject {
        require(clips.any { it.id == clipId }) { "Clip not found" }
        return copy(clips = clips.map { if (it.id == clipId) transform(it) else it })
    }

    /** Split a clip at a source-time position; both halves retain all playback/audio settings. */
    fun split(clipId: String, sourceTimeMs: Long, secondId: String): VideoEditProject {
        require(secondId.isNotBlank() && clips.none { it.id == secondId })
        val clip = clips.firstOrNull { it.id == clipId } ?: error("Clip not found")
        require(sourceTimeMs > clip.trimStartMs && sourceTimeMs < clip.trimEndMs)
        val first = clip.copy(trimEndMs = sourceTimeMs)
        val second = clip.copy(id = secondId, trimStartMs = sourceTimeMs)
        val index = clips.indexOf(clip)
        val result = clips.toMutableList().apply {
            this[index] = first
            add(index + 1, second)
        }
        return copy(clips = result)
    }
}
