/* Spotify & YouTube Downloader Extension - popup.js */

let serverPort = 5500;
let isConnected = false;
let activeSource = null;
let activeUrl = "";
let currentConfig = null;
let activeJobInterval = null;
let apiToken = "";

// Spotify download mode states
let tabUrl = "";
let tabTitle = "";
let playingTrackUrl = "";
let playingTrackTitle = "";
let currentSpotifyMode = "tab";

// --- DOM ELEMENTS ---
const elements = {
    statusContainer: document.getElementById("status-container"),
    statusDot: document.getElementById("status-dot"),
    statusText: document.getElementById("status-text"),
    authCard: document.getElementById("auth-card"),
    tokenInput: document.getElementById("token-input"),
    btnSaveToken: document.getElementById("btn-save-token"),
    mainWorkspace: document.getElementById("main-workspace"),
    sourceBadge: document.getElementById("source-badge"),
    tabTitle: document.getElementById("tab-title"),
    activeUrl: document.getElementById("active-url"),
    quickSettings: document.getElementById("quick-settings"),
    spotifyRow: document.getElementById("spotify-row"),
    youtubeRow: document.getElementById("youtube-row"),
    ytMode: document.getElementById("yt-mode"),
    ytQualityItem: document.getElementById("yt-quality-item"),
    ytQuality: document.getElementById("yt-quality"),
    btnDownload: document.getElementById("btn-download"),
    downloadSpinner: document.getElementById("download-spinner"),
    btnText: document.getElementById("btn-text"),
    miniTerminalCard: document.getElementById("mini-terminal-card"),
    miniTerminal: document.getElementById("mini-terminal"),
    format: document.getElementById("format"),
    bitrate: document.getElementById("bitrate"),
    btnDisconnect: document.getElementById("btn-disconnect"),
    spotifyModeToggle: document.getElementById("spotify-mode-toggle"),
    btnModeTab: document.getElementById("btn-mode-tab"),
    btnModePlaying: document.getElementById("btn-mode-playing")
};

// --- TRANSLATION DICTIONARY ---
const localTexts = {
    vi: {
        searching: "Đang kết nối...",
        ready: "Sẵn sàng",
        downloading: "Đang tải xuống...",
        offline: "Chưa mở ứng dụng",
        unauthorized: "Sai mã Token!",
        badgeOffline: "Chưa nhận diện",
        badgeSpotify: "Spotify Link",
        badgeYoutube: "YouTube Link",
        badgeMusicbed: "Musicbed Link",
        badgeArtlist: "Artlist Link",
        titleOffline: "Hãy mở Spotify/YouTube/Musicbed để tải...",
        placeholderOffline: "Hãy mở Spotify, YouTube, Artlist hoặc Musicbed để tải...",
        btnDownloadSpotify: "Tải Nhạc Ngay",
        btnDownloadYoutube: "Tải YouTube Ngay",
        btnDownloadMusicbed: "Tải Musicbed Ngay",
        btnDownloadArtlist: "Tải Artlist Ngay",
        btnConnecting: "Đang chuẩn bị...",
        downloadSuccess: "Đã tải xong thành công!",
        downloadFailed: "Lỗi tải! Xem log trong app."
    },
    en: {
        searching: "Connecting...",
        ready: "Ready",
        downloading: "Downloading...",
        offline: "App Not Running",
        unauthorized: "Invalid Token!",
        badgeOffline: "Unrecognized",
        badgeSpotify: "Spotify Link",
        badgeYoutube: "YouTube Link",
        badgeMusicbed: "Musicbed Link",
        badgeArtlist: "Artlist Link",
        titleOffline: "Open Spotify/YouTube/Musicbed to download...",
        placeholderOffline: "Open Spotify, YouTube, Artlist or Musicbed tab...",
        btnDownloadSpotify: "Download Now",
        btnDownloadYoutube: "Download YouTube Now",
        btnDownloadMusicbed: "Download Musicbed Now",
        btnDownloadArtlist: "Download Artlist Now",
        btnConnecting: "Preparing...",
        downloadSuccess: "Downloaded successfully!",
        downloadFailed: "Download failed. Check logs."
    }
};

let texts = localTexts.vi; // Default to Vietnamese

// --- SECURE AUTHORIZED FETCH HELPER ---
async function secureFetch(url, options = {}) {
    if (!options.headers) options.headers = {};
    options.headers["X-API-Token"] = apiToken;
    return fetch(url, options);
}

