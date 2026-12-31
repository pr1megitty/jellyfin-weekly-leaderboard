# Weekly Leaderboard

A Jellyfin plugin that ranks users by how much they **actually watched** this week. A trophy button in the
header opens the board: a podium for the top 3, rows for #4 and #5, your own place and the gap to the next
rank, a live indicator and a countdown to the weekly reset.

## How watch time is counted

The server listens to the playback reports every client sends (about every 10 seconds, and on pause,
resume and stop). Between two reports it credits the **real time that passed**, checked against how far
the video moved:

| What happened | Counted |
|---|---|
| Normal playback | the real time |
| Paused | nothing |
| Buffering / stalled | only what actually played |
| Skipped ahead or back | only the real time, never the distance skipped |
| 2x speed | the real time (1 hour of content at 2x = 30 minutes) |
| App killed, no more reports | at most 60 seconds |
| Two streams by the same user at once | counted once |

Example: start a 2-hour movie, jump to 1:00:00, watch for a minute, stop: **1 minute** is counted.

Only videos (movies, episodes, music videos) count. Totals are saved in the plugin's data folder.
The board resets every week at midnight, server time, on the day you choose.

## Requirements

- Jellyfin **12.x** (web client)
- **File Transformation** plugin (the same one your other PR1ME plugins use)

## Install

1. In Jellyfin open **Dashboard > Plugins > Repositories**, click **+** and add:

   `https://raw.githubusercontent.com/pr1megitty/jellyfin-weekly-leaderboard/main/manifest.json`

2. Open the **Catalogue**, install **Weekly Leaderboard**, then restart Jellyfin.
3. Hard-refresh the web client (Ctrl+F5). The trophy appears in the header.

## Settings (Dashboard > Plugins > Weekly Leaderboard)

- **Week starts on** (default Monday)
- **Show who is watching right now** (green dot and count; titles are never shown)
- **Daily cap** in hours, to stop overnight autoplay from inflating totals (default: no cap)
- **Leave users out of the ranking**, for admin, test or shared accounts
- **Hide the leaderboard from chosen users**: they get no trophy button and no board, but are still ranked

## Where it shows

Anything that loads the Jellyfin web UI from the server: browsers, the official Jellyfin iOS and Android
apps, and the Jellyfin desktop app. Native apps (Android TV, Swiftfin, Roku) cannot show the board, but
what is watched on them still counts.

## Releasing

Run the **Build & Release** workflow in the Actions tab with a new version number. It runs the tests,
builds the plugin, creates the release and updates `manifest.json`.
