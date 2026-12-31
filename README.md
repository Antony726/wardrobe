# Wardrobe

Match the shirts and pants you already own. Shoes are optional. Photos stay in your browser: no account, no server, no upload.

- **Match**: every combination, best first. Filter by formal, casual or fabric, start from one shirt or pant, tap Surprise me, or tap Make your own to pick each piece.
- **Swipe**: one outfit at a time. Right to wear it today, left for not today, up to like it. Arrow keys work too.
- **Week**: plans outfits for the week without repeating a shirt. Set each weekday to formal, casual, any or off.
- **Closet**: add many photos at once, then label each one. Tap the cloth in the photo to correct its colour. Forgotten lists what has not been worn for 30 days.
- **Saved**: liked, self-made, tagged and hidden outfits, plus a timeline of what you wore and when. Likes, hides and wears also teach the app your taste.
- **Backup**: save a backup file every week. It is the only way to recover a lost wardrobe or move it to another device.

## Run it on a computer

    python -m http.server 8080

Then open http://localhost:8080. Opening `index.html` directly does not work. Run the matching tests with `npm test`.

## Host it

There is no build step. Push the folder to a GitHub repository, then choose Settings > Pages > Deploy from a branch. Keep the address the same afterwards: a new address starts with an empty wardrobe. Never commit your backup files.

Font: Archivo, SIL Open Font License (`fonts/OFL.txt`).