// --- DYNAMIC PORT SCANNER & AUTHENTICATOR ---
async function scanLocalPorts(tokenToCheck) {
    const startPort = 5500;
    const maxAttempts = 6; 
    let hasForbiddenResponse = false;
    
    for (let port = startPort; port < startPort + maxAttempts; port++) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 800);
            
            const res = await fetch(`http://127.0.0.1:${port}/api/config`, {
                headers: { "X-API-Token": tokenToCheck },
                signal: controller.signal
            });
            clearTimeout(timeoutId);
            
            if (res.status === 403) {
                hasForbiddenResponse = true;
                continue; // Next port
            }
            
            if (res.ok) {
                serverPort = port;
                apiToken = tokenToCheck;
                currentConfig = await res.json();
                
                // Keep local text lang in sync with desktop
                texts = (currentConfig.language === "en") ? localTexts.en : localTexts.vi;
                
                setConnectionState("ready");
                return "authorized";
            }
        } catch (e) {
            // Offline port
        }
    }
    
    if (hasForbiddenResponse) return "unauthorized";
    return "offline";
}

function setConnectionState(state) {
    if (state === "ready") {
        isConnected = true;
        elements.statusContainer.className = "status-indicator connected";
        elements.statusText.innerText = `${texts.ready} (${serverPort})`;
        elements.authCard.classList.add("hidden");
        elements.mainWorkspace.classList.remove("hidden");
        elements.btnDisconnect.classList.remove("hidden");
        updateDownloadButtonState();
    } else if (state === "downloading") {
        elements.statusContainer.className = "status-indicator downloading";
        elements.statusText.innerText = texts.downloading;
    } else if (state === "unauthorized") {
        isConnected = false;
        elements.statusContainer.className = "status-indicator";
        elements.statusText.innerText = texts.unauthorized;
        elements.authCard.classList.remove("hidden");
        elements.mainWorkspace.classList.add("hidden");
        elements.btnDisconnect.classList.add("hidden");
    } else {
        isConnected = false;
        elements.statusContainer.className = "status-indicator";
        elements.statusText.innerText = texts.offline;
        elements.authCard.classList.remove("hidden");
        elements.mainWorkspace.classList.add("hidden");
        elements.btnDisconnect.classList.add("hidden");
    }
}

// --- SAVE SECURITY TOKEN ACTION ---
elements.btnSaveToken.addEventListener("click", async () => {
    const inputVal = elements.tokenInput.value.trim();
    if (!inputVal) return;
    
    elements.btnSaveToken.disabled = true;
    elements.btnSaveToken.innerText = "...";
    
    const result = await scanLocalPorts(inputVal);
    
    elements.btnSaveToken.disabled = false;
    elements.btnSaveToken.innerText = (texts === localTexts.en ? "Save & Connect" : "Lưu & Kết Nối");
    
    if (result === "authorized") {
        localStorage.setItem("api_token", inputVal);
        elements.tokenInput.value = "";
        
        // Fetch active tab
        if (typeof chrome !== "undefined" && chrome.tabs) {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs && tabs[0]) {
                    processTabUrl(tabs[0].url, tabs[0].title);
                }
            });
        }
    } else if (result === "unauthorized") {
        alert(texts.unauthorized);
        setConnectionState("unauthorized");
    } else {
        alert(texts.offline + ". Please check if SpotifyDownloader.exe is running.");
        setConnectionState("offline");
    }
});

// --- DISCONNECT / CLEAR CREDENTIALS ---
elements.btnDisconnect.addEventListener("click", () => {
    localStorage.removeItem("api_token");
    apiToken = "";
    isConnected = false;
    setConnectionState("offline");
});

// --- ACTIVE TAB ANALYZERS ---
function setSpotifyMode(mode) {
    currentSpotifyMode = mode;
    if (mode === "playing") {
        elements.btnModePlaying.classList.add("active");
        elements.btnModeTab.classList.remove("active");
        
        // Update display to playing track
        elements.activeUrl.value = playingTrackUrl;
        elements.tabTitle.innerText = `🎵 ${playingTrackTitle}`;
        activeUrl = playingTrackUrl;
    } else {
        elements.btnModeTab.classList.add("active");
        elements.btnModePlaying.classList.remove("active");
        
        // Update display to original playlist tab URL
        elements.activeUrl.value = tabUrl;
        elements.tabTitle.innerText = tabTitle;
        activeUrl = tabUrl;
    }
}

