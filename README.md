# dsh-context-panel

[![npm version](https://img.shields.io/npm/v/dsh-context-panel)](https://www.npmjs.com/package/dsh-context-panel) [![license](https://img.shields.io/npm/l/dsh-context-panel)](https://github.com/aloscha-elk/dsh-context-panel/blob/main/LICENSE) [![tested on DSH](https://img.shields.io/badge/tested%20on%20DSH-0.3.0--rc.3-brightgreen)](https://github.com/deepseek-ai/deepseek-harness)

**A filled context window, explained.** A DSH plugin that replaces the composer's built-in context meter with a detailed breakdown panel: how much of the model's context window is left, and what is actually taking the space.

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

![Before and after: the built-in context popover and this plugin](https://raw.githubusercontent.com/aloscha-elk/dsh-context-panel/main/docs/before-after.png)

_Before: the built-in popover. After: the same context, broken down by type, with the model the window belongs to._

## What changes after installing

Clicking the `%` context meter under the message composer opens a panel with:

- **Filled share** — `Filled 25%` plus the used / total figures (`261K / 1M`).
- **A segmented bar** — system prompt, tool definitions, and the message share, split further into your messages, model replies, and tool work, with free headroom left over.
- **Per-row numbers** — tokens and percentage of the context window for each part.
- **Free space** — how much headroom remains before the window is full.

The panel is a single small popover; nothing else in the composer changes.

## Install

```bash
dsh plugin --profile web add dsh-context-panel
```

Desktop app: install it from **Settings → Plugins** (the plugin is a client-only bundle with no build step), then reopen the app if the meter does not appear immediately.

Requires a DeepSeek Harness build that ships `@deepseek-ai/dsh-token-meter` and the `conversation.composer.dock` slot (the standard Web and Desktop compositions do).

## How it works

The plugin registers one client-side entry in the composer dock and reads the client projections the shipped token meter already publishes:

| Projection | Used for |
|---|---|
| `contextPressure` | filled share, used / total figures, capacity |
| `contextBreakdown` | system prompt and tool-definition token shares |
| loaded Chat nodes | splitting the message share into your messages, model replies, and tool work |

The message split is an estimate: text length is used as a relative weight over the loaded session window and scaled to the metered used count, so the token rows and percentages agree with the headline. When the window is exceeded, the composition is clipped to the window and a note shows the overage. The panel says the split is estimated in its footnote.

### Which context window is shown

The window figure comes from the route that prepared the last model request (`request/context`), so it matches the capacity the adapter will enforce:

- The panel names the model the figures belong to. After switching models, the selected model gets its own window on its first request; until its first reply reports usage, the panel says the number still belongs to the previous model.
- A route can only report capacity it knows. Models described by the installed pi-ai catalog, or declared with `contextWindow` on a hand-declared route, report their real size. Everything else falls back to the route's `defaultContextWindow`, which defaults to **1,000,000** tokens — so a 1M reading on an undeclared custom route is a fallback, not a measurement.

To make a hand-declared route report real capacity, add `contextWindow` to its models:

```yaml
providers:
  lmstudio:
    models:
      - id: my-model
        contextWindow: 131072
```

For catalog-backed routes, `modelOverrides` corrects one catalog model and a `models` list replaces the route catalog; `defaultContextWindow` sets the fallback for models neither describes.

## Compatibility

- **Tested and working on DeepSeek Harness `0.3.0-rc.3` (Desktop)** — the current composer and its anchor-positioned built-in context popover. Last verified on 2026-12-22; earlier verified on `0.2.2-rc.5` and `0.2.2-rc.1`.
- Client-only plugin (`platform: web`): no host tools, no network calls, no telemetry, no filesystem access, no credentials.
- English and Russian dictionaries; other locales fall back to English.

## Known limitations

- The shipped context meter is composer chrome rather than a plugin slot, so this plugin draws its own meter in the same place and hides the built-in one with one scoped CSS rule. If a future DSH release moves or restructures the composer dock, the plugin may need a small update before the duplicate is suppressed again.
- The message-share split uses character length as a relative weight, not a provider tokenizer. The token-meter's `contextBreakdown` is itself heuristic and its raw values do not sum to provider-reported usage; the panel rebases its proportions onto the metered used count. A leading `~` on the used figure marks the token-meter's projected count (a provider sample plus its heuristic surface delta); without the tilde it is the provider-reported pressure alone. Display rounding may move a row by one unit.
- Compaction reserve and a "compact chat" action are intentionally out of scope.

## Development

```
index.js           host half (empty: the bundle only registers the client entry)
client.js          client bundle — component, styles, dictionaries, slot registration
cordis.patch.yml   inserts the plugin row
locale/            display metadata (title/description) for Plugin Manager
icon.svg           plugin icon
```

Install a local checkout with `dsh plugin --profile web add /absolute/path/to/repo` while iterating; the bundle is plain JavaScript and needs no build step.

Run `npm test` for the Node regression suite covering the view-model helpers.

## License

MIT — see [LICENSE](LICENSE).
