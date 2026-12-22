/**
 * Nova AI Chat Widget
 * A minimal, lightweight, and self-contained chat widget.
 *
 * Features:
 * - Local persistence (IndexedDB/LocalStorage)
 * - Dark theme UI
 * - Auto-greetings
 * - Typing indicators
 * - Model backend integration (Stub + Fetch)
 */

(function () {
    const CONFIG = {
        ROOT_ID: 'ai-chat-root',
        DB_NAME: 'NovaChatDB',
        DB_VERSION: 1,
        STORE_NAME: 'chats',
        GREETINGS: [
            "Hello! How can I help you today?",
            "Hi there! ready to assist.",
            "Greetings! What's on your mind?",
            "Nova AI online. How can I help?",
            "Welcome! Ask me anything.",
            "Hello! I'm ready to work.",
            "Hi! Let's get things done.",
            "Greetings. I am at your service."
        ],
        API_ENDPOINT: '/api/ai'
    };

    // --- Persistence Layer (IndexedDB Wrapper) ---
    class ChatStorage {
        constructor() {
            this.db = null;
            this.ready = this.initDB();
        }

        initDB() {
            return new Promise((resolve, reject) => {
                if (!window.indexedDB) {
                    console.warn('IndexedDB not supported, falling back to basic checks.');
                    return resolve(null); // Handle graceful degradation if needed
                }
                const request = window.indexedDB.open(CONFIG.DB_NAME, CONFIG.DB_VERSION);

                request.onerror = (event) => {
                    console.error('Database error:', event.target.error);
                    resolve(null);
                };

                request.onsuccess = (event) => {
                    this.db = event.target.result;
                    resolve(this.db);
                };

                request.onupgradeneeded = (event) => {
                    const db = event.target.result;
                    if (!db.objectStoreNames.contains(CONFIG.STORE_NAME)) {
                        db.createObjectStore(CONFIG.STORE_NAME, { keyPath: 'id' });
                    }
                };
            });
        }

        async saveChat(chat) {
            await this.ready;
            if (!this.db) return; // TODO: LocalStorage fallback could go here
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([CONFIG.STORE_NAME], 'readwrite');
                const store = transaction.objectStore(CONFIG.STORE_NAME);
                const request = store.put(chat);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        }

        async getChat(id) {
            await this.ready;
            if (!this.db) return null;
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([CONFIG.STORE_NAME], 'readonly');
                const store = transaction.objectStore(CONFIG.STORE_NAME);
                const request = store.get(id);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        }

        async getAllChats() {
            await this.ready;
            if (!this.db) return [];
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([CONFIG.STORE_NAME], 'readonly');
                const store = transaction.objectStore(CONFIG.STORE_NAME);
                const request = store.getAll();
                request.onsuccess = () => resolve(request.result || []);
                request.onerror = () => reject(request.error);
            });
        }

        async clearAll() {
            await this.ready;
            if (!this.db) return;
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([CONFIG.STORE_NAME], 'readwrite');
                const store = transaction.objectStore(CONFIG.STORE_NAME);
                const request = store.clear();
                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
            });
        }
        async deleteChat(id) {
            await this.ready;
            if (!this.db) return;
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([CONFIG.STORE_NAME], 'readwrite');
                const store = transaction.objectStore(CONFIG.STORE_NAME);
                const request = store.delete(id);
                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
            });
        }
    }


    // --- Auth Manager ---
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

        isLoggedIn() {
            return !!this.token;
        }

        getHeaders() {
            return this.token ? { 'Authorization': `Bearer ${this.token}` } : {};
        }
    }


    // --- Main Widget Class ---
    class NovaChatWidget {
        constructor(containerSelector = `#${CONFIG.ROOT_ID}`) {
            this.containerSelector = containerSelector;
            this.storage = new ChatStorage();
            this.auth = new AuthManager(''); // Empty base if same origin, or http://localhost:3000
            this.currentChatId = 'guest-session';
            this.chatTitle = 'New Chat';
            this.messages = [];
            this.isTyping = false;

            this.init();
        }

        async init() {
            this.ensureContainer();
            this.injectStyles();
            this.renderUI();
            this.attachEvents();

            if (this.auth.isLoggedIn()) {
                await this.syncChats();
            }
            // Load history or start fresh logic
            // Try to find most recent chat or create new
            const allChats = await this.storage.getAllChats();
            if (allChats.length > 0) {
                // Sort by updated at desc
                allChats.sort((a, b) => b.updatedAt - a.updatedAt);
                this.currentChatId = allChats[0].id;
            } else {
                this.currentChatId = this.generateId();
            }

            await this.loadChat();
            this.updateProfileUI();
        }

        generateId() {
            return 'chat_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        }

        ensureContainer() {
            let container = document.querySelector(this.containerSelector);
            if (!container) {
                container = document.createElement('div');
                container.id = CONFIG.ROOT_ID;
                document.body.appendChild(container);
            }
            this.container = container;
        }

        injectStyles() {
            const styleId = 'nova-chat-styles';
            if (document.getElementById(styleId)) return;

            const css = `
                /* Scoped Styles for Nova Chat Widget */
                #${CONFIG.ROOT_ID} {
                    position: fixed;
                    bottom: 20px;
                    right: 20px;
                    width: 350px;
                    height: 500px;
                    background: #1a1a1a;
                    color: #e0e0e0;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                    border-radius: 12px;
                    box-shadow: 0 8px 32px 0 rgba(0, 0, 0, 0.37);
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    z-index: 10000;
                    border: 1px solid #333;
                }
                
                /* Modal Styles */
                .nova-modal-overlay {
                    position: absolute;
                    top: 0; left: 0; right: 0; bottom: 0;
                    background: rgba(0,0,0,0.7);
                    display: none;
                    justify-content: center;
                    align-items: center;
                    z-index: 10002;
                }
                .nova-modal-overlay.active { display: flex; }
                
                .nova-modal {
                    background: #252525;
                    padding: 20px;
                    border-radius: 8px;
                    width: 80%;
                    max-width: 300px;
                    border: 1px solid #444;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.5);
                }
                .nova-modal h3 { margin: 0 0 15px 0; color: #fff; font-size: 16px; }
                .nova-form-group { margin-bottom: 12px; }
                .nova-form-input {
                    width: 100%;
                    padding: 8px;
                    background: #1a1a1a;
                    border: 1px solid #444;
                    color: #fff;
                    border-radius: 4px;
                    box-sizing: border-box;
                }
                .nova-btn-primary {
                    width: 100%;
                    padding: 8px;
                    background: #3b82f6;
                    color: white;
                    border: none;
                    border-radius: 4px;
                    cursor: pointer;
                    margin-top: 5px;
                }
                .nova-btn-primary:hover { background: #2563eb; }
                .nova-modal-close {
                    float: right;
                    background: none;
                    border: none;
                    color: #888;
                    cursor: pointer;
                    font-size: 18px;
                    line-height: 1;
                }
                .nova-link-btn {
                    background: none;
                    border: none;
                    color: #3b82f6;
                    cursor: pointer;
                    font-size: 12px;
                    margin-top: 10px;
                    text-decoration: underline;
                }
                
                .nova-header {
                    background: #252525;
                    padding: 15px;
                    border-bottom: 1px solid #333;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    position: relative;
                }
                
                .nova-header-title {
                    font-weight: 600;
                    font-size: 14px;
                    color: #fff;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    max-width: 150px;
                    cursor: pointer;
                }
                .nova-header-title:hover {
                    text-decoration: underline;
                    text-decoration-style: dotted;
                }
                
                .nova-header-right {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }

                .nova-status {
                    font-size: 12px;
                    color: #4ade80; 
                }

                .nova-icon-btn {
                    background: none;
                    border: none;
                    cursor: pointer;
                    color: #aaa;
                    padding: 4px;
                    border-radius: 4px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    transition: all 0.2s;
                }
                .nova-icon-btn:hover { background: #333; color: #fff; }

                /* Popovers */
                .nova-popover {
                    position: absolute;
                    top: 50px;
                    right: 10px; /* Default right aligned */
                    background: #2a2a2a;
                    border: 1px solid #444;
                    border-radius: 8px;
                    padding: 10px;
                    width: 180px;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.5);
                    display: none;
                    flex-direction: column;
                    gap: 5px;
                    z-index: 10001;
                    max-height: 300px;
                    overflow-y: auto;
                }
                .nova-popover.active { display: flex; }
                .nova-popover-left { right: auto; left: 10px; } /* For history potentially */

                .nova-popover-item {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 8px;
                    border-radius: 4px;
                    cursor: pointer;
                    color: #ddd;
                    font-size: 13px;
                }
                .nova-popover-item:hover { background: #333; }
                .nova-popover-item.active-chat { background: #333; border-left: 2px solid #3b82f6; }
                
                .nova-popover-item--label {
                    color: #888;
                    font-size: 11px;
                    padding-bottom: 4px;
                    border-bottom: 1px solid #444;
                    margin-bottom: 4px;
                    font-weight: 600;
                    text-transform: uppercase;
                }
                
                .nova-popover-btn {
                    background: #333;
                    border: none;
                    color: #eee;
                    padding: 8px;
                    border-radius: 4px;
                    cursor: pointer;
                    text-align: left;
                    font-size: 13px;
                    transition: background 0.2s;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }
                .nova-popover-btn:hover { background: #444; }
                .nova-popover-btn--danger { color: #f87171; }
                .nova-popover-btn--danger:hover { background: #452020; }
                
                .nova-chat-actions-btn {
                    padding: 2px;
                    border-radius: 4px;
                    color: #888;
                }
                .nova-chat-actions-btn:hover { background: #444; color: #fff; }

                 .nova-messages {
                    flex: 1;
                    padding: 15px;
                    overflow-y: auto;
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                    scrollbar-width: thin;
                    scrollbar-color: #444 #1a1a1a;
                }
                /* ... scrollbars ... */
                .nova-messages::-webkit-scrollbar { width: 6px; }
                .nova-messages::-webkit-scrollbar-track { background: #1a1a1a; }
                .nova-messages::-webkit-scrollbar-thumb { background-color: #444; border-radius: 20px; }

                .nova-message {
                    max-width: 80%;
                    padding: 10px 14px;
                    border-radius: 12px;
                    font-size: 14px;
                    line-height: 1.4;
                    position: relative;
                    word-wrap: break-word;
                }
                .nova-message--user {
                    align-self: flex-end;
                    background: #3b82f6; 
                    color: white;
                    border-bottom-right-radius: 2px;
                }
                .nova-message--bot {
                    align-self: flex-start;
                    background: #333;
                    color: #e0e0e0;
                    border-bottom-left-radius: 2px;
                }
                .nova-timestamp {
                    display: block;
                    font-size: 10px;
                    margin-top: 4px;
                    opacity: 0.7;
                    text-align: right;
                }
                .nova-message--bot .nova-timestamp { text-align: left; }
                
                .nova-typing {
                    align-self: flex-start;
                    background: #333;
                    padding: 10px 14px;
                    border-radius: 12px;
                    border-bottom-left-radius: 2px;
                    display: none; 
                    gap: 4px;
                    align-items: center;
                }
                .nova-typing.active { display: flex; }
                
                .nova-dot { width: 6px; height: 6px; background: #aaa; border-radius: 50%; animation: nova-bounce 1.4s infinite ease-in-out both; }
                .nova-dot:nth-child(1) { animation-delay: -0.32s; }
                .nova-dot:nth-child(2) { animation-delay: -0.16s; }
                @keyframes nova-bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }

                .nova-input-area {
                    padding: 15px;
                    border-top: 1px solid #333;
                    background: #252525;
                    display: flex;
                    gap: 10px;
                    align-items: flex-end;
                }
                .nova-input {
                    flex: 1;
                    background: #1a1a1a;
                    border: 1px solid #333;
                    color: white;
                    border-radius: 20px;
                    padding: 10px 14px;
                    font-size: 14px;
                    resize: none;
                    max-height: 100px;
                    outline: none;
                    font-family: inherit;
                }
                .nova-input:focus { border-color: #3b82f6; }
                .nova-attach-btn { color: #888; cursor: pointer; padding: 8px; display: flex; align-items: center; justify-content: center; transition: color 0.2s; }
                .nova-attach-btn:hover { color: #fff; }
                .nova-send-btn { background: #3b82f6; color: white; border: none; border-radius: 50%; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: background 0.2s; }
                .nova-send-btn:hover { background: #2563eb; }
                .nova-send-btn svg { width: 16px; height: 16px; fill: currentColor; }
            `;

            const style = document.createElement('style');
            style.id = styleId;
            style.textContent = css;
            document.head.appendChild(style);
        }

        renderUI() {
            this.container.innerHTML = `
                <div class="nova-header">
                    <span class="nova-header-title" id="nova-chat-title" title="Rename Chat">Nova AI</span>
                    <div class="nova-header-right">
                         <!-- Incognito Toggle -->
                        <button class="nova-icon-btn" id="nova-incognito-btn" title="Toggle Incognito">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22"/></svg>
                        </button>
                        <button class="nova-icon-btn" id="nova-new-chat-btn" title="New Chat">
                             <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                        </button>
                        <button class="nova-icon-btn" id="nova-history-btn" title="Chat History">
                             <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                        </button>
                         <button class="nova-icon-btn" id="nova-profile-toggle" title="Menu">
                             <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                        </button>
                    </div>
                </div>
                
                <!-- History Popover -->
                <div class="nova-popover nova-popover-left" id="nova-history-menu">
                    <div class="nova-popover-item--label">Recent Chats</div>
                    <div id="nova-history-list" style="display:flex; flex-direction:column; gap:2px;">
                        <!-- List of chats -->
                    </div>
                </div>

                <!-- Chat Action Menu (Context) -->
                <div class="nova-popover" id="nova-chat-action-menu" style="width: 140px;">
                    <button class="nova-popover-btn" id="nova-action-memory">
                         <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/><path d="M12 6v6l4 2"/></svg>
                        Memory
                    </button>
                    <button class="nova-popover-btn" id="nova-action-rename">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        Rename
                    </button>
                    <button class="nova-popover-btn" id="nova-action-share">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                        Share
                    </button>
                    <button class="nova-popover-btn nova-popover-btn--danger" id="nova-action-delete">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                        Delete
                    </button>
                </div>

                <!-- Main Menu Popover -->
                <div class="nova-popover" id="nova-profile-menu">
                    <div class="nova-popover-item--label" id="nova-user-label">Guest</div>
                    <button class="nova-popover-btn" id="nova-login-btn">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
                        Login / Sign Up
                    </button>
                    <button class="nova-popover-btn" id="nova-export-btn">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        Export JSON
                    </button>
                     <button class="nova-popover-btn nova-popover-btn--danger" id="nova-logout-btn" style="display:none">
                         <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                        Logout
                    </button>
                </div>

                <!-- Auth Modal -->
                <div class="nova-modal-overlay" id="nova-auth-modal">
                    <div class="nova-modal">
                        <button class="nova-modal-close" id="nova-auth-close">&times;</button>
                        <h3 id="nova-auth-title">Login</h3>
                        <div class="nova-form-group">
                             <input type="email" class="nova-form-input" id="nova-auth-email" placeholder="Email">
                        </div>
                        <div class="nova-form-group">
                             <input type="password" class="nova-form-input" id="nova-auth-password" placeholder="Password">
                        </div>
                        <div id="nova-auth-error" style="color: #f87171; font-size: 12px; margin-bottom: 10px;"></div>
                        <button class="nova-btn-primary" id="nova-auth-submit">Login</button>
                         <button class="nova-link-btn" id="nova-auth-switch">Need an account? Register</button>
                    </div>
                </div>

                <!-- Memory Modal -->
                <div class="nova-modal-overlay" id="nova-memory-modal">
                    <div class="nova-modal" style="display:flex; flex-direction:column; height: 350px;">
                        <button class="nova-modal-close" id="nova-memory-close">&times;</button>
                        <h3>Chat Memory</h3>
                        <div id="nova-memory-list" style="flex:1; overflow-y:auto; border:1px solid #444; border-radius:4px; margin-bottom:10px; padding:10px; background:#1a1a1a;">
                            <!-- List -->
                            <div style="font-size:12px; color:#666; text-align:center;">No memories yet</div>
                        </div>
                         <div class="nova-form-group" style="display:flex; gap:5px; margin-bottom:0;">
                             <input type="text" class="nova-form-input" id="nova-memory-input" placeholder="Add a memory...">
                             <button class="nova-btn-primary" id="nova-memory-add-btn" style="width:auto; margin-top:0;">Add</button>
                        </div>
                    </div>
                </div>

                <!-- Share Modal -->
                 <div class="nova-modal-overlay" id="nova-share-modal">
                    <div class="nova-modal">
                        <button class="nova-modal-close" id="nova-share-close">&times;</button>
                        <h3>Share Chat</h3>
                        <p style="font-size:13px; color:#aaa; margin-bottom:10px;">Anyone with this link can view this chat.</p>
                        <div class="nova-form-group">
                             <input type="text" class="nova-form-input" id="nova-share-input" readonly>
                        </div>
                        <button class="nova-btn-primary" id="nova-share-copy">Copy Link</button>
                    </div>
                </div>

                <div class="nova-messages" id="nova-messages-list"></div>
                <div class="nova-typing" id="nova-typing-indicator">
                        <div class="nova-dot"></div><div class="nova-dot"></div><div class="nova-dot"></div>
                </div>
                <div class="nova-input-area">
                    <div class="nova-attach-btn" title="Add attachment">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                    </div>
                    <textarea class="nova-input" id="nova-input-field" placeholder="Type a message..." rows="1"></textarea>
                    <button class="nova-send-btn" id="nova-send-btn" title="Send">
                        <svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"></path></svg>
                    </button>
                </div>
            `;

            // Assignments
            this.messagesList = document.getElementById('nova-messages-list');
            this.typingIndicator = document.getElementById('nova-typing-indicator');
            this.inputField = document.getElementById('nova-input-field');
            this.sendBtn = document.getElementById('nova-send-btn');
            this.profileBtn = document.getElementById('nova-profile-toggle');
            this.profileMenu = document.getElementById('nova-profile-menu');
            this.exportBtn = document.getElementById('nova-export-btn');
            this.clearBtn = document.getElementById('nova-clear-btn'); // Will remove from guest menu if not needed logic-wise, but kept for strict guest mode

            this.loginBtn = document.getElementById('nova-login-btn');
            this.logoutBtn = document.getElementById('nova-logout-btn');
            this.userLabel = document.getElementById('nova-user-label');

            this.authModal = document.getElementById('nova-auth-modal');
            this.authClose = document.getElementById('nova-auth-close');
            this.authSubmit = document.getElementById('nova-auth-submit');
            this.authSwitch = document.getElementById('nova-auth-switch');
            this.authEmail = document.getElementById('nova-auth-email');
            this.authPass = document.getElementById('nova-auth-password');
            this.authError = document.getElementById('nova-auth-error');
            this.authTitle = document.getElementById('nova-auth-title');

            // New Buttons & Menus
            this.historyBtn = document.getElementById('nova-history-btn');
            this.newChatBtn = document.getElementById('nova-new-chat-btn');
            this.incognitoBtn = document.getElementById('nova-incognito-btn');
            this.historyMenu = document.getElementById('nova-history-menu');
            this.historyList = document.getElementById('nova-history-list');
            this.chatTitleEl = document.getElementById('nova-chat-title');

            this.chatActionMenu = document.getElementById('nova-chat-action-menu');
            this.actionRename = document.getElementById('nova-action-rename');
            this.actionShare = document.getElementById('nova-action-share');
            this.actionDelete = document.getElementById('nova-action-delete');
            this.actionMemory = document.getElementById('nova-action-memory');

            this.shareModal = document.getElementById('nova-share-modal');
            this.shareClose = document.getElementById('nova-share-close');
            this.shareInput = document.getElementById('nova-share-input');
            this.shareCopy = document.getElementById('nova-share-copy');

            this.memoryModal = document.getElementById('nova-memory-modal');
            this.memoryClose = document.getElementById('nova-memory-close');
            this.memoryList = document.getElementById('nova-memory-list');
            this.memoryInput = document.getElementById('nova-memory-input');
            this.memoryAddBtn = document.getElementById('nova-memory-add-btn');

            this.focusedChatIdForAction = null; // Which chat is the context menu for

            this.isRegisterMode = false;
            this.isIncognito = false;

            this.messagesList.appendChild(this.typingIndicator);
        }

        attachEvents() {
            // Auto-resize textarea
            this.inputField.addEventListener('input', () => {
                this.inputField.style.height = 'auto';
                this.inputField.style.height = this.inputField.scrollHeight + 'px';
            });

            // Send on Enter (Shift+Enter for newline)
            this.inputField.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    this.handleSend();
                }
            });

            this.sendBtn.addEventListener('click', () => this.handleSend());

            // Profile Menu
            this.profileBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.profileMenu.classList.toggle('active');
                this.historyMenu.classList.remove('active'); // Close history
            });

            // History Menu
            this.historyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.refreshHistoryList();
                this.historyMenu.classList.toggle('active');
                this.profileMenu.classList.remove('active');
            });

            // New Chat
            this.newChatBtn.addEventListener('click', () => this.startNewChat());

            // Rename Title Click
            this.chatTitleEl.addEventListener('click', () => {
                this.promptRename(this.currentChatId);
            });

            // Closing Popovers
            document.addEventListener('click', (e) => {
                if (!this.profileMenu.contains(e.target) && !this.profileBtn.contains(e.target)) {
                    this.profileMenu.classList.remove('active');
                }
                if (!this.historyMenu.contains(e.target) && !this.historyBtn.contains(e.target)) {
                    this.historyMenu.classList.remove('active');
                }
                if (!this.chatActionMenu.contains(e.target)) {
                    this.chatActionMenu.classList.remove('active');
                }
            });

            // Existing Profile Actions
            this.exportBtn.addEventListener('click', () => this.handleExport());
            this.clearBtn.addEventListener('click', () => this.handleClear());

            this.loginBtn.addEventListener('click', () => {
                this.openAuthModal();
                this.profileMenu.classList.remove('active');
            });
            this.logoutBtn.addEventListener('click', () => {
                this.handleLogout();
                this.profileMenu.classList.remove('active');
            });

            // Auth Modal
            this.authClose.addEventListener('click', () => this.authModal.classList.remove('active'));
            this.authSwitch.addEventListener('click', () => this.toggleAuthMode());
            this.authSubmit.addEventListener('click', () => this.handleAuthSubmit());

            // Share Modal
            this.shareClose.addEventListener('click', () => this.shareModal.classList.remove('active'));
            this.shareCopy.addEventListener('click', () => {
                this.shareInput.select();
                document.execCommand('copy');
                this.shareCopy.textContent = "Copied!";
                setTimeout(() => this.shareCopy.textContent = "Copy Link", 2000);
            });

            // Chat Action Menu Items
            this.actionRename.addEventListener('click', () => {
                this.promptRename(this.focusedChatIdForAction);
                this.chatActionMenu.classList.remove('active');
            });
            this.actionDelete.addEventListener('click', () => {
                this.handleDeleteChat(this.focusedChatIdForAction);
                this.chatActionMenu.classList.remove('active');
            });
            this.actionShare.addEventListener('click', () => {
                this.handleShare(this.focusedChatIdForAction);
                this.chatActionMenu.classList.remove('active');
            });

            // Memory Action
            this.actionMemory.addEventListener('click', () => {
                this.openMemory(this.focusedChatIdForAction);
                this.chatActionMenu.classList.remove('active');
            });

            // Memory Modal
            this.memoryClose.addEventListener('click', () => this.memoryModal.classList.remove('active'));
            this.memoryAddBtn.addEventListener('click', () => this.addMemory());

            // Incognito Toggle
            this.incognitoBtn.addEventListener('click', () => this.toggleIncognito());
        }

        toggleIncognito() {
            this.isIncognito = !this.isIncognito;
            const svg = this.incognitoBtn.querySelector('svg');
            if (this.isIncognito) {
                this.incognitoBtn.style.color = '#f87171'; // Red/Active
                // Visual Indicator
                this.container.querySelector('.nova-header').style.background = '#220a0a';
                this.userLabel.textContent = "Incognito Mode";
                this.startNewChat(); // Start fresh temp
                this.chatTitleEl.textContent = "Incognito Chat";
                this.chatTitle = "Incognito Chat";
            } else {
                this.incognitoBtn.style.color = '#aaa';
                this.container.querySelector('.nova-header').style.background = '#252525';
                this.updateProfileUI(); // Reset label
                this.startNewChat(); // Back to normal
            }
        }

        async startNewChat() {
            this.currentChatId = this.generateId();
            this.messages = [];
            this.chatTitle = this.isIncognito ? "Incognito Chat" : "New Chat";
            this.messagesList.innerHTML = '';
            this.messagesList.appendChild(this.typingIndicator);
            this.chatTitleEl.textContent = this.chatTitle;
            if (!this.isIncognito) {
                this.updateStorage();
            }
        }

        async refreshHistoryList() {
            if (this.isIncognito) {
                this.historyList.innerHTML = '<div style="padding:10px; color:#f87171; font-size:12px; text-align:center;">Incognito active. History disabled.</div>';
                return;
            }
            const chats = await this.storage.getAllChats();
            chats.sort((a, b) => b.updatedAt - a.updatedAt);

            this.historyList.innerHTML = '';
            if (chats.length === 0) {
                this.historyList.innerHTML = '<div style="padding:10px; color:#666; font-size:12px; text-align:center;">No history</div>';
                return;
            }

            chats.forEach(chat => {
                const item = document.createElement('div');
                item.className = `nova-popover-item ${chat.id === this.currentChatId ? 'active-chat' : ''}`;

                const titleSpan = document.createElement('span');
                titleSpan.textContent = chat.title || 'New Chat';
                titleSpan.style.flex = '1';
                titleSpan.style.whiteSpace = 'nowrap';
                titleSpan.style.overflow = 'hidden';
                titleSpan.style.textOverflow = 'ellipsis';
                titleSpan.style.marginRight = '8px';

                titleSpan.onclick = async () => {
                    this.currentChatId = chat.id;
                    await this.loadChat();
                    this.historyMenu.classList.remove('active');
                };

                const actionBtn = document.createElement('button');
                actionBtn.className = 'nova-chat-actions-btn nova-icon-btn';
                actionBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>`;
                actionBtn.onclick = (e) => {
                    e.stopPropagation();
                    this.showChatActions(e, chat.id);
                };

                item.appendChild(titleSpan);
                item.appendChild(actionBtn);
                this.historyList.appendChild(item);
            });
        }

        showChatActions(e, chatId) {
            this.focusedChatIdForAction = chatId;
            const rect = e.target.getBoundingClientRect();
            // Position relative to viewport or simple right align
            // Simplification: just right align to the button
            this.chatActionMenu.style.top = (rect.bottom + 5) + 'px';
            this.chatActionMenu.style.right = (window.innerWidth - rect.right) + 'px';
            this.chatActionMenu.classList.add('active');
        }

        async promptRename(chatId) {
            if (this.isIncognito) return; // Disable actions in incognito
            const newTitle = prompt("Rename chat:", this.chatTitleEl.textContent); // Simple fallback, or custom modal
            if (newTitle) {
                const chat = await this.storage.getChat(chatId);
                if (chat) {
                    chat.title = newTitle;
                    chat.updatedAt = Date.now(); // bump timestamp so sync picks it up
                    await this.storage.saveChat(chat);
                    if (chatId === this.currentChatId) {
                        this.chatTitleEl.textContent = newTitle;
                    }
                    this.refreshHistoryList();
                    // Sync?
                    if (this.auth.isLoggedIn()) await this.syncChats();
                }
            }
        }

        async handleDeleteChat(chatId) {
            if (confirm("Delete this chat?")) {
                await this.storage.deleteChat(chatId);

                // If cloud
                if (this.auth.isLoggedIn()) {
                    fetch(`${this.auth.apiBase}/api/chats/${chatId}`, {
                        method: 'DELETE',
                        headers: this.auth.getHeaders()
                    }).catch(console.error);
                }

                if (chatId === this.currentChatId) {
                    await this.startNewChat();
                }
                this.refreshHistoryList();
            }
        }

        async handleShare(chatId) {
            if (this.isIncognito) { alert("Cannot share incognito chats."); return; }
            if (!this.auth.isLoggedIn()) {
                alert("Please login to share chats.");
                return;
            }
            try {
                const res = await fetch(`${this.auth.apiBase}/api/share`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...this.auth.getHeaders() },
                    body: JSON.stringify({ chatId })
                });
                const data = await res.json();
                if (data.url) {
                    this.shareInput.value = data.url;
                    this.shareModal.classList.add('active');
                } else {
                    alert('Share failed');
                }
            } catch (e) {
                console.error(e);
                alert("Error sharing chat.");
            }
        }

        // --- MEMORY ---
        async openMemory(chatId) {
            if (!this.auth.isLoggedIn()) {
                alert("Memory features require login.");
                return;
            }
            this.memoryModal.classList.add('active');
            this.memoryList.innerHTML = 'Loading...';
            this.focusedChatIdForAction = chatId; // Persist for add

            try {
                const res = await fetch(`${this.auth.apiBase}/api/chat/${chatId}/memory`, {
                    headers: this.auth.getHeaders()
                });
                if (!res.ok) throw new Error("Failed");
                const data = await res.json();
                this.renderMemories(data.memories);
            } catch (e) {
                this.memoryList.innerHTML = '<div style="font-size:12px;color:red;text-align:center;">Error loading memory.</div>';
            }
        }

        renderMemories(memories) {
            this.memoryList.innerHTML = '';
            if (!memories || memories.length === 0) {
                this.memoryList.innerHTML = '<div style="font-size:12px; color:#666; text-align:center;">No memories yet</div>';
                return;
            }
            memories.forEach(m => {
                const el = document.createElement('div');
                el.style.padding = "5px";
                el.style.borderBottom = "1px solid #333";
                el.style.fontSize = "13px";
                el.style.color = "#ddd";
                el.textContent = m.content;
                this.memoryList.appendChild(el);
            });
        }

        async addMemory() {
            const content = this.memoryInput.value.trim();
            if (!content) return;
            const chatId = this.focusedChatIdForAction;

            try {
                const res = await fetch(`${this.auth.apiBase}/api/chat/${chatId}/memory`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...this.auth.getHeaders() },
                    body: JSON.stringify({ content })
                });
                if (res.ok) {
                    this.memoryInput.value = '';
                    // Reload
                    this.openMemory(chatId);
                } else {
                    alert('Failed to save memory');
                }
            } catch (e) {
                console.error(e);
            }
        }

        updateProfileUI() {
            if (this.auth.isLoggedIn()) {
                this.userLabel.textContent = this.auth.user.email;
                this.loginBtn.style.display = 'none';
                this.logoutBtn.style.display = 'flex';
                this.clearBtn.style.display = 'none'; // User mode syncs, clear is ambiguous. Keep local? Or hide.
            } else {
                this.userLabel.textContent = 'Guest User';
                this.loginBtn.style.display = 'flex';
                this.logoutBtn.style.display = 'none';
                this.clearBtn.style.display = 'flex';
            }
        }

        openAuthModal() {
            this.authModal.classList.add('active');
            this.isRegisterMode = false;
            this.updateAuthModalUI();
        }

        toggleAuthMode() {
            this.isRegisterMode = !this.isRegisterMode;
            this.updateAuthModalUI();
        }

        updateAuthModalUI() {
            this.authTitle.textContent = this.isRegisterMode ? 'Create Account' : 'Login';
            this.authSubmit.textContent = this.isRegisterMode ? 'Sign Up' : 'Login';
            this.authSwitch.textContent = this.isRegisterMode ? 'Already have an account? Login' : 'Need an account? Register';
            this.authError.textContent = '';
        }

        async handleAuthSubmit() {
            const email = this.authEmail.value;
            const pass = this.authPass.value;
            if (!email || !pass) {
                this.authError.textContent = "Please fill in all fields.";
                return;
            }

            try {
                if (this.isRegisterMode) {
                    await this.auth.register(email, pass);
                    // Handle success login immediately or ask to login?
                    // Let's auto login
                    await this.auth.login(email, pass);
                } else {
                    await this.auth.login(email, pass);
                }

                // Success
                this.authModal.classList.remove('active');
                this.updateProfileUI();
                await this.syncChats(); // SYNC
                await this.loadChat(); // Reload UI

            } catch (err) {
                this.authError.textContent = err.message;
            }
        }

        async handleLogout() {
            if (confirm("Log out? Local chats will be cleared.")) {
                this.auth.logout();
                await this.storage.clearAll();
                this.messages = [];
                this.updateProfileUI();
                // Start new guest
                this.sendGreeting();
                this.loadChat(); // essentially just clears UI
            }
        }

        async syncChats() {
            if (this.isIncognito) return;
            try {
                // 1. Get local chats
                const localChats = await this.storage.getAllChats();

                // 2. Send to server
                const res = await fetch(`${this.auth.apiBase}/api/sync`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...this.auth.getHeaders()
                    },
                    body: JSON.stringify({ localChats })
                });

                if (!res.ok) throw new Error("Sync failed");
                const data = await res.json();

                // 3. Update local DB with merged results
                // Clearing and rewriting all for simplicity, or upsert.
                // Upsert is safer.
                if (data.chats && Array.isArray(data.chats)) {
                    for (const c of data.chats) {
                        await this.storage.saveChat(c);
                    }
                    console.log(`Synced ${data.chats.length} chats.`);
                }

            } catch (err) {
                console.error("Sync error:", err);
            }
        }

        async handleExport() {
            const chats = await this.storage.getAllChats();
            const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(chats, null, 2));
            const downloadAnchorNode = document.createElement('a');
            downloadAnchorNode.setAttribute("href", dataStr);
            downloadAnchorNode.setAttribute("download", "nova_chat_history.json");
            document.body.appendChild(downloadAnchorNode); // required for firefox
            downloadAnchorNode.click();
            downloadAnchorNode.remove();
            this.profileMenu.classList.remove('active');
        }

        async handleClear() {
            if (confirm("Are you sure you want to clear all chat history? This cannot be undone.")) {
                await this.storage.clearAll();
                // Reset State
                this.messages = [];
                this.messagesList.innerHTML = ''; // Start fresh
                this.messagesList.appendChild(this.typingIndicator); // Add typing indicator back
                this.profileMenu.classList.remove('active');
                this.sendGreeting();
            }
        }

        async loadChat() {
            // Try to get existing chat
            const chat = await this.storage.getChat(this.currentChatId);
            if (chat) {
                this.messages = chat.messages || [];
                this.chatTitle = chat.title || 'New Chat';
                if (this.messages.length === 0) {
                    this.sendGreeting();
                } else {
                    this.messages.forEach(msg => this.renderMessage(msg));
                }
            } else {
                // New session, send greeting
                this.messages = [];
                this.chatTitle = 'New Chat';
                this.sendGreeting();
                this.updateStorage(); // Initial save
            }
            this.chatTitleEl.textContent = this.chatTitle;
            this.scrollToBottom();
            this.inputField.focus();
        }

        sendGreeting() {
            const greetingText = CONFIG.GREETINGS[Math.floor(Math.random() * CONFIG.GREETINGS.length)];
            const greetingMsg = {
                id: Date.now().toString(),
                sender: 'bot',
                text: greetingText,
                timestamp: Date.now()
            };
            this.appendMessage(greetingMsg);
        }

        async handleSend() {
            const text = this.inputField.value.trim();
            if (!text) return;

            // Clear input
            this.inputField.value = '';
            this.inputField.style.height = 'auto';

            // 1. Append User Message
            const userMsg = {
                id: Date.now().toString(),
                sender: 'user',
                text: text,
                timestamp: Date.now()
            };
            this.appendMessage(userMsg);

            // 2. Show Typing Indicator
            this.showTyping(true);

            // 3. Update Persistence (User msg)
            await this.updateStorage();

            // 4. Fetch Reply
            try {
                const reply = await this.fetchReply(this.messages);
                this.showTyping(false);
                this.appendMessage(reply);
                await this.updateStorage();
            } catch (err) {
                console.error("Failed to get reply:", err);
                this.showTyping(false);
                // Fallback handled in fetchReply usually, but if top level fails:
                this.appendMessage({
                    id: Date.now().toString(),
                    sender: 'bot',
                    text: "Error connecting to AI. Please try again.",
                    timestamp: Date.now()
                });
            }
        }

        appendMessage(msg) {
            this.messages.push(msg);
            this.renderMessage(msg);
            this.scrollToBottom();
        }

        renderMessage(msg) {
            const el = document.createElement('div');
            el.className = `nova-message nova-message--${msg.sender}`;

            // Basic text rendering. Note: For a real app, sanitize this or use textContent to avoid XSS
            // Using textContent for safety here.

            const textNode = document.createElement('div');
            textNode.textContent = msg.text;

            const timeNode = document.createElement('span');
            timeNode.className = 'nova-timestamp';
            const date = new Date(msg.timestamp);
            timeNode.textContent = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            el.appendChild(textNode);
            el.appendChild(timeNode);

            // Insert before typing indicator
            this.messagesList.insertBefore(el, this.typingIndicator);
        }

        scrollToBottom() {
            this.messagesList.scrollTop = this.messagesList.scrollHeight;
        }

        showTyping(show) {
            this.isTyping = show;
            if (show) {
                this.typingIndicator.classList.add('active');
                this.scrollToBottom();
            } else {
                this.typingIndicator.classList.remove('active');
            }
        }

        async updateStorage() {
            if (this.isIncognito) return;
            const chatData = {
                id: this.currentChatId,
                title: this.chatTitle || this.chatTitleEl.textContent || 'New Chat',
                messages: this.messages,
                createdAt: Date.now(), // ideally keep original created date
                updatedAt: Date.now()
            };
            // Preserve creation date if exists?
            // For now simplicity overrides. Ideally we read before write or cache creation date.
            const existing = await this.storage.getChat(this.currentChatId);
            if (existing) {
                chatData.createdAt = existing.createdAt;
                chatData.title = this.chatTitle || existing.title || 'New Chat';
            }

            await this.storage.saveChat(chatData);
        }

        // --- Logic: Model Integration & Fallback ---
        async fetchReply(history) {
            // Prepare payload
            const payload = {
                chatId: this.currentChatId,
                messages: history.map(m => ({ role: m.sender === 'user' ? 'user' : 'assistant', content: m.text }))
            };

            try {
                // Attempt to fetch from local/hosted API
                // Timeout to fail fast if no server is running (e.g. 3000ms)
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 3000);

                const response = await fetch(CONFIG.API_ENDPOINT, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    signal: controller.signal
                });
                clearTimeout(timeoutId);

                if (!response.ok) throw new Error(`API Error: ${response.status}`);

                const data = await response.json();
                return {
                    id: Date.now().toString(),
                    sender: 'bot',
                    text: data.reply || "Received empty response.",
                    timestamp: Date.now()
                };

            } catch (error) {
                console.warn("Model API unreachable, using stub fallback.", error);

                // --- STUB FALLBACK ---
                await new Promise(r => setTimeout(r, 600)); // Simulate delay
                return {
                    id: Date.now().toString(),
                    sender: 'bot',
                    text: "This is a working AI stub. Replace with model backend later.",
                    timestamp: Date.now()
                };
            }
        }
    }

    // Initialize
    window.onload = () => {
        // Expose for debugging
        window.NovaChat = new NovaChatWidget();
    };

})();
