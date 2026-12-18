export type MediaType = 'all' | 'audio' | 'video' | 'image' | 'design'

export type KeyMode = 'all' | 'major' | 'minor'

export type SortField = 'name' | 'folder' | 'created' | 'duration' | 'format' | 'size'

export type BinDropPosition = 'before' | 'inside' | 'after'

export interface MediaItem {
    filePath: string
    fileName: string
    baseName: string
    relativePath: string
    extension: string
    folderName: string
    fileSize: number
    fileSizeText: string
    createdDate: string
    createdDateText: string
    duration: number
    durationText: string
    mediaType: Exclude<MediaType, 'all'>
    resolutionBadge: string
    isCloudOnly: boolean
    musicalKeyRoot?: number
    musicalKeyMode?: string
    musicalKeyLabel?: string
    tags: string[]
    thumbUrl?: string
    stripUrl?: string
    previewUrl?: string
    hasThumb: boolean
    hasStrip: boolean
}

export interface BinNode {
    id: string
    name: string
    parentId?: string | null
    linkedPath?: string | null
    isLinkValid?: boolean
    autoSync: boolean
    isOpen: boolean
    directCount: number
    totalCount: number
    children: BinNode[]
}

export interface TagSummary {
    name: string
    count: number
}

export interface BreadcrumbSegment {
    id: string | null
    name: string
}

export interface AppState {
    version: string
    alwaysOnTop: boolean
    autoPreview: boolean
    volume: number
    isMuted: boolean
    isLooping: boolean
    uiScaleMode?: 'auto' | 'manual'
    uiZoomFactor?: number
    settingsSaveDelaySeconds?: number
    effectiveZoomFactor?: number
    displayLabel?: string
    displayDpiPercent?: number
    cacheSizeText: string
    hasUpdateAvailable: boolean
    latestVersion?: string
    releaseNotes?: string
    totalFiles: number
    untaggedCount: number
    allTags: TagSummary[]
    bins: BinNode[]
}

export interface QueryParams {
    folderId: string | null
    includeSubfolders: boolean
    search: string
    tags: string[]
    untaggedOnly: boolean
    tagLogicAnd: boolean
    mediaType: MediaType
    keyRoot?: number | null
    keyMode?: KeyMode
    includeRelativeKey?: boolean
    sortBy: SortField
    sortDesc: boolean
}

export interface QueryResult {
    items: MediaItem[]
    subfolders: BinNode[]
    totalCount: number
    filteredCount: number
    untaggedCount: number
    keyCounts?: number[]
    detectedKeyCount?: number
    unanalyzedLocalAudioCount?: number
    breadcrumb: BreadcrumbSegment[]
}

export interface PlayerState {
    filePath: string | null
    isPlaying: boolean
    currentTime: number
    duration: number
    peaks: number[] | null
    inSec: number
    outSec: number
}

export interface UpdateCheckDto {
    isSuccess: boolean
    isUpdateAvailable: boolean
    currentVersion: string
    latestVersion?: string
    releaseNotes?: string
    sourceDescription?: string
    errorMessage?: string
}

export interface CacheStats {
    activeCacheDirectory: string
    isCustomDirectory: boolean
    waveformFileCount: number
    waveformBytes: number
    waveformSizeText: string
    videoFileCount: number
    videoBytes: number
    videoSizeText: string
    indexEntryCount: number
    indexBytes: number
    indexSizeText: string
    totalBytes: number
    totalSizeText: string
}

export interface TagFileStats {
    filePath: string
    exists: boolean
    fileSizeBytes: number
    fileSizeText: string
    lastModifiedText: string
    uniqueTagCount: number
    taggedFileCount: number
    totalImportedFiles: number
    untaggedFileCount: number
    binCount: number
    backupFileCount: number
    backupDirectory: string
}

export interface DownloaderToolStatus {
    ytDlpOk: boolean
    ytDlpPath: string
    spotdlOk: boolean
    spotdlPath: string
    ffmpegOk: boolean
    ffmpegPath: string
    toolsDir: string
}

export interface DownloaderState {
    saveDirectory: string
    spotdlPath: string
    ytDlpPath: string
    apiToken: string
    apiPort: number
    autoImportToBin: boolean
    isDownloading: boolean
    settings: {
        format: string
        bitrate: string
        overwrite: string
        lyrics: boolean
        restrict: boolean
        artlistFormat: string
        artlistToken: string
        musicbedToken: string
    }
    toolStatus: DownloaderToolStatus
}

export interface RelinkCandidate {
    path: string
    sizeBytes: number
    sizeText: string
    modifiedText: string
    similarityScore: number
    isCloudOnly: boolean
}

export interface RelinkFileEntry {
    oldPath: string
    fileName: string
    oldSizeBytes: number
    status: 'matched' | 'ambiguous' | 'unmatched'
    matchMethod: string
    selectedNewPath?: string | null
    candidates: RelinkCandidate[]
}

export interface RelinkBinEntry {
    binId: string
    binName: string
    oldPath?: string | null
    newPath: string
    matchMethod: string
}

export interface SmartRelinkScanResult {
    cancelled: boolean
    targetDiskPath: string
    indexedFileCount: number
    indexedDirCount: number
    elapsedMs: number
    matchedFiles: RelinkFileEntry[]
    ambiguousFiles: RelinkFileEntry[]
    unmatchedFiles: RelinkFileEntry[]
    matchedBins: RelinkBinEntry[]
}
