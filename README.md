# Smudge Club

A phone-first draw-and-guess game for you and your friends. 2 to 12 players per room.

## Try it on your own Wi-Fi

1. Install Node.js (the LTS version) from https://nodejs.org
2. Unzip this folder, open a terminal in it, and run:

       npm install
       npm start

3. The terminal prints two addresses. Open the "same Wi-Fi" one on each phone.
   If phones can't connect, allow Node through your computer's firewall.

To test alone, open http://localhost:3000 in two tabs.

On plain Wi-Fi addresses, phones block a few extras (share sheet, copying links,
keeping the screen awake). They work once the game is online over https.

## Put it online for free (Render)

1. Make a GitHub repository and upload everything inside this folder (not the folder itself, and not `node_modules`).
2. On https://render.com choose New > Web Service and pick that repository.
   Language: Node. Build command: `npm install`. Start command: `npm start`. Plan: Free.
3. Render gives you an https address. Open it, start a room, tap Invite friends.

Uploading changed files to GitHub later updates the game automatically.

The free plan sleeps after 15 quiet minutes, and the next visit takes about a minute to
wake it. Open the link just before you play. Rooms live in memory, so a restart ends them.

## Test mode (playing alone with bots)

Tap the Smudge Club title five times, or add `?test` to the address, then enter the PIN from `config.js`.
You get a private room with bots and a pink Test button. Test rooms can't be joined without the PIN,
and the tools don't work in normal rooms. Bots scribble at random; they don't draw the actual word.

## Changing things

| What | Where |
| --- | --- |
| Word lists (easy, medium, hard) | `words.js` |
| How fast difficulty adapts | `measure` and `adapt` in `server.js` |
| Test mode PIN | `config.js` |
| Points, timers, player limit | `server.js` (constants at the top, scoring in `guess` and `endTurn`) |
| Colours and brush sizes | `COLORS` and `SIZES` at the top of `public/client.js` |
| Look and layout | `public/style.css` |
