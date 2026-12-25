/**
 * @name AudioSpeakerIndicator
 * @author Abdias J
 * @authorLink https://github.com/AxDSan
 * @source https://github.com/AxDSan/AudioSpeakerIndicator
 * @description Shows a 🔊 reaction and percentage emoji reactions on a voice/audio message as it is played.
 * @version 5.3.0
 */

/*@cc_on
 * @if(@_jscript)
 * var shell = WScript.CreateObject("WScript.Shell");
 * var fs = new ActiveXObject("Scripting.FileSystemObject");
 * var pathPlugins = shell.ExpandEnvironmentStrings("%APPDATA%\\BetterDiscord\\plugins");
 * var pathSelf = WScript.ScriptFullName;
 *
 * shell.Popup("This is a BetterDiscord plugin.\nMove it to your BetterDiscord plugins folder.", 0, "AudioSpeakerIndicator", 0x30);
 *
 * if (fs.GetParentFolderName(pathSelf) === fs.GetAbsolutePathName(pathPlugins)) {
 *    shell.Popup("Plugin is already in the correct folder.", 0, "AudioSpeakerIndicator", 0x40);
 * } else if (!fs.FolderExists(pathPlugins)) {
 *    shell.Popup("Can't find BetterDiscord plugins folder.\nIs BetterDiscord installed?", 0, "AudioSpeakerIndicator", 0x10);
 * } else if (shell.Popup("Copy this plugin to BetterDiscord's plugins folder?", 0, "AudioSpeakerIndicator", 0x34) === 6) {
 *    fs.CopyFile(pathSelf, fs.BuildPath(pathPlugins, fs.GetFileName(pathSelf)), true);
 *    shell.Exec("explorer " + pathPlugins);
 *    shell.Popup("Installed!", 0, "AudioSpeakerIndicator", 0x40);
 * }
 * WScript.Quit();
 * @else@*/

const DEFAULT_PROGRESS_EMOJIS = ":number_1: :number_25: :number_50: :number_75: :number_100:";
// Percent played at which each progress emoji is added, in the same order.
const PROGRESS_PERCENTS = [1, 25, 50, 75, 100];
// Gap between reaction requests, to stay clear of Discord's rate limit.
const REACTION_INTERVAL_MS = 250;
// How long a finished clip shows all its marks before they are removed.
const FINISHED_HOLD_MS = 1000;

