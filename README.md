# Saveria Nullbyte

A desktop-style companion with a procedurally animated 2D character. I wanted to see how much personality could come from a few responsive details. Saveria listens, blinks, looks toward the pointer, and animates her mouth as audio plays. Spring motion gives the hair and accessories a little follow-through.

![Saveria Nullbyte in offline mock mode with the transcript alongside the avatar](media/demo.png)

## Try it locally

Requires Node.js 24 or later. The mock demo uses bundled audio fixtures and needs no API key.

```powershell
npm run mock
```

Open [localhost:3001](http://localhost:3001) and type a message or try push-to-talk. Mock replies are scripted so you can test the avatar, transcript, and audio pipeline offline. SQLite memory stays on your machine in `data/`.

## How it works

- [`apps/web/public`](apps/web/public) contains the browser interface, puppet textures, and audio client.
- [`packages/rig`](packages/rig) handles spring motion, expressions, and audio-driven lip-sync.
- [`apps/server`](apps/server) serves the interface and relays audio and events over WebSocket. The Gemini Live integration is optional. This public copy was verified in mock mode.
- [`tests`](tests) cover mock replies, memory, springs, integrity states, and the performance director.

Run the automated checks with `npm test`.

The runtime avatar is assembled from project-specific generated character artwork. This is a prototype. Eye-layer alignment and live voice testing are still open.
