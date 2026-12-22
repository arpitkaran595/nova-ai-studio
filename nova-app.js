/**
 * Nova Chat App (Full Page)
 */

(function () {
    const CONFIG = {
        DB_NAME: 'NovaChatDB',
        DB_VERSION: 1,
        STORE_NAME: 'chats',
        GREETINGS: ["Hello! I'm Nova.", "Ready to help.", "What's on your mind?"],
        API_ENDPOINT: '/api/ai'
    };

    // --- Connectivity Manager ---
    class ConnectivityManager {
        constructor(onStatusChange) {
            this.isOnline = true;
            this.onStatusChange = onStatusChange;
            this.checkInterval = null;
            this.startMonitoring();
        }

        startMonitoring() {
            this.checkInterval = setInterval(() => this.checkHealth(), 5000);
            window.addEventListener('focus', () => this.checkHealth());
            window.addEventListener('online', () => this.setOnline(true));
            window.addEventListener('offline', () => this.setOnline(false));
        }

        async checkHealth() {
            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 2000);
                const res = await fetch('/health', { signal: controller.signal });
                clearTimeout(timeoutId);
                this.setOnline(res.ok);
            } catch (e) {
                this.setOnline(false);
            }
        }

        setOnline(status) {
            if (this.isOnline !== status) {
                this.isOnline = status;
                if (this.onStatusChange) this.onStatusChange(status);
            }
        }

        async waitForConnection() {
            if (this.isOnline) return true;
            for (let i = 0; i < 20; i++) {
                await new Promise(r => setTimeout(r, 500));
                if (this.isOnline) return true;
            }
            return false;
        }
    }

    // --- Response Formatter ---
    class ResponseFormatter {
        static format(text) {
            if (!text) return '';
            if (text.includes('```')) {
                const parts = text.split('```');
                let result = '<div class="nova-formatted-content">';
                parts.forEach((part, i) => {
                    if (i % 2 === 1) {
                        const lines = part.split('\n');
                        const lang = lines[0].trim();
                        const code = lines.slice(1).join('\n').trim();
                        result += `<pre><code>${this.highlightCode(code, lang)}</code></pre>`;
                    } else {
                        result += this.formatPlain(part);
                    }
                });
                result += '</div>';
                return result;
            }
            return `<div class="nova-formatted-content">${this.formatPlain(text)}</div>`;
        }

        static formatPlain(text) {
            const lines = text.split('\n');
            let html = '';
            let inList = false;

            lines.forEach(line => {
                let cleanLine = line.trim();

                // Fail-safe: Auto-replace plain ARPIT AK with link
                const devName = /ARPIT AK/g;
                if (cleanLine.includes("ARPIT AK") && !cleanLine.includes("<a")) {
                    cleanLine = cleanLine.replace(devName, '<a href="https://instagram.com/i_am__arpittt" target="_blank">ARPIT AK</a>');
                }

                if (cleanLine.length === 0) {
                    if (inList) { html += '</ul></div>'; inList = false; }
                    return;
                }
                if (cleanLine.startsWith('#')) {
                    if (inList) { html += '</ul></div>'; inList = false; }
                    const hText = cleanLine.replace(/^#+\s*/, '').replace(/\*\*/g, '');
                    html += `<div class="nova-heading">${this.getEmoji(hText)} ${hText}</div>`;
                    return;
                }
                if (/^[-*]\s/.test(cleanLine) || /^\d+\.\s/.test(cleanLine)) {
                    if (!inList) {
                        html += '<div class="nova-card"><ul class="nova-list">';
                        inList = true;
                    }
                    let itemText = cleanLine.replace(/^[-*]\s/, '').replace(/^\d+\.\s/, '');
                    itemText = itemText.replace(/\*\*(.*?)\*\*/g, '<span class="nova-bold">$1</span>');
                    html += `<li class="nova-list-item">${itemText}</li>`;
                    return;
                }
                if (inList) { html += '</ul></div>'; inList = false; }

                // Allow bolding but don't escape existing HTML links
                cleanLine = cleanLine.replace(/\*\*(.*?)\*\*/g, '<span class="nova-bold">$1</span>');
                html += `<div class="nova-paragraph">${cleanLine}</div>`;
            });

            if (inList) html += '</ul></div>';
            return html;
        }

        static highlightCode(code, lang) {
            let html = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            html = html.replace(/\b(const|let|var|function|return|if|else|for|while|import|export|class|async|await|new|try|catch|finally|true|false)\b/g, '<span class="token keyword">$1</span>');
            html = html.replace(/(['"`])(.*?)\1/g, '<span class="token string">$1$2$1</span>');
            html = html.replace(/\b(\w+)(?=\s*\()/g, '<span class="token function">$1</span>');
            html = html.replace(/(\/\/\s.*$)/gm, '<span class="token comment">$1</span>');
            html = html.replace(/\b(\d+)\b/g, '<span class="token number">$1</span>');
            return html;
        }

        static getEmoji(text) {
            const lower = text.toLowerCase();
            if (lower.includes('summary') || lower.includes('conclusion')) return '📌';
            if (lower.includes('step') || lower.includes('guide')) return '📖';
            if (lower.includes('tip') || lower.includes('note')) return '💡';
            return '';
        }
    }

    // --- Persistence ---
    class ChatStorage {
        constructor() {
            this.db = null;
            this.ready = this.initDB();
        }
        initDB() {
            return new Promise((resolve) => {
                const request = window.indexedDB.open(CONFIG.DB_NAME, CONFIG.DB_VERSION);
                request.onsuccess = (e) => { this.db = e.target.result; resolve(this.db); };
                request.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains(CONFIG.STORE_NAME)) db.createObjectStore(CONFIG.STORE_NAME, { keyPath: 'id' });
                };
            });
        }
        async saveChat(chat) {
            await this.ready;
            const tx = this.db.transaction([CONFIG.STORE_NAME], 'readwrite');
            tx.objectStore(CONFIG.STORE_NAME).put(chat);
        }
        async getChat(id) {
            await this.ready;
            return new Promise((resolve) => {
                const tx = this.db.transaction([CONFIG.STORE_NAME], 'readonly');
                const req = tx.objectStore(CONFIG.STORE_NAME).get(id);
                req.onsuccess = () => resolve(req.result);
            });
        }
        async getAllChats() {
            await this.ready;
            return new Promise((resolve) => {
                const tx = this.db.transaction([CONFIG.STORE_NAME], 'readonly');
                const req = tx.objectStore(CONFIG.STORE_NAME).getAll();
                req.onsuccess = () => resolve(req.result || []);
            });
        }
        async deleteChat(id) {
            await this.ready;
            const tx = this.db.transaction([CONFIG.STORE_NAME], 'readwrite');
            tx.objectStore(CONFIG.STORE_NAME).delete(id);
        }
        async clearAll() {
            await this.ready;
            const tx = this.db.transaction([CONFIG.STORE_NAME], 'readwrite');
            tx.objectStore(CONFIG.STORE_NAME).clear();
        }
    }

    // --- Auth ---
    class AuthManager {
        constructor(apiBase) {
            this.apiBase = apiBase;
            this.token = localStorage.getItem('nova_auth_token');
            this.user = JSON.parse(localStorage.getItem('nova_user')) || null;
        }
        async login(email, password) {
            const res = await fetch(`${this.apiBase}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });
            if (!res.ok) throw new Error((await res.json()).error);
            const data = await res.json();
            this.setSession(data.token, data.user);
            return data.user;
        }
        async register(email, password) {
            const res = await fetch(`${this.apiBase}/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });
            if (!res.ok) throw new Error((await res.json()).error);
            return true;
        }
        setSession(token, user) {
            this.token = token;
            this.user = user;
            localStorage.setItem('nova_auth_token', token);
            localStorage.setItem('nova_user', JSON.stringify(user));
        }
        logout() {
            this.token = null;
            this.user = null;
            localStorage.removeItem('nova_auth_token');
            localStorage.removeItem('nova_user');
        }
        isLoggedIn() { return !!this.token; }
        getHeaders() { return this.token ? { 'Authorization': `Bearer ${this.token}` } : {}; }
    }

    // --- Voice Manager ---
    class VoiceManager {
        constructor(app) {
            this.app = app;
            this.mediaRecorder = null;
            this.audioChunks = [];
            this.isRecording = false;
            this.isVoiceEnabled = localStorage.getItem('nova_voice_enabled') === 'true';
            this.audioPlayer = new Audio();
        }

        async toggleRecording() {
            if (this.isRecording) {
                this.stopRecording();
            } else {
                await this.startRecording();
            }
        }

        async startRecording() {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                this.mediaRecorder = new MediaRecorder(stream);
                this.audioChunks = [];

                this.mediaRecorder.ondataavailable = (e) => {
                    this.audioChunks.push(e.data);
                };

                this.mediaRecorder.onstop = async () => {
                    const audioBlob = new Blob(this.audioChunks, { type: 'audio/wav' });
                    this.processVoiceInput(audioBlob);
                    stream.getTracks().forEach(track => track.stop());
                };

                this.mediaRecorder.start();
                this.isRecording = true;
                this.app.els.voiceBtn.classList.add('active');
                this.app.els.voiceBtn.style.color = '#ef4444';
            } catch (err) {
                console.error("Mic error:", err);
                this.app.showToast("Microphone access denied.");
            }
        }

        stopRecording() {
            if (this.mediaRecorder && this.isRecording) {
                this.mediaRecorder.stop();
                this.isRecording = false;
                this.app.els.voiceBtn.classList.remove('active');
                this.app.els.voiceBtn.style.color = '';
            }
        }

        async processVoiceInput(blob) {
            this.app.showTyping(true);
            try {
                const formData = new FormData();
                formData.append('audio', blob);

                const res = await fetch('/api/stt', {
                    method: 'POST',
                    headers: this.app.auth.getHeaders(),
                    body: formData
                });

                const data = await res.json();
                if (data.text) {
                    this.app.els.input.value = data.text;
                    this.app.els.input.focus();
                    this.app.handleSend();
                }
            } catch (e) {
                console.error("STT Error:", e);
                this.app.showToast("Voice transcription failed.");
            }
            this.app.showTyping(false);
        }

        async speak(text) {
            if (!this.isVoiceEnabled || !text) return;
            try {
                const res = await fetch('/api/tts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...this.app.auth.getHeaders() },
                    body: JSON.stringify({ text })
                });

                if (!res.ok) throw new Error("TTS Failed");

                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                this.audioPlayer.src = url;
                this.audioPlayer.play();
            } catch (e) {
                console.error("TTS Error:", e);
            }
        }

        toggleVoiceOutput() {
            this.isVoiceEnabled = !this.isVoiceEnabled;
            localStorage.setItem('nova_voice_enabled', this.isVoiceEnabled);
            this.updateToggleUI();
        }

        updateToggleUI() {
            if (this.app.els.voiceToggle) {
                this.app.els.voiceToggle.textContent = `Voice Output: ${this.isVoiceEnabled ? 'On' : 'Off'}`;
                this.app.els.voiceToggle.style.color = this.isVoiceEnabled ? '#10b981' : '';
            }
        }
    }

    // --- Core Orchestrator (Auto-Recovery & Health) ---
    class SystemMonitor {
        constructor(app) {
            this.app = app;
            this.status = {};
            this.pendingQueue = [];
            this.recoveryActive = false;
            this.start();
        }

        start() {
            this.checkHealth();
            // 5s AUTO-HEALTH LOOP
            this.interval = setInterval(() => this.checkHealth(), 5000);
        }

        async checkHealth() {
            try {
                const res = await fetch('/api/system/health');
                this.status = await res.json();
                this.updateUI();
                this.processQueue();
            } catch (e) {
                console.error("Health check failed:", e);
                this.setOfflineState();
            }
        }

        setOfflineState() {
            const serviceIds = ['ollama', 'sd', 'whisper', 'coqui'];
            serviceIds.forEach(id => {
                this.status[id] = {
                    status: 'offline',
                    name: id.charAt(0).toUpperCase() + id.slice(1),
                    error: 'Server Unreachable'
                };
            });
            this.updateUI();
        }

        updateUI() {
            const dot = document.getElementById('status-dot');
            const banner = document.getElementById('connection-banner');

            // Normalize status data (handle string or object format)
            const normalized = {};
            const serviceIds = ['ollama', 'sd', 'whisper', 'coqui'];

            serviceIds.forEach(id => {
                const s = this.status[id];
                if (typeof s === 'string') {
                    normalized[id] = { name: id, status: s, error: null };
                } else if (s && typeof s === 'object') {
                    normalized[id] = s;
                } else {
                    normalized[id] = { name: id, status: 'offline', error: 'No Data' };
                }
            });

            const reports = Object.values(normalized);
            const isOllamaOffline = normalized.ollama.status !== 'online';

            // ⚠️ AUTO-RECOVERY LOGIC
            if (isOllamaOffline) {
                if (banner) {
                    banner.innerHTML = `<span>Service disconnected. Attempting recovery...</span><div class="spinner-small"></div>`;
                    banner.classList.add('active');
                }
                dot.className = 'status-dot offline';
            } else {
                if (banner) banner.classList.remove('active');
                dot.className = reports.some(r => r.status === 'error') ? 'status-dot error' : 'status-dot online';
            }

            // Update dashboard list if modal is open
            const list = document.getElementById('health-dashboard-list');
            if (list) {
                list.innerHTML = Object.entries(normalized).map(([id, s]) => {
                    const statusClass = `status-text-${s.status}`;
                    const debugInfo = s.error ? `<div class="health-debug">${s.error} (${s.code || 'N/A'})</div>` : '';
                    const displayName = s.name || id;
                    return `
                        <div class="health-item">
                            <div class="health-label">
                                <span class="health-name" style="text-transform: capitalize;">${displayName}</span>
                                ${debugInfo}
                            </div>
                            <span class="health-status ${statusClass}">${s.status}</span>
                        </div>
                    `;
                }).join('');
            }
        }

        // REQUEST QUEUING
        queueRequest(callback) {
            console.log("[Orchestrator] Service offline. Queuing request...");
            this.pendingQueue.push(callback);
            this.updateUI();
        }

        processQueue() {
            if (this.status.ollama?.status === 'online' && this.pendingQueue.length > 0) {
                console.log(`[Orchestrator] Service restored. Executing ${this.pendingQueue.length} queued requests.`);
                while (this.pendingQueue.length > 0) {
                    const req = this.pendingQueue.shift();
                    req();
                }
            }
        }

        showDashboard() {
            const modal = document.getElementById('modal-system-health');
            modal.classList.add('active');
            this.checkHealth();
        }
    }

    // --- NovaChatApp ---
    class NovaChatApp {
        constructor() {
            this.storage = new ChatStorage();
            this.auth = new AuthManager('');
            this.currentChatId = 'guest-session';
            this.messages = [];
            this.pendingImage = null; // Store base64 of selected image
            this.isIncognito = false;
            this.focusedChatId = null;

            this.connectivity = new ConnectivityManager((status) => this.handleConnectivityChange(status));

            this.els = {
                historyList: document.getElementById('app-history-list'),
                newChatBtn: document.getElementById('app-new-chat-btn'),
                userBtn: document.getElementById('app-user-btn'),
                userLabel: document.getElementById('user-label'),
                incognitoBtn: document.getElementById('app-incognito-btn'),
                welcomeScreen: document.getElementById('welcome-screen'),
                chatArea: document.getElementById('app-chat-area'),
                msgList: document.getElementById('app-messages-list'),
                input: document.getElementById('app-input'),
                sendBtn: document.getElementById('app-send-btn'),
                userMenu: document.getElementById('app-user-menu'),
                chatMenu: document.getElementById('app-chat-menu'),
                authModal: document.getElementById('modal-auth'),
                shareModal: document.getElementById('modal-share'),
                connectionBanner: document.getElementById('connection-banner'),
                memoryBtn: document.getElementById('app-memory-btn'),
                voiceBtn: document.getElementById('app-voice-btn'),
                voiceToggle: document.getElementById('app-voice-toggle'),
                healthBtn: document.getElementById('app-health-btn'),
                systemStatus: document.getElementById('system-status'),
                imageUpload: document.getElementById('image-upload'),
                imagePreview: document.getElementById('image-preview'),
                previewImg: document.getElementById('preview-img')
            };

            this.voice = new VoiceManager(this);
            this.system = new SystemMonitor(this);
            this.init();
        }

        handleConnectivityChange(isOnline) {
            if (this.els.connectionBanner) {
                this.els.connectionBanner.classList.toggle('visible', !isOnline);
                this.els.input.disabled = !isOnline;
                this.els.sendBtn.disabled = !isOnline;
                this.els.input.placeholder = isOnline ? "Ask anything..." : "Reconnecting...";
            }
        }

        async init() {
            this.attachEvents();
            if (this.auth.isLoggedIn()) {
                this.updateUserUI();
                await this.syncChats();
            }
            this.voice.updateToggleUI();
            const lastId = localStorage.getItem('nova_last_active_id');
            const chats = await this.storage.getAllChats();
            let targetChatId = (lastId && chats.find(c => c.id === lastId)) ? lastId : (chats.length > 0 ? chats[0].id : null);
            if (targetChatId) await this.loadChat(targetChatId);
            else this.startNewChat();

            this.novaPresence();
        }

        async novaPresence() {
            if (this.messages.length > 0) return;
            const hours = new Date().getHours();
            let timeOfDay = hours < 12 ? "Morning" : (hours < 17 ? "Afternoon" : "Evening");
            this.showTyping(true, "Nova is awakening...");

            const payload = { messages: [{ role: 'user', text: `Nova, give me a sentient, warm, and brief greeting. It's ${timeOfDay}.` }] };
            try {
                const res = await fetch(`${CONFIG.API_ENDPOINT}?stream=true&turbo=true`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...this.auth.getHeaders() },
                    body: JSON.stringify(payload)
                });
                if (!res.ok) throw new Error();
                const reader = res.body.getReader();
                const decoder = new TextDecoder();
                let fullText = "";
                let assistantMsg = { role: 'assistant', text: '...', timestamp: Date.now() };
                this.messages.push(assistantMsg);
                this.renderMessages();
                const targetDiv = this.els.msgList.lastElementChild.querySelector('.message-content');

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    const chunk = decoder.decode(value);
                    const lines = chunk.split('\n');
                    for (const line of lines) {
                        if (line.startsWith('data: ')) {
                            const dataStr = line.replace('data: ', '').trim();
                            if (dataStr === '[DONE]') continue;
                            const json = JSON.parse(dataStr);
                            if (json.token) {
                                fullText += json.token;
                                assistantMsg.text = fullText;
                                targetDiv.innerText = fullText;
                                this.scrollToBottom();
                            }
                        }
                    }
                }
                this.saveCurrentChat();
            } catch (e) { } finally {
                this.showTyping(false);
            }
        }

        async startNewChat() {
            this.currentChatId = 'chat_' + Date.now();
            this.messages = [];
            localStorage.setItem('nova_last_active_id', this.currentChatId);
            this.renderMessages();
            this.loadHistory();
            this.els.input.focus();
        }

        async loadChat(id) {
            const chat = await this.storage.getChat(id);
            if (chat) {
                this.currentChatId = chat.id;
                this.messages = chat.messages || [];
                localStorage.setItem('nova_last_active_id', this.currentChatId);
                this.renderMessages();
                this.loadHistory();
            }
        }

        async saveCurrentChat() {
            if (this.isIncognito) return;
            const title = this.messages.length > 0 ? this.messages[0].text.substring(0, 30) : 'New Chat';
            await this.storage.saveChat({ id: this.currentChatId, title, messages: this.messages, updatedAt: Date.now() });
            this.loadHistory();
        }

        async loadHistory() {
            if (this.isIncognito) {
                this.els.historyList.innerHTML = '<div style="padding:10px; color:#aaa; font-size:12px;">Incognito Active</div>';
                return;
            }
            const chats = await this.storage.getAllChats();
            chats.sort((a, b) => b.updatedAt - a.updatedAt);
            this.els.historyList.innerHTML = '';
            chats.forEach(chat => {
                const div = document.createElement('div');
                div.className = `history-item ${chat.id === this.currentChatId ? 'active' : ''}`;
                div.innerHTML = `<span style="flex:1; overflow:hidden; text-overflow:ellipsis;">${chat.title || 'New Chat'}</span><button class="menu-dots">...</button>`;
                div.onclick = () => this.loadChat(chat.id);
                div.querySelector('.menu-dots').onclick = (e) => { e.stopPropagation(); this.showChatMenu(e, chat.id); };
                this.els.historyList.appendChild(div);
            });
        }

        async handleSend() {
            let text = this.els.input.value.trim();
            if (!text) return;
            this.els.input.value = '';
            this.els.input.style.height = 'auto';
            this.updateSendBtnState();

            let mode = text.startsWith('@image') ? 'image' : 'text';
            if (mode === 'image') text = text.replace(/^@image\s*/i, '').trim();

            this.messages.push({ role: 'user', text, timestamp: Date.now(), image: this.pendingImage });
            const currentImg = this.pendingImage;
            this.clearImagePreview();

            this.renderMessages();
            this.scrollToBottom();
            if (!this.isIncognito) this.saveCurrentChat();

            this.showTyping(true, "Thinking...");

            try {
                if (mode === 'image') {
                    await this.handleImageGeneration(text);
                } else {
                    await this.fetchStream(this.messages);
                }
            } catch (e) {
                this.messages.push({ role: 'assistant', text: 'Error: ' + (e.message || "Failed."), timestamp: Date.now() });
                this.renderMessages();
            } finally {
                this.showTyping(false);
                this.scrollToBottom();
                if (!this.isIncognito) this.saveCurrentChat();
            }
        }

        async handleImageGeneration(prompt) {
            try {
                const res = await fetch('/api/image', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...this.auth.getHeaders() },
                    body: JSON.stringify({ prompt })
                });
                const data = await res.json();
                this.messages.push({ role: 'assistant', type: 'image', text: prompt, imageUrl: data.imageUrl, timestamp: Date.now() });
                this.renderMessages();
            } catch (e) {
                this.messages.push({ role: 'assistant', text: "Failed to generate image.", timestamp: Date.now() });
            }
        }

        async fetchStream(history, attempt = 1) {
            const payload = {
                messages: history.map(m => ({
                    role: m.role,
                    content: m.text,
                    image: m.image // Pass image data if present
                }))
            };
            const endpoint = `${CONFIG.API_ENDPOINT}?stream=false&turbo=true`; // Use non-stream for now to handle tools robustly
            try {
                const response = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...this.auth.getHeaders() },
                    body: JSON.stringify(payload)
                });
                const data = await response.json();
                if (data.reply) {
                    this.messages.push({ role: 'assistant', text: data.reply, timestamp: Date.now(), provider: data.provider });
                    this.renderMessages();
                } else if (data.tool_calls) {
                    this.messages.push({ role: 'assistant', text: "Executing tools...", timestamp: Date.now() });
                    this.renderMessages();
                }
            } catch (e) {
                console.error("Fetch Error:", e);
                this.messages.push({ role: 'assistant', text: "Error: Brain unreachable.", timestamp: Date.now() });
                this.renderMessages();
            } finally {
                this.scrollToBottom();
            }
        }

        handleImageSelect(event) {
            const file = event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (e) => {
                this.pendingImage = e.target.result;
                this.els.previewImg.src = this.pendingImage;
                this.els.imagePreview.classList.add('active');
            };
            reader.readAsDataURL(file);
        }

        clearImagePreview() {
            this.pendingImage = null;
            this.els.imagePreview.classList.remove('active');
            if (this.els.imageUpload) this.els.imageUpload.value = '';
        }

        renderMessages() {
            const empty = this.messages.length === 0;
            this.els.welcomeScreen.classList.toggle('hidden', !empty);
            this.els.chatArea.classList.toggle('hidden', empty);
            this.els.msgList.innerHTML = '';
            const icons = {
                nova: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/><circle cx="12" cy="12" r="3"/><path d="M12 7v2m0 6v2m-5-5h2m6 0h2"/></svg>`,
                user: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`
            };

            this.messages.forEach((msg, index) => {
                const isAssistant = msg.role === 'assistant';
                const div = document.createElement('div');
                div.className = `message ${msg.role}`;

                let content = '';
                if (msg.type === 'image') {
                    content = `<div class="message-content image-card"><img src="${msg.imageUrl}"></div>`;
                } else {
                    let imageHtml = msg.image ? `<div class="msg-vision-preview"><img src="${msg.image}" style="max-width:200px; border-radius:10px; margin-bottom:8px; display:block;"></div>` : '';
                    content = `<div class="message-content">${imageHtml}${isAssistant ? ResponseFormatter.format(msg.text) : msg.text}</div>`;
                }

                div.innerHTML = `
                    <div class="message-avatar">${isAssistant ? icons.nova : icons.user}</div>
                    <div class="message-wrapper">${content}</div>
                `;
                this.els.msgList.appendChild(div);
            });
        }

        showTyping(show, status = "Thinking...") {
            const tid = 'typing-indicator';
            if (show) {
                let div = document.getElementById(tid);
                if (!div) {
                    div = document.createElement('div');
                    div.id = tid; div.className = 'message assistant typing';
                    this.els.msgList.appendChild(div);
                }
                div.innerHTML = `<div class="typing-status">${status}</div><div class="dots"><span>.</span><span>.</span><span>.</span></div>`;
                this.scrollToBottom();
            } else {
                const el = document.getElementById(tid);
                if (el) el.remove();
            }
        }

        updateSendBtnState() { this.els.sendBtn.disabled = this.els.input.value.trim().length === 0; }
        scrollToBottom() { this.els.chatArea.scrollTop = this.els.chatArea.scrollHeight; }

        attachEvents() {
            this.els.newChatBtn.onclick = () => this.startNewChat();
            this.els.sendBtn.onclick = () => this.handleSend();
            this.els.memoryBtn.onclick = () => this.openMemoryBank();
            this.els.voiceBtn.onclick = () => this.voice.toggleRecording();
            this.els.voiceToggle.onclick = () => this.voice.toggleVoiceOutput();
            this.els.healthBtn.onclick = () => this.system.showDashboard();
            this.els.systemStatus.onclick = () => this.system.showDashboard();
            this.els.input.oninput = () => {
                this.els.input.style.height = 'auto';
                this.els.input.style.height = this.els.input.scrollHeight + 'px';
                this.updateSendBtnState();
            };
            this.els.input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.handleSend(); } };
            this.els.userBtn.onclick = (e) => { e.stopPropagation(); this.els.userMenu.classList.toggle('active'); };

            window.onclick = (e) => {
                if (!e.target.closest('#app-user-btn')) this.els.userMenu?.classList.remove('active');
                if (!e.target.closest('.menu-dots')) this.els.chatMenu?.classList.remove('active');
                if (e.target.classList.contains('modal-overlay')) e.target.classList.remove('active');
            };

            // Auth UI
            document.getElementById('menu-login').onclick = () => this.showAuthModal();
            document.getElementById('auth-close').onclick = () => this.closeAuthModal();
            document.getElementById('menu-logout').onclick = () => this.handleLogout();

            const loginForm = document.getElementById('form-login');
            if (loginForm) {
                loginForm.onsubmit = async (e) => {
                    e.preventDefault();
                    await this.handleLogin(loginForm);
                };
            }
        }

        showAuthModal() {
            this.els.authModal.style.display = 'flex';
            requestAnimationFrame(() => this.els.authModal.classList.add('active'));
            this.handleTabSwitch('login');
        }

        closeAuthModal() {
            this.els.authModal.classList.remove('active');
            setTimeout(() => { if (!this.els.authModal.classList.contains('active')) this.els.authModal.style.display = 'none'; }, 300);
        }

        handleTabSwitch(type) {
            const isLogin = type === 'login';
            document.getElementById('tab-login').classList.toggle('active', isLogin);
            document.getElementById('tab-register').classList.toggle('active', !isLogin);
            document.getElementById('form-login').classList.toggle('active', isLogin);
            document.getElementById('form-register').classList.toggle('active', !isLogin);
        }

        async handleLogin(form) {
            this.setAuthLoading(form, true);
            try {
                const email = document.getElementById('login-email').value;
                const pass = document.getElementById('login-pass').value;
                await this.auth.login(email, pass);
                this.updateUserUI();
                this.closeAuthModal();
                this.syncChats();
                this.showToast("Welcome back!");
            } catch (err) {
                this.showAuthError(err.message);
            } finally {
                this.setAuthLoading(form, false);
            }
        }

        handleLogout() {
            this.auth.logout();
            this.storage.clearAll();
            this.updateUserUI();
            this.startNewChat();
            this.showToast("Logged out.");
        }

        setAuthLoading(form, loading) {
            const btn = form.querySelector('.auth-btn-primary');
            if (btn) btn.disabled = loading;
        }

        showAuthError(msg) {
            const el = document.getElementById('auth-error');
            if (el) { el.textContent = msg; el.style.display = msg ? 'block' : 'none'; }
        }

        showChatMenu(e, id) {
            this.focusedChatId = id;
            this.els.chatMenu.classList.add('active');
            const rect = e.target.getBoundingClientRect();
            this.els.chatMenu.style.top = (rect.bottom + 5) + 'px';
            this.els.chatMenu.style.left = (rect.left - 100) + 'px';
        }

        updateUserUI() {
            const logged = this.auth.isLoggedIn();
            this.els.userLabel.textContent = logged ? this.auth.user.email : "Guest";
            document.getElementById('menu-login').style.display = logged ? 'none' : 'block';
            document.getElementById('menu-logout').style.display = logged ? 'block' : 'none';
        }

        async openMemoryBank() {
            document.getElementById('modal-profile-memory').classList.add('active');
            this.loadMemories();
        }

        async loadMemories() {
            const list = document.getElementById('profile-memory-list');
            try {
                const res = await fetch('/api/memories');
                const memories = await res.json();
                list.innerHTML = memories.length === 0 ? '<p>No facts yet.</p>' : memories.map(m => `<div>${m.key}: ${m.value}</div>`).join('');
            } catch (e) { }
        }

        async syncChats() {
            try {
                const res = await fetch('/api/sync', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...this.auth.getHeaders() },
                    body: JSON.stringify({ localChats: await this.storage.getAllChats() })
                });
                const data = await res.json();
                if (data.chats) { for (const c of data.chats) await this.storage.saveChat(c); this.loadHistory(); }
            } catch (e) { }
        }

        showToast(msg) {
            const toast = document.getElementById('toast');
            if (toast) { toast.textContent = msg; toast.classList.add('active'); setTimeout(() => toast.classList.remove('active'), 2000); }
        }
    }

    window.NovaApp = new NovaChatApp();
})();