module.exports = class AudioSpeakerIndicator {
    constructor(meta) {
        this.meta = meta;
        this.pluginName = meta?.name ?? "AudioSpeakerIndicator";

        this.settings = {
            reactionEmoji: "🔊",
            progressBar: true,
            progressEmojis: DEFAULT_PROGRESS_EMOJIS,
            debugMode: false
        };

        /** @type {{addReaction?:Function, removeReaction?:Function, deleteReaction?:Function, createReaction?:Function} | null} */
        this.ReactionActions = null;

        /** @type {Promise<void> | null} */
        this._reactionActionsReady = null;

        /** @type {MutationObserver | null} */
        this.observer = null;

        /**
         * key = `${channelId}:${messageId}`. `audio` is the element being shown (null once stopped),
         * `filled` the number of bar segments, `applied` the reactions we have added.
         */
        this.messages = new Map();
        this._syncing = false;
        this._missing = new Set();

        this._onAudioPlay = this._onAudioPlay.bind(this);
        this._onAudioStop = this._onAudioStop.bind(this);
        this._onAudioProgress = this._onAudioProgress.bind(this);
        this._handleMutations = this._handleMutations.bind(this);
    }

    log(...args) {
        if (this.settings.debugMode) console.log(`[${this.pluginName}]`, ...args);
    }

    loadSettings() {
        try {
            const saved = BdApi.Data.load(this.pluginName, "settings");
            if (saved && typeof saved === "object") this.settings = Object.assign({}, this.settings, saved);
        } catch (_) {}
    }

    saveSettings() {
        try { BdApi.Data.save(this.pluginName, "settings", this.settings); } catch (_) {}
    }

    getSettingsPanel() {
        return BdApi.UI.buildSettingsPanel({
            settings: [
                {
                    type: "text",
                    id: "reactionEmoji",
                    name: "Reaction emoji",
                    note: "Unicode (🔊), :custom_name:, or <:name:id> / <a:name:id>.",
                                           value: this.settings.reactionEmoji,
                                           onChange: (value) => {
                                               this.settings.reactionEmoji = (value || "🔊").trim() || "🔊";
                                               this.saveSettings();
                                           }
                },
                {
                    type: "switch",
                    id: "progressBar",
                    name: "Progress bar",
                    note: "React at 1, 25, 50, 75 and 100 percent played. Each reaction is a separate request.",
                    value: this.settings.progressBar,
                    onChange: (value) => {
                        this.settings.progressBar = !!value;
                        this.saveSettings();
                    }
                },
                {
                    type: "text",
                    id: "progressEmojis",
                    name: "Progress bar emojis",
                    note: "Five emojis for 1, 25, 50, 75 and 100 percent, space-separated and all different.",
                    value: this.settings.progressEmojis,
                    onChange: (value) => {
                        this.settings.progressEmojis = (value || "").trim() || DEFAULT_PROGRESS_EMOJIS;
                        this.saveSettings();
                    }
                },
                {
                    type: "switch",
                    id: "debugMode",
                    name: "Debug mode",
                    note: "Logs extra information in console.",
                    value: this.settings.debugMode,
                    onChange: (value) => {
                        this.settings.debugMode = !!value;
                        this.saveSettings();
                    }
                }
            ]
        });
    }

    // ----- Emoji parsing -----
    parseEmoji(input) {
        const raw = (input || "🔊").trim() || "🔊";

        // <a:name:id>
        let m = raw.match(/^<a:([^:>]+):(\d+)>$/);
        if (m) return { name: m[1], id: m[2], animated: true };

        // <:name:id>
        m = raw.match(/^<:([^:>]+):(\d+)>$/);
        if (m) return { name: m[1], id: m[2], animated: false };

        // name:id
        m = raw.match(/^([^:]+):(\d+)$/);
        if (m) return { name: m[1], id: m[2], animated: false };

        // :name: is one of the user's custom emojis
        m = raw.match(/^:(\w+):$/);
        if (m) {
            const found = BdApi.Webpack.getStore("EmojiStore")
                ?.getDisambiguatedEmojiContext()?.getByName(m[1]);
            if (!found?.id) return null;
            return { name: found.originalName ?? found.name, id: found.id, animated: !!found.animated };
        }

        // unicode
        return { name: raw, id: null, animated: false };
    }

    // ----- Resolve internal ReactionActions -----
    ensureReactionActions() {
        if (this.ReactionActions) return true;

        const W = BdApi.Webpack;
        const fnsOf = (mod) => Object.values(mod || {}).filter((v) => typeof v === "function");

        // Discord 1.0.164 minifies this module's export names (BB/et/Jf/...), so a
        // property lookup for "addReaction" never matches. Identify the functions
        // by their own source instead.
        try {
            const mod =
                W.getBySource?.("MESSAGE_REACTION_ADD", "BURST_REACTION_EFFECT_PLAY") ||
                W.getModule?.(W.Filters.bySource("MESSAGE_REACTION_ADD", "BURST_REACTION_EFFECT_PLAY"));

            const fns = fnsOf(mod);
            const add = fns.find((f) =>
                /MESSAGE_REACTION_ADD/.test(f) && /\.put\(\{url:/.test(f) && /@me/.test(f));
            const remove = fns.find((f) =>
                /MESSAGE_REACTION_REMOVE/.test(f) && /\.del\(\{url:/.test(f) && /@me/.test(f));

            if (add && remove) {
                this.ReactionActions = {
                    addReaction: (channelId, messageId, emoji) =>
                        add(channelId, messageId, emoji, "Message", {}),
                    removeReaction: (channelId, messageId, emoji) =>
                        remove({ channelId, messageId, emoji, location: "Message" }),
                };
                this.log("Reaction actions resolved by source");
                return true;
            }
        } catch (e) {
            this.log("Source lookup for reaction actions failed:", e);
        }

        // Older Discord builds exported the names directly.
        try {
            const legacy = W.getByProps?.("addReaction", "removeReaction");
            if (legacy && typeof legacy.addReaction === "function") {
                this.ReactionActions = legacy;
                this.log("Reaction actions resolved by legacy props");
                return true;
            }
        } catch (e) {
            this.log("Legacy lookup for reaction actions failed:", e);
        }

        if (!this._warnedResolve) {
            this._warnedResolve = true;
            BdApi.Logger.error(
                this.pluginName,
                "Could not resolve Discord's reaction actions; the speaker indicator will not react."
            );
        }
        return false;
    }

    // ----- Get message context from a DOM node via React fiber -----
    getMessageContextFromNode(node) {
        if (!(node instanceof HTMLElement)) return null;

        const fiber = BdApi.ReactUtils.getInternalInstance(node);
        let f = fiber;

        for (let i = 0; i < 50 && f; i++) {
            const p = f.memoizedProps;

            // Most common: props.message
            const msg = p?.message;
            if (msg?.id && (msg?.channel_id || msg?.channelId)) {
                return { messageId: msg.id, channelId: msg.channel_id ?? msg.channelId };
            }

            // Sometimes: props.messages[0]
            const msg2 = Array.isArray(p?.messages) ? p.messages[0] : null;
            if (msg2?.id && (msg2?.channel_id || msg2?.channelId)) {
                return { messageId: msg2.id, channelId: msg2.channel_id ?? msg2.channelId };
            }

            f = f.return;
        }

        return null;
    }

    // ----- Resolve the message that owns an audio element -----
    resolveContext(audioEl) {
        // The audio element lives inside the message's React subtree.
        const viaFiber = this.getMessageContextFromNode(audioEl);
        if (viaFiber) return viaFiber;

        // Fallback: Discord encodes both snowflakes in the list item id.
        const item = audioEl.closest?.("[data-list-item-id], [id^='chat-messages-']");
        const raw = item?.getAttribute?.("data-list-item-id") || item?.id || "";
        const match = raw.match(/chat-messages-(\d{17,20})-(\d{17,20})/);
        if (match) return { channelId: match[1], messageId: match[2] };

        return null;
    }

    // ----- Add/remove reaction -----
    async sendReaction(method, channelId, messageId, raw) {
        const emoji = this.parseEmoji(raw);
        if (!emoji) {
            if (!this._missing.has(raw)) {
                this._missing.add(raw);
                BdApi.UI.showToast(`AudioSpeakerIndicator: no custom emoji named ${raw}`, { type: "error" });
            }
            return;
        }

        try {
            await this.ReactionActions[method](channelId, messageId, emoji);
        } catch (e) {
            BdApi.Logger.error(this.pluginName, `${method} failed`, e);
        }
    }

    barEmojis() {
        const speaker = this.settings.reactionEmoji.trim();
        const list = this.settings.progressEmojis.trim().split(/\s+/).filter((e) => e && e !== speaker);
        return [...new Set(list)].slice(0, PROGRESS_PERCENTS.length);
    }

    wantedReactions(state) {
        const speaker = state.audio ? [this.settings.reactionEmoji] : [];
        return speaker.concat(state.bar.slice(0, state.filled));
    }

    /** The next request needed to make Discord match what is playing, or null. */
    nextChange() {
        for (const [key, state] of this.messages) {
            const wanted = this.wantedReactions(state);

            const stale = [...state.applied].reverse().find((e) => !wanted.includes(e));
            if (stale) return { state, method: "removeReaction", emoji: stale };

            const missing = wanted.find((e) => !state.applied.has(e));
            if (missing) return { state, method: "addReaction", emoji: missing };

            if (!state.audio && !state.applied.size) this.messages.delete(key);
        }
        return null;
    }

    // One request at a time. The wanted set is recomputed before each one, so a short clip or a
    // seek drops the segments that are no longer needed instead of queueing them.
    async sync() {
        if (this._syncing || !this.ensureReactionActions()) return;
        this._syncing = true;

        for (let change = this.nextChange(); change; change = this.nextChange()) {
            const { state, method, emoji } = change;
            // Recorded before the request so a failing one is not retried forever.
            if (method === "addReaction") state.applied.add(emoji);
            else state.applied.delete(emoji);

            await this.sendReaction(method, state.channelId, state.messageId, emoji);
            await new Promise((resolve) => setTimeout(resolve, REACTION_INTERVAL_MS));
        }

        this._syncing = false;

        // Everything is applied now, so a finished clip's hold starts here.
        for (const state of this.messages.values()) {
            if (state.audio || !state.filled || state.clearTimer) continue;
            state.clearTimer = setTimeout(() => {
                state.filled = 0;
                this.sync();
            }, FINISHED_HOLD_MS);
        }
    }

    // ----- Audio wiring -----
    wireAudio(audioEl) {
        if (!(audioEl instanceof HTMLAudioElement)) return;
        if (audioEl.dataset.asiWired === "true") return;

        const ctx = this.resolveContext(audioEl);
        if (!ctx?.channelId || !ctx?.messageId) return;

        audioEl.dataset.asiWired = "true";
        audioEl.dataset.asiChannelId = String(ctx.channelId);
        audioEl.dataset.asiMessageId = String(ctx.messageId);

        audioEl.addEventListener("play", this._onAudioPlay, { passive: true });
        audioEl.addEventListener("timeupdate", this._onAudioProgress, { passive: true });
        audioEl.addEventListener("pause", this._onAudioStop, { passive: true });
        audioEl.addEventListener("ended", this._onAudioStop, { passive: true });
        audioEl.addEventListener("emptied", this._onAudioStop, { passive: true });

        this.log("Wired audio:", ctx);
    }

    _onAudioPlay(e) {
        const audioEl = e.currentTarget;
        const ctx = this.resolveContext(audioEl) || {
            channelId: audioEl?.dataset?.asiChannelId,
            messageId: audioEl?.dataset?.asiMessageId
        };
        if (!ctx?.channelId || !ctx?.messageId) return;

        audioEl.dataset.asiChannelId = String(ctx.channelId);
        audioEl.dataset.asiMessageId = String(ctx.messageId);

        const key = `${ctx.channelId}:${ctx.messageId}`;
        let state = this.messages.get(key);
        if (!state) {
            state = { channelId: ctx.channelId, messageId: ctx.messageId, applied: new Set() };
            this.messages.set(key, state);
        }

        clearTimeout(state.clearTimer);
        state.clearTimer = null;
        state.audio = audioEl;
        state.bar = this.settings.progressBar ? this.barEmojis() : [];
        state.filled = this.filledSegments(audioEl, state.bar.length);
        this.sync();
    }

    /** How many of the percentage marks playback has reached. */
    filledSegments(audioEl, total) {
        const { currentTime, duration } = audioEl;
        if (!Number.isFinite(duration) || duration <= 0) return 0;
        const percent = (currentTime / duration) * 100;
        return PROGRESS_PERCENTS.slice(0, total).filter((mark) => percent >= mark).length;
    }

    stateOwnedBy(audioEl) {
        const { asiChannelId, asiMessageId } = audioEl.dataset;
        const state = this.messages.get(`${asiChannelId}:${asiMessageId}`);
        return state?.audio === audioEl ? state : null;
    }

    _onAudioProgress(e) {
        const audioEl = e.currentTarget;
        const state = this.stateOwnedBy(audioEl);
        if (!state) return;

        const filled = this.filledSegments(audioEl, state.bar.length);
        if (filled === state.filled) return;

        state.filled = filled;
        this.sync();
    }

    _onAudioStop(e) {
        const state = this.stateOwnedBy(e.currentTarget);
        if (!state) return;
        // Reaching the end fires "pause" just before "ended"; "ended" handles it.
        if (e.type === "pause" && e.currentTarget.ended) return;

        state.audio = null;
        state.filled = e.type === "ended" ? state.bar.length : 0;
        this.sync();
    }

    scan() {
        document.querySelectorAll("audio").forEach(a => this.wireAudio(a));
    }

    _handleMutations(mutations) {
        for (const m of mutations) {
            for (const node of m.addedNodes) {
                if (!(node instanceof Element)) continue;

                if (node.tagName === "AUDIO") this.wireAudio(node);
                node.querySelectorAll?.("audio")?.forEach(a => this.wireAudio(a));
            }
        }
    }

    start() {
        this.loadSettings();
        const resolved = this.ensureReactionActions();

        this.scan();

        this.observer = new MutationObserver(this._handleMutations);
        this.observer.observe(document.body, { childList: true, subtree: true });

        BdApi.Logger.info(
            this.pluginName,
            `Started. Reaction API: ${resolved ? "resolved" : "NOT resolved"}`
        );
    }

    async stop() {
        this.log("Stopping...");

        if (this.observer) {
            this.observer.disconnect();
            this.observer = null;
        }

        // Best-effort: remove every reaction we added.
        for (const state of this.messages.values()) {
            clearTimeout(state.clearTimer);
            state.audio = null;
            state.filled = 0;
        }
        this.sync();

        // Unwire listeners we attached
        document.querySelectorAll("audio[data-asi-wired='true']").forEach(a => {
            a.removeEventListener("play", this._onAudioPlay);
            a.removeEventListener("timeupdate", this._onAudioProgress);
            a.removeEventListener("pause", this._onAudioStop);
            a.removeEventListener("ended", this._onAudioStop);
            a.removeEventListener("emptied", this._onAudioStop);

            delete a.dataset.asiWired;
            delete a.dataset.asiChannelId;
            delete a.dataset.asiMessageId;
        });
    }
};
/*@end@*/
