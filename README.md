# me-pi-roam

My [Pi Roam](https://pi.dev) plugins.

- [autocompact](plugins/autocompact): compacts 1M-token models at a percentage you choose (40% by default)
- [ttm](plugins/ttm): merges reviewed, green pull requests after you approve them in the Inbox

## Install

Plugins → Add plugin:

```
git:github.com/agmxyz/me-pi-roam
```

## Develop

Needs Node 26.15.1+ and Chrome.

```sh
npm install --ignore-scripts
npm run check
npm test
```

To run local edits, add your clone's folder as the plugin source and press Apply.
