# AudioSpeakerIndicator

A [BetterDiscord](https://betterdiscord.app) plugin that reacts to an audio or voice message while you
play it: a 🔊 reaction, plus a progress bar built from emoji reactions.

```
start    🔊 🟥
halfway  🔊 🟥 🟧 🟨
end      🔊 🟥 🟧 🟨 🟩 🟦 🟪
paused   (all removed)
```

These are real reactions, so **everyone who can see the message sees them**.

## Install

Requires desktop Discord with BetterDiscord, and permission to add reactions in the channel.

**Copy:** put `AudioSpeakerIndicator.plugin.js` in your BetterDiscord plugins folder.

| OS | Plugins folder |
|---|---|
| Linux | `~/.config/BetterDiscord/plugins/` |
| Windows | `%APPDATA%\BetterDiscord\plugins\` |
| macOS | `~/Library/Application Support/BetterDiscord/plugins/` |

**Symlink (Linux/macOS),** so that a `git pull` or local edit is what BetterDiscord loads. From the
cloned repository, on Linux:

```bash
ln -sfn "$PWD/AudioSpeakerIndicator.plugin.js" ~/.config/BetterDiscord/plugins/
```

On macOS use the folder from the table. This replaces an existing copy of the plugin.

Then enable **AudioSpeakerIndicator** in User Settings → Plugins.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `reactionEmoji` | `🔊` | Shown while a clip plays. Unicode, `<:name:id>` or `<a:name:id>`. |
| `progressBar` | on | Turn the bar off to keep only the single reaction. |
| `progressEmojis` | `🟥 🟧 🟨 🟩 🟦 🟪` | Space-separated segments, in fill order. |
| `debugMode` | off | Extra console logging. |

## Limits

- **One request per segment.** Every add and every removal is its own request, sent one at a time with
  a 350 ms gap. A full play with the default bar is 7 adds and 7 removals. On short clips the bar lags
  and may never fill.
- **Emojis must be distinct.** Discord allows one of each emoji per account per message, so duplicates
  (and the speaker emoji) are dropped from the bar. At most 19 segments are used.
- **Pause and end clear everything.** Resuming rebuilds the bar up to the current position.
- A clip that reports no duration gets only the speaker reaction.
- Cleanup is best-effort: if Discord quits mid-play or a removal fails, reactions stay until you remove
  them.
- The plugin finds Discord's internal reaction functions by their source code, so a Discord update can
  break it.

## Terms of Service risk

This plugin automates reactions from **your user account** through a client modification. Discord's
[Terms of Service](https://discord.com/terms) prohibit client mods and user-account automation, so your
account could be actioned. Use at your own risk.

## Status

The progress bar logic was checked with a Node test against stubbed Discord APIs. That does **not**
prove behaviour in live Discord, and version 5.2.0 has not been verified there.

Not affiliated with Discord or BetterDiscord.

## License

[MIT](LICENSE)
