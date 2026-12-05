// "Lose My Mind" through Spotify's own embed player: Spotify streams the song, so no audio is hosted here.
// Nothing loads from Spotify until the visitor opens the player (no third-party requests on page load).
// Signed-in Spotify listeners hear the full track; everyone else gets Spotify's 30-second preview.
import { useSyncExternalStore } from 'react'

const TRACK = '02BcXEH1zJYbXSabPtNlKf' // Lose My Mind (feat. Doja Cat), Don Toliver · F1 The Album
const SRC = `https://open.spotify.com/embed/track/${TRACK}?utm_source=generator&theme=0`

let open = false
const listeners = new Set<() => void>()
const sub = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const setOpen = (v: boolean) => {
  open = v
  listeners.forEach((fn) => fn())
}
const useOpen = () => useSyncExternalStore(sub, () => open)

/** The HUD button that shows or hides the player. */
export function MusicButton() {
  const isOpen = useOpen()
  return (
    <button
      className="gp-btn small"
      onClick={() => setOpen(!isOpen)}
      aria-pressed={isOpen}
      aria-label={isOpen ? 'Hide the music player' : 'Play Lose My Mind on Spotify'}
    >
      ♫ Music
    </button>
  )
}

/** The Spotify player, above the HUD buttons. Closing it removes the iframe, which stops the song. */
export function MusicPlayer() {
  const isOpen = useOpen()
  if (!isOpen) return null
  return (
    <div className="mc-music">
      <iframe
        title="Lose My Mind by Don Toliver and Doja Cat on Spotify"
        src={SRC}
        width="100%"
        height="80"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        loading="lazy"
      />
      <button className="mc-music-close" onClick={() => setOpen(false)} aria-label="Close the music player">
        ✕
      </button>
    </div>
  )
}
