# Vinyl Player 🎵

A web app that turns your Spotify into a virtual vinyl record turntable. The currently playing track's album art spins as a vinyl disc, with full playback controls and your playlists in the sidebar.

![Vinyl Player](https://via.placeholder.com/800x450/080808/1DB954?text=Vinyl+Player)

## Features

- Spinning vinyl disc with album art cover
- Flip animation when switching tracks
- Play, pause, skip, and volume controls
- Tonearm that moves when playing/paused
- Left sidebar with all your Spotify playlists (click to play a random track)
- Queue row at the bottom showing upcoming tracks
- Focus mode — fullscreen vitrola view
- Active playlist highlighted in green

## Tech Stack

- React 18 + TypeScript
- Vite
- Tailwind CSS
- Spotify Web API (OAuth 2.0 PKCE — no backend needed)

## Running Locally

**Prerequisites:** Node.js 18+

1. Clone the repo
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a Spotify app at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard)
   - Add `http://localhost:5173` as a Redirect URI
4. Copy `.env.example` to `.env` and fill in your Client ID:
   ```bash
   cp .env.example .env
   ```
5. Start the dev server:
   ```bash
   npm run dev
   ```
6. Open [http://localhost:5173](http://localhost:5173)

## Deploying (Vercel)

1. Push this repo to GitHub
2. Import the project at [vercel.com](https://vercel.com)
3. Add the environment variable `VITE_SPOTIFY_CLIENT_ID` in Vercel's settings
4. Deploy — Vercel gives you a URL like `your-app.vercel.app`
5. Add that URL as a Redirect URI in your Spotify app settings

> **Note:** Spotify apps in development mode support up to 25 users. To allow anyone to log in, apply for [Extended Quota Mode](https://developer.spotify.com/documentation/web-api/concepts/quota-modes) in your Spotify Dashboard.

## Usage

1. Click **Logar com Spotify** and authorize the app
2. Open Spotify on any device (phone, desktop) and start playing something
3. The vinyl disc will reflect what's playing
4. Use the controls to play/pause, skip, or adjust volume
5. Click a playlist in the sidebar to start playing it
6. Click the expand icon (top right) for focus mode