function processTabUrl(url, title) {
    activeUrl = url || "";
    tabUrl = activeUrl;
    tabTitle = title || "Spotify Player";
    
    if (activeUrl.includes("spotify.com")) {
        activeSource = "spotify";
        elements.sourceBadge.className = "source-badge badge-spotify";
        elements.sourceBadge.innerText = texts.badgeSpotify;
        elements.tabTitle.innerText = tabTitle;
        elements.activeUrl.value = activeUrl;
        
        elements.quickSettings.classList.remove("hidden");
        elements.spotifyRow.classList.remove("hidden");
        elements.youtubeRow.classList.add("hidden");
        
        elements.btnDownload.classList.remove("youtube-theme");
        elements.btnText.innerText = texts.btnDownloadSpotify;
        
        // Hide toggle by default until playing track is extracted
        elements.spotifyModeToggle.classList.add("hidden");
        playingTrackUrl = "";
        playingTrackTitle = "";
        currentSpotifyMode = "tab";
        
        // Query DOM to find playing track
        if (typeof chrome !== "undefined" && chrome.tabs && chrome.scripting) {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs && tabs[0] && tabs[0].url && tabs[0].url.includes("spotify.com")) {
                    chrome.scripting.executeScript({
                        target: { tabId: tabs[0].id },
                        func: () => {
                            // --- METHOD 1: Physical Docked Bottom-Left Now Playing Widget Link Selector ---
                            const allLinks = Array.from(document.querySelectorAll('a[href*="/track/"]'));
                            for (const link of allLinks) {
                                const rect = link.getBoundingClientRect();
                                if (rect.top > window.innerHeight - 180 && rect.left < 450 && rect.height > 0) {
                                    const href = link.getAttribute('href');
                                    const trackId = href.split('/track/')[1]?.split('?')[0] || '';
                                    if (trackId) {
                                        return {
                                            url: `https://open.spotify.com/track/${trackId}`,
                                            title: link.innerText || ""
                                        };
                                    }
                                }
                            }

                            // --- METHOD 2: Playlist tracklist active row scanner ---
                            const rows = Array.from(document.querySelectorAll('[data-testid="tracklist-row"]'));
                            for (const row of rows) {
                                const hasPlayingState = row.querySelector('button[aria-label*="Pause"], button[aria-label*="Tạm dừng"], [class*="Playing"], [class*="playing"]');
                                if (hasPlayingState) {
                                    const trackLink = row.querySelector('a[href*="/track/"]');
                                    if (trackLink && trackLink.getAttribute('href')) {
                                        const href = trackLink.getAttribute('href');
                                        const trackId = href.split('/track/')[1]?.split('?')[0] || '';
                                        if (trackId) {
                                            return {
                                                url: `https://open.spotify.com/track/${trackId}`,
                                                title: trackLink.innerText || ""
                                            };
                                        }
                                    }
                                }
                            }

                            // --- METHOD 3: Standard Spotify data-testids as fallback ---
                            const widget = document.querySelector('[data-testid="now-playing-widget"]');
                            if (widget) {
                                const trackLink = widget.querySelector('a[href*="/track/"]');
                                if (trackLink && trackLink.getAttribute('href')) {
                                    const href = trackLink.getAttribute('href');
                                    const trackId = href.split('/track/')[1]?.split('?')[0] || '';
                                    if (trackId) {
                                        return {
                                            url: `https://open.spotify.com/track/${trackId}`,
                                            title: trackLink.innerText || ""
                                        };
                                    }
                                }
                            }
                            
                            const contextLink = document.querySelector('a[data-testid="context-item-link"]');
                            if (contextLink && contextLink.getAttribute('href') && contextLink.getAttribute('href').includes('/track/')) {
                                const href = contextLink.getAttribute('href');
                                const trackId = href.split('/track/')[1]?.split('?')[0] || '';
                                if (trackId) {
                                    return {
                                        url: `https://open.spotify.com/track/${trackId}`,
                                        title: contextLink.innerText || ""
                                    };
                                }
                            }
                            
                            return null;
                        }
                    }, (results) => {
                        if (results && results[0] && results[0].result) {
                            const trackData = results[0].result;
                            if (trackData.url) {
                                playingTrackUrl = trackData.url;
                                playingTrackTitle = trackData.title || "Bài hát đang phát";
                                
                                // Show mode toggle card segment
                                elements.spotifyModeToggle.classList.remove("hidden");
                                
                                // Auto toggle to playing mode as requested by user behavior preference
                                setSpotifyMode("playing");
                            }
                        }
                    });
                }
            });
        }
    } else if (activeUrl.includes("youtube.com") || activeUrl.includes("youtu.be")) {
        activeSource = "youtube";
        elements.sourceBadge.className = "source-badge badge-youtube";
        elements.sourceBadge.innerText = texts.badgeYoutube;
        elements.tabTitle.innerText = tabTitle;
        elements.activeUrl.value = activeUrl;
        
        elements.quickSettings.classList.remove("hidden");
        elements.spotifyRow.classList.add("hidden");
        elements.youtubeRow.classList.remove("hidden");
        
        elements.btnDownload.classList.add("youtube-theme");
        elements.btnText.innerText = texts.btnDownloadYoutube;
        elements.spotifyModeToggle.classList.add("hidden");
    } else if (activeUrl.includes("musicbed.com")) {
        activeSource = "musicbed";
        elements.sourceBadge.className = "source-badge badge-spotify";
        elements.sourceBadge.innerText = texts.badgeMusicbed;
        elements.tabTitle.innerText = tabTitle;
        elements.activeUrl.value = activeUrl;
        
        elements.quickSettings.classList.add("hidden");
        elements.spotifyRow.classList.add("hidden");
        elements.youtubeRow.classList.add("hidden");
        
        elements.btnDownload.classList.remove("youtube-theme");
        elements.btnText.innerText = texts.btnDownloadMusicbed;
        elements.spotifyModeToggle.classList.add("hidden");
    } else if (activeUrl.includes("artlist.io")) {
        activeSource = "artlist";
        elements.sourceBadge.className = "source-badge badge-spotify";
        elements.sourceBadge.innerText = texts.badgeArtlist;
        elements.tabTitle.innerText = tabTitle;
        elements.activeUrl.value = activeUrl;
        
        elements.quickSettings.classList.add("hidden");
        elements.spotifyRow.classList.add("hidden");
        elements.youtubeRow.classList.add("hidden");
        
        elements.btnDownload.classList.remove("youtube-theme");
        elements.btnText.innerText = texts.btnDownloadArtlist;
        elements.spotifyModeToggle.classList.add("hidden");
    } else {
        activeSource = null;
        elements.sourceBadge.className = "source-badge badge-offline";
        elements.sourceBadge.innerText = texts.badgeOffline;
        elements.tabTitle.innerText = texts.titleOffline;
        elements.activeUrl.value = "";
        elements.activeUrl.placeholder = texts.placeholderOffline;
        
        elements.quickSettings.classList.add("hidden");
        elements.spotifyModeToggle.classList.add("hidden");
    }
    
    updateDownloadButtonState();
}

