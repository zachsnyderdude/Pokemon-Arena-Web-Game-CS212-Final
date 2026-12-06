/**
 * useDeckPreloader.js
 *
 * During the SETUP phase, preloads every WebP image in the active player's
 * deck into the browser cache using hidden <link rel="preload"> tags.
 * Also preloads mat, dial, and token images for the chosen Pokémon.
 *
 * Usage:
 *   useDeckPreloader(pokemonId, phase)
 *
 * @param {string} pokemonId - 'charizard' | 'gengar' | 'pikachu' | 'umbreon'
 * @param {string} phase     - current game phase (preloads only run during 'SETUP')
 */
import { useEffect, useRef } from 'react'
import { useCardRegistry } from './useCardRegistry'

export function useDeckPreloader(pokemonId, phase) {
  const { getDeck, getSection, loading } = useCardRegistry()
  const injectedRef = useRef([])

  useEffect(() => {
    // Only run during SETUP phase and once the registry is ready
    if (phase !== 'SETUP' || loading || !pokemonId) return

    // Collect image paths: deck cards
    const deckCards = getDeck(pokemonId)
    const paths = deckCards.map(c => c.imagePath).filter(Boolean)

    // Pokémon-specific mat & dials
    const name = pokemonId.toLowerCase()
    paths.push(`/assets/optimized/mats/${name}sMat.webp`)
    paths.push(`/assets/optimized/dials/${name}sApDial.webp`)
    paths.push(`/assets/optimized/dials/${name}sEpDial.webp`)

    // All token images (small — cheap to preload)
    const tokens = getSection('tokens')
    for (const token of Object.values(tokens)) {
      if (token.imagePath) paths.push(token.imagePath)
    }

    // Background
    paths.push('/assets/optimized/background/background.webp')
    paths.push('/assets/optimized/promptImage/pikachuInPokeball.webp')
    paths.push('/assets/optimized/startScreen/pokemonStartScreen.webp')
    paths.push('/assets/optimized/startScreen/startSelection.webp')
    paths.push('/assets/optimized/startScreen/pokemonArenaTitle.webp')
    for (const id of ['charizard', 'gengar', 'pikachu', 'umbreon']) paths.push(`/assets/optimized/pokemonSelectionScreen/${id}.webp`)

    // Inject <link rel="preload"> for each path not already injected
    const existing = new Set(injectedRef.current)
    const head = document.head

    for (const src of paths) {
      if (existing.has(src)) continue
      const link = document.createElement('link')
      link.rel = 'preload'
      link.as  = 'image'
      link.href = src
      link.type = 'image/webp'
      head.appendChild(link)
      existing.add(src)
    }

    injectedRef.current = Array.from(existing)

    // Cleanup when pokemonId or phase changes
    return () => {
      // We intentionally do NOT remove the preloaded links — once preloaded
      // the browser keeps them in cache for the game session.
    }
  }, [pokemonId, phase, loading])
}
