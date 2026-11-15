/**
 * useCardRegistry.js
 *
 * Loads cards.json once at app start and provides fast lookup helpers.
 * cards.json lives at /assets/cards.json (served from public/assets/).
 */
import { useState, useEffect, useCallback } from 'react'

let _cache = null // module-level singleton

export function useCardRegistry() {
  const [registry, setRegistry] = useState(_cache)
  const [loading,  setLoading]  = useState(!_cache)
  const [error,    setError]    = useState(null)

  useEffect(() => {
    if (_cache) return
    fetch('/assets/cards.json')
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(data => {
        _cache = data
        setRegistry(data)
        setLoading(false)
      })
      .catch(err => {
        setError(err.message)
        setLoading(false)
      })
  }, [])

  /**
   * Look up a card by its camelCase ID across all sections.
   * Returns the card object or null.
   */
  const getCard = useCallback((id) => {
    if (!_cache) return null
    for (const section of Object.values(_cache)) {
      if (typeof section !== 'object' || section._meta) continue
      if (section[id]) return section[id]
    }
    return null
  }, [registry])

  /**
   * Return all cards for a given section key
   * e.g. 'charizardsCards', 'generalCards', 'itemCards', 'tokens'
   */
  const getSection = useCallback((sectionKey) => {
    if (!_cache) return {}
    return _cache[sectionKey] ?? {}
  }, [registry])

  /**
   * Return every card in a Pokémon's full deck
   * (their named cards + generalCards + itemCards combined).
   */
  const getDeck = useCallback((pokemonId) => {
    if (!_cache) return []
    const deckKey = `${pokemonId}sCards`  // e.g. 'charizardsCards'
    const specific = Object.values(_cache[deckKey] ?? {})
    const general  = Object.values(_cache.generalCards ?? {})
    const items    = Object.values(_cache.itemCards ?? {})
    return [...specific, ...general, ...items]
  }, [registry])

  return { registry, loading, error, getCard, getSection, getDeck }
}
