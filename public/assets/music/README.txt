Battle music
============

Put the battle songs in this folder (.mp3, .ogg, .m4a, .wav, .webm or .opus).

- Every audio file here is played automatically once a battle starts, in a shuffled order that
  loops forever, with a 4-second crossfade between songs.
- The file name is shown as the song title in the left panel ("Battle-Theme_Gym.mp3" shows as
  "Battle Theme Gym").
- Adding or removing a file: the dev server (npm run dev) picks it up by itself; for Render, commit
  the files and push (they are listed when the client is built).
- Keep each file reasonably small (a 128-192 kbps MP3 is plenty) so the game loads quickly.
- Only use music you have the right to use, especially if the game is public.
