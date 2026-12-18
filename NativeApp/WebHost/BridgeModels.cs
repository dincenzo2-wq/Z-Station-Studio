using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ZStationStudio.WebHost
{
    public static class BridgeJson
    {
        public static readonly JsonSerializerOptions Options = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true,
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
        };
    }

    public sealed class BridgeRequest
    {
        public string Id { get; set; } = string.Empty;
        public string Method { get; set; } = string.Empty;
        public JsonElement? Params { get; set; }
    }

    public sealed class BridgeResponse
    {
        public string Id { get; set; } = string.Empty;
        public bool Ok { get; set; }
        public object? Data { get; set; }
        public string? Error { get; set; }
    }

    public sealed class BridgeEvent
    {
        public string Event { get; set; } = string.Empty;
        public object? Payload { get; set; }
    }

    public sealed class MediaItemDto
    {
        public string FilePath { get; set; } = string.Empty;
        public string FileName { get; set; } = string.Empty;
        public string BaseName { get; set; } = string.Empty;
        public string RelativePath { get; set; } = string.Empty;
        public string Extension { get; set; } = string.Empty;
        public string FolderName { get; set; } = string.Empty;
        public long FileSize { get; set; }
        public string FileSizeText { get; set; } = string.Empty;
        public string CreatedDate { get; set; } = string.Empty;
        public string CreatedDateText { get; set; } = string.Empty;
        public double Duration { get; set; }
        public string DurationText { get; set; } = string.Empty;
        public string MediaType { get; set; } = "audio";
        public string ResolutionBadge { get; set; } = string.Empty;
        public bool IsCloudOnly { get; set; }
        public int MusicalKeyRoot { get; set; } = -1;
        public string MusicalKeyMode { get; set; } = string.Empty;
        public string MusicalKeyLabel { get; set; } = string.Empty;
        public List<string> Tags { get; set; } = new();
        public string? ThumbUrl { get; set; }
        public string? StripUrl { get; set; }
        public string? PreviewUrl { get; set; }
        public bool HasThumb { get; set; }
        public bool HasStrip { get; set; }
    }

    public sealed class BinNodeDto
    {
        public string Id { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string? ParentId { get; set; }
        public string? LinkedPath { get; set; }
        public bool IsLinkValid { get; set; } = true;
        public bool AutoSync { get; set; }
        public bool IsOpen { get; set; }
        public int DirectCount { get; set; }
        public int TotalCount { get; set; }
        public List<BinNodeDto> Children { get; set; } = new();
    }

    public sealed class TagSummaryDto
    {
        public string Name { get; set; } = string.Empty;
        public int Count { get; set; }
    }

    public sealed class BreadcrumbSegmentDto
    {
        public string? Id { get; set; }
        public string Name { get; set; } = string.Empty;
    }

    public sealed class AppStateDto
    {
        public string Version { get; set; } = "3.0.0";
        public bool AlwaysOnTop { get; set; }
        public bool AutoPreview { get; set; }
        public double Volume { get; set; } = 1.0;
        public bool IsMuted { get; set; }
        public bool IsLooping { get; set; }
        public string UiScaleMode { get; set; } = "auto";
        public double UiZoomFactor { get; set; } = 1.0;
        public int SettingsSaveDelaySeconds { get; set; } = 2;
        public double EffectiveZoomFactor { get; set; } = 1.0;
        public string DisplayLabel { get; set; } = string.Empty;
        public int DisplayDpiPercent { get; set; } = 100;
        public string CacheSizeText { get; set; } = "0 KB";
        public bool HasUpdateAvailable { get; set; }
        public string? LatestVersion { get; set; }
        public string? ReleaseNotes { get; set; }
        public int TotalFiles { get; set; }
        public int UntaggedCount { get; set; }
        public List<TagSummaryDto> AllTags { get; set; } = new();
        public List<BinNodeDto> Bins { get; set; } = new();
    }

    public sealed class QueryParamsDto
    {
        public string? FolderId { get; set; }
        public bool IncludeSubfolders { get; set; }
        public string Search { get; set; } = string.Empty;
        public List<string> Tags { get; set; } = new();
        public bool UntaggedOnly { get; set; }
        public bool TagLogicAnd { get; set; } = true;
        public string MediaType { get; set; } = "all";
        public int? KeyRoot { get; set; }
        public string? KeyMode { get; set; }
        public bool IncludeRelativeKey { get; set; }
        public string SortBy { get; set; } = "name";
        public bool SortDesc { get; set; }
    }

    public sealed class QueryResultDto
    {
        public List<MediaItemDto> Items { get; set; } = new();
        public List<BinNodeDto> Subfolders { get; set; } = new();
        public int TotalCount { get; set; }
        public int FilteredCount { get; set; }
        public int UntaggedCount { get; set; }
        public int[] KeyCounts { get; set; } = new int[12];
        public int DetectedKeyCount { get; set; }
        public int UnanalyzedLocalAudioCount { get; set; }
        public List<BreadcrumbSegmentDto> Breadcrumb { get; set; } = new();
    }

    public sealed class PlayerStateDto
    {
        public string? FilePath { get; set; }
        public bool IsPlaying { get; set; }
        public double CurrentTime { get; set; }
        public double Duration { get; set; }
        public float[]? Peaks { get; set; }
        public double InSec { get; set; }
        public double OutSec { get; set; }
    }

    public sealed class UpdateCheckDto
    {
        public bool IsSuccess { get; set; }
        public bool IsUpdateAvailable { get; set; }
        public string CurrentVersion { get; set; } = string.Empty;
        public string? LatestVersion { get; set; }
        public string? ReleaseNotes { get; set; }
        public string? SourceDescription { get; set; }
        public string? ErrorMessage { get; set; }
    }

    public sealed class CacheStatsDto
    {
        public string ActiveCacheDirectory { get; set; } = string.Empty;
        public bool IsCustomDirectory { get; set; }
        public int WaveformFileCount { get; set; }
        public long WaveformBytes { get; set; }
        public string WaveformSizeText { get; set; } = "0 KB";
        public int VideoFileCount { get; set; }
        public long VideoBytes { get; set; }
        public string VideoSizeText { get; set; } = "0 KB";
        public int IndexEntryCount { get; set; }
        public long IndexBytes { get; set; }
        public string IndexSizeText { get; set; } = "0 KB";
        public long TotalBytes { get; set; }
        public string TotalSizeText { get; set; } = "0 KB";
    }

    public sealed class TagFileStatsDto
    {
        public string FilePath { get; set; } = string.Empty;
        public bool Exists { get; set; }
        public long FileSizeBytes { get; set; }
        public string FileSizeText { get; set; } = "0 KB";
        public string LastModifiedText { get; set; } = "--";
        public int UniqueTagCount { get; set; }
        public int TaggedFileCount { get; set; }
        public int TotalImportedFiles { get; set; }
        public int UntaggedFileCount { get; set; }
        public int BinCount { get; set; }
        public int BackupFileCount { get; set; }
        public string BackupDirectory { get; set; } = string.Empty;
    }
}