function updateDownloadButtonState() {
    if (isConnected && activeSource) {
        elements.btnDownload.disabled = false;
    } else {
        elements.btnDownload.disabled = true;
    }
}

// --- OPTIONS TOGGLES ---
elements.ytMode.addEventListener("change", () => {
    if (elements.ytMode.value === "mp4") {
        elements.ytQualityItem.classList.remove("hidden");
    } else {
        elements.ytQualityItem.classList.add("hidden");
    }
});

// --- CLI LOGGER STREAM CONSOLE ---
function addLogLine(text, isSystem = false) {
    const now = new Date();
    const timeStr = `[${now.toTimeString().split(" ")[0]}]`;
    
    const line = document.createElement("div");
    line.className = "log-line";
    
    let textClass = "";
    if (text.toLowerCase().includes("error") || text.toLowerCase().includes("failed") || text.toLowerCase().includes("lỗi")) {
        textClass = "text-error";
    } else if (text.toLowerCase().includes("downloaded") || text.toLowerCase().includes("thành công") || text.toLowerCase().includes("hoàn tất") || text.includes("100%")) {
        textClass = "text-success";
    }
    
    line.innerHTML = `<span class="time">${timeStr}</span> <span class="${textClass}">${escapeHtml(text)}</span>`;
    elements.miniTerminal.appendChild(line);
    elements.miniTerminal.scrollTop = elements.miniTerminal.scrollHeight;
}

function escapeHtml(unsafe) {
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;");
}

