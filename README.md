# AudioSpeakerIndicator

A [BetterDiscord](https://betterdiscord.app) plugin that reacts to an audio or voice message while you
play it: a 🔊 reaction, plus percentage marks built from custom emoji reactions.

```
start     🔊 :number_1:
halfway   🔊 :number_1: :number_25: :number_50:
finished  :number_1: :number_25: :number_50: :number_75: :number_100:  (held 1 s, then all removed)
paused    (all removed)
```

The `number_*` emojis must be custom emojis you can react with in that channel (using them outside
their own server needs Nitro).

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
| `progressBar` | on | Turn the marks off to keep only the single reaction. |
| `progressEmojis` | `:number_1: :number_25: :number_50: :number_75: :number_100:` | Marks for 1, 25, 50, 75 and 100 percent. |
| `debugMode` | off | Extra console logging. |

## Limits

- **One request per reaction.** Every add and removal is sent one at a time with a 250 ms gap, so
  short clips lag.
- **Emojis must be distinct.** Duplicates and the speaker emoji are dropped, which shifts the later marks.
- **Pause clears everything.** Finishing removes the speaker, shows all marks for a second, then removes them.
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

The progress logic was checked with a Node test against stubbed Discord APIs. That does **not**
prove behaviour in live Discord, and version 5.3.0 has not been verified there.

Not affiliated with Discord or BetterDiscord.

## License

[MIT](LICENSE)