// --- CALL TO ACTION DOWNLOAD TRIGGER ---
elements.btnDownload.addEventListener("click", async () => {
    if (!isConnected || !activeSource || !activeUrl) return;
    
    elements.btnDownload.disabled = true;
    elements.downloadSpinner.style.display = "inline-block";
    elements.btnText.innerText = texts.btnConnecting;
    setConnectionState("downloading");
    
    elements.miniTerminalCard.classList.remove("hidden");
    elements.miniTerminal.innerHTML = "";
    addLogLine("Companion preparing active task payload...", true);
    
    try {
        const payload = {
            url: activeUrl,
            source: activeSource,
            save_directory: currentConfig.save_directory,
            settings: {
                format: activeSource === "spotify" ? elements.format.value : currentConfig.settings.format,
                bitrate: activeSource === "spotify" ? elements.bitrate.value : currentConfig.settings.bitrate,
                overwrite: currentConfig.settings.overwrite,
                lyrics: currentConfig.settings.lyrics,
                restrict: currentConfig.settings.restrict,
                explicit: currentConfig.settings.explicit
            }
        };
        
        if (activeSource === "spotify") {
            payload.spotdl_path = currentConfig.spotdl_path;
        } else if (activeSource === "youtube") {
            payload.yt_dlp_path = currentConfig.yt_dlp_path;
            payload.yt_mode = elements.ytMode.value;
            payload.yt_quality = elements.ytQuality.value;
        }
        
        const res = await secureFetch(`http://127.0.0.1:${serverPort}/api/download`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        
        if (!res.ok) throw new Error("HTTP error starting task.");
        
        const data = await res.json();
        if (data.job_id) {
            pollDownloadLogs(data.job_id);
        } else {
            throw new Error(data.error || "Launch error.");
        }
    } catch (e) {
        addLogLine(`Error launching job: ${e.message}`);
        resetUI(false);
    }
});

function pollDownloadLogs(jobId) {
    if (activeJobInterval) clearInterval(activeJobInterval);
    
    activeJobInterval = setInterval(async () => {
        try {
            const res = await secureFetch(`http://127.0.0.1:${serverPort}/api/download/status?id=${jobId}`);
            if (!res.ok) throw new Error();
            const data = await res.json();
            
            if (data.logs && data.logs.length > 0) {
                data.logs.forEach(log => addLogLine(log));
            }
            
            if (data.is_completed) {
                clearInterval(activeJobInterval);
                activeJobInterval = null;
                
                const success = data.exit_code === 0;
                resetUI(success);
            }
        } catch (e) {
            clearInterval(activeJobInterval);
            activeJobInterval = null;
            addLogLine("Lost connection with local application stream.");
            resetUI(false);
        }
    }, 1000);
}

function resetUI(success) {
    elements.downloadSpinner.style.display = "none";
    setConnectionState("ready");
    
    if (activeSource === "spotify") {
        elements.btnText.innerText = texts.btnDownloadSpotify;
    } else {
        elements.btnText.innerText = texts.btnDownloadYoutube;
    }
    
    if (success) {
        addLogLine(texts.downloadSuccess, true);
    } else {
        addLogLine(texts.downloadFailed, true);
    }
}

// --- BOOTSTRAP INITIALIZER ---
document.addEventListener("DOMContentLoaded", async () => {
    // Bind Spotify Mode Toggle buttons
    if (elements.btnModeTab && elements.btnModePlaying) {
        elements.btnModeTab.addEventListener("click", () => setSpotifyMode("tab"));
        elements.btnModePlaying.addEventListener("click", () => setSpotifyMode("playing"));
    }

    // 1. Fetch credentials
    const savedToken = localStorage.getItem("api_token") || "";
    
    if (savedToken) {
        // Try scanning with saved token
        const result = await scanLocalPorts(savedToken);
        if (result === "authorized") {
            // Authorized successfully
            if (typeof chrome !== "undefined" && chrome.tabs) {
                chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                    if (tabs && tabs[0]) {
                        processTabUrl(tabs[0].url, tabs[0].title);
                    }
                });
            } else {
                // Fallback test layout
                processTabUrl("https://open.spotify.com/track/4PTG3Z6ehGkBFQH5zskC2y", "Awesome Spotify Song Preview");
            }
            return;
        }
    }
    
    // If no saved token, or scan with saved token failed
    setConnectionState("offline");
    
    // For test fallback environment layout check
    if (typeof chrome === "undefined" || !chrome.tabs) {
        processTabUrl("https://open.spotify.com/track/4PTG3Z6ehGkBFQH5zskC2y", "Awesome Spotify Song Preview");
    }
});
