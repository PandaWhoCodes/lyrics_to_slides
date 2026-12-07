import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  Globe,
  FileText,
  X,
  Sparkles,
  Zap,
} from 'lucide-react'

// Components
import { Button } from './components/ui/Button'
import { Card, CardHeader, CardTitle, CardContent } from './components/ui/Card'
import { Input, Textarea } from './components/ui/Input'
import { Badge } from './components/ui/Badge'
import { ProgressSteps } from './components/ui/ProgressSteps'
import { FadeIn } from './components/animations/FadeIn'
import { StaggeredList, StaggeredItem } from './components/animations/StaggeredList'
import { PageTransition } from './components/animations/PageTransition'
import { AnimatedModal } from './components/animations/AnimatedModal'
import { LoadingOverlay } from './components/animations/LoadingSpinner'
import { SlidePreview } from './components/SlidePreview'
import { SlideStudio } from './components/SlideStudio'

const christianLoadingMessages = [
  "Tuning the heavenly harps...",
  "Gathering lyrics from the choir loft...",
  "Checking the hymnal...",
  "Consulting the worship team...",
  "Warming up the sanctuary keys...",
  "Formatting verses for the big screen...",
  "Tuning the strings of praise...",
  "Harmonizing the setlist...",
  "Unrolling the lyric scrolls...",
  "Testing the worship microphones...",
  "Arranging clean 16:9 slides...",
  "Syncing with your saved library...",
]

function RotatingStamp() {
  return (
    <div
      className="relative w-28 h-28 rounded-full bg-[#fc5702] border-2 border-[#252122] brutal-shadow-sm flex items-center justify-center select-none pointer-events-none"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 120 120"
        className="w-full h-full animate-stamp-spin"
      >
        <defs>
          <path
            id="stampCircle"
            d="M 60, 60 m -42, 0 a 42,42 0 1,1 84,0 a 42,42 0 1,1 -84,0"
          />
        </defs>
        <text
          fill="#252122"
          fontSize="10.5"
          fontWeight="800"
          letterSpacing="2.2"
          className="font-body uppercase"
        >
          <textPath href="#stampCircle" startOffset="0%">
            WORSHIP SLIDES • FAST &amp; CLEAN •
          </textPath>
        </text>
      </svg>
      <span className="absolute w-5 h-5 rounded-full bg-[#252122]" />
    </div>
  )
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function App() {
  const [songs, setSongs] = useState([''])
  const [currentStep, setCurrentStep] = useState('input')
  const [searchResults, setSearchResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadingMessage, setLoadingMessage] = useState('')
  const [error, setError] = useState('')
  const [successToast, setSuccessToast] = useState('')
  const [currentSongIndex, setCurrentSongIndex] = useState(0)
  const [validSongs, setValidSongs] = useState([])
  const [selectedUrls, setSelectedUrls] = useState([])
  const [extractedSongs, setExtractedSongs] = useState([])
  const [songSearchHistory, setSongSearchHistory] = useState({})
  const [reselectingSongName, setReselectingSongName] = useState('')
  const [manualInputSongName, setManualInputSongName] = useState('')
  const [manualLyricsText, setManualLyricsText] = useState('')
  const [showManualInput, setShowManualInput] = useState(false)
  const [preloadedLyrics, setPreloadedLyrics] = useState({})
  const [preloadingUrls, setPreloadingUrls] = useState(new Set())
  const [previewSong, setPreviewSong] = useState(null)
  const [previewStartIndex, setPreviewStartIndex] = useState(0)
  const [saveStates, setSaveStates] = useState({})
  const [libraryCandidates, setLibraryCandidates] = useState({})

  const inputRefs = useRef([])

  useEffect(() => {
    if (loading) {
      const initialMessage =
        christianLoadingMessages[Math.floor(Math.random() * christianLoadingMessages.length)]
      setLoadingMessage(initialMessage)

      const interval = setInterval(() => {
        const randomMessage =
          christianLoadingMessages[Math.floor(Math.random() * christianLoadingMessages.length)]
        setLoadingMessage(randomMessage)
      }, 2200)

      return () => clearInterval(interval)
    }
  }, [loading])

  useEffect(() => {
    if (!successToast) return
    const timer = setTimeout(() => setSuccessToast(''), 5000)
    return () => clearTimeout(timer)
  }, [successToast])

  const filledSongCount = songs.filter((s) => s.trim() !== '').length

  const handleSongChange = (index, value) => {
    const newSongs = [...songs]
    newSongs[index] = value
    if (index === newSongs.length - 1 && value.trim() !== '') {
      newSongs.push('')
    }
    setSongs(newSongs)
  }

  const handleRemoveSongRow = (index) => {
    if (songs.length <= 1) {
      setSongs([''])
      return
    }
    const next = songs.filter((_, i) => i !== index)
    if (next.length === 0 || next[next.length - 1].trim() !== '') {
      next.push('')
    }
    setSongs(next)
  }

  // Postel's Law: pasting a multi-line setlist splits cleanly into separate song rows
  const handleSongPaste = (index, e) => {
    const pasted = e.clipboardData.getData('text')
    if (!pasted || !pasted.includes('\n')) return

    const lines = pasted
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:\d+[.)]\s*|[-•*]\s*)/, '').trim())
      .filter(Boolean)

    if (lines.length <= 1) return
    e.preventDefault()

    const before = songs.slice(0, index)
    const after = songs.slice(index + 1).filter((s) => s.trim() !== '')
    setSongs([...before, ...lines, ...after, ''])
  }

  const handleKeyDown = (index, e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      if (!loading && songs.some((s) => s.trim() !== '')) {
        handleSearch()
      }
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      const nextInput = inputRefs.current[index + 1]
      if (nextInput) {
        nextInput.focus()
      }
    }
  }

  const handleSearch = async () => {
    const filteredSongs = songs.filter((song) => song.trim() !== '')

    if (filteredSongs.length === 0) {
      setError('Please enter at least one song name')
      return
    }

    setError('')
    setSuccessToast('')
    setLoading(true)
    setCurrentSongIndex(0)
    setSelectedUrls([])
    setExtractedSongs([])
    setPreloadedLyrics({})
    setPreloadingUrls(new Set())
    setSaveStates({})
    setLibraryCandidates({})
    setLoadingMessage('Checking your saved library...')

    try {
      let autoHits = []
      let candidates = {}
      try {
        const cacheResp = await axios.post('/api/cache/check-batch', {
          song_names: filteredSongs,
        })
        autoHits = cacheResp.data?.auto_hits || []
        candidates = cacheResp.data?.candidates || {}
      } catch (e) {
        console.log('cache check failed (continuing):', e)
      }

      setLibraryCandidates(candidates)

      const cachedNames = new Set(autoHits.map((c) => c.song_name))
      const cachedExtracted = autoHits.map((c) => ({
        success: true,
        title: c.title,
        artist: c.artist,
        lyrics: c.lyrics,
        songName: c.song_name,
        originalUrl: c.source_url || 'cached',
        fromCache: true,
        cachedId: c.id,
      }))
      const cachedSelections = autoHits.map((c) => ({
        song: c.song_name,
        url: 'cached',
      }))

      const remaining = filteredSongs.filter((s) => !cachedNames.has(s))

      if (remaining.length === 0) {
        setExtractedSongs(cachedExtracted)
        setSelectedUrls(cachedSelections)
        setValidSongs(filteredSongs)
        setCurrentStep('review')
        return
      }

      setLoadingMessage(
        autoHits.length > 0
          ? `${autoHits.length} from library, searching ${remaining.length} more...`
          : `Searching for ${remaining.length} song${remaining.length > 1 ? 's' : ''}...`
      )

      const response = await axios.post('/api/search-batch', {
        song_names: remaining,
      })

      const newHistory = {}
      response.data.forEach((songResult) => {
        newHistory[songResult.song_name] = songResult.results
      })
      setSongSearchHistory(newHistory)

      setExtractedSongs(cachedExtracted)
      setSelectedUrls(cachedSelections)
      setValidSongs(remaining)
      setSearchResults(response.data[0].results)
      setCurrentStep('select')
    } catch (err) {
      setError(err.response?.data?.detail || 'Error searching for songs')
    } finally {
      setLoading(false)
    }
  }

  const preloadLyrics = async (url, songName) => {
    if (preloadedLyrics[url] || preloadingUrls.has(url)) {
      return
    }

    setPreloadingUrls((prev) => new Set([...prev, url]))

    try {
      const response = await axios.post('/api/extract-lyrics', {
        urls: [url],
      })

      if (response.data && response.data[0]) {
        setPreloadedLyrics((prev) => ({
          ...prev,
          [url]: {
            ...response.data[0],
            songName: songName,
            originalUrl: url,
          },
        }))
      }
    } catch (err) {
      console.log('Preload failed for:', url, err)
    } finally {
      setPreloadingUrls((prev) => {
        const newSet = new Set(prev)
        newSet.delete(url)
        return newSet
      })
    }
  }

  const handleSelectLibraryCandidate = async (candidate) => {
    const currentSong = validSongs[currentSongIndex]
    const entry = {
      success: true,
      title: candidate.title,
      artist: candidate.artist,
      lyrics: candidate.lyrics,
      songName: currentSong,
      originalUrl: candidate.source_url || 'cached',
      fromCache: true,
      cachedId: candidate.id,
    }

    const updatedExtracted = [
      ...extractedSongs.filter((s) => s.songName !== currentSong),
      entry,
    ]
    const newSelectedUrls = [
      ...selectedUrls.filter((s) => s.song !== currentSong),
      { song: currentSong, url: 'cached' },
    ]

    setExtractedSongs(updatedExtracted)
    setSelectedUrls(newSelectedUrls)

    axios.post(`/api/cache/${candidate.id}/use`).catch(() => {})

    const nextIndex = currentSongIndex + 1
    if (nextIndex < validSongs.length) {
      setCurrentSongIndex(nextIndex)
      setSearchResults(songSearchHistory[validSongs[nextIndex]] || [])
      setCurrentStep('select')
    } else {
      await validateLyricsWithPreloaded(newSelectedUrls, updatedExtracted)
    }
  }

  const handleSelectResult = async (url) => {
    const currentSong = validSongs[currentSongIndex]
    const newSelectedUrls = [...selectedUrls, { song: currentSong, url }]
    setSelectedUrls(newSelectedUrls)

    const nextIndex = currentSongIndex + 1

    if (nextIndex < validSongs.length) {
      preloadLyrics(url, currentSong)
      setCurrentSongIndex(nextIndex)
      setSearchResults(songSearchHistory[validSongs[nextIndex]])
      setCurrentStep('select')
    } else {
      await validateLyricsWithPreloaded(newSelectedUrls)
    }
  }

  const handleReselect = (songName) => {
    setError('')
    const searchHistory = songSearchHistory[songName]
    if (searchHistory) {
      setSearchResults(searchHistory)
      setReselectingSongName(songName)
      setCurrentStep('reselect')
      setCurrentSongIndex(validSongs.indexOf(songName))
    }
  }

  const handleRemoveSong = (songName) => {
    setExtractedSongs(extractedSongs.filter((s) => s.songName !== songName))
    setSelectedUrls(selectedUrls.filter((s) => s.song !== songName))
  }

  const handleManualInput = (songName) => {
    setManualInputSongName(songName)
    setManualLyricsText('')
    setShowManualInput(true)
  }

  const handleSubmitManualLyrics = async () => {
    if (!manualLyricsText.trim()) {
      setError('Please enter lyrics')
      return
    }

    setLoading(true)
    setError('')

    try {
      const response = await axios.post('/api/manual-lyrics', {
        title: manualInputSongName,
        lyrics: manualLyricsText,
        clean_formatting: true,
      })

      if (response.data.success) {
        const existingIndex = extractedSongs.findIndex((s) => s.songName === manualInputSongName)

        const manualEntry = {
          success: true,
          title: response.data.title,
          lyrics: response.data.lyrics,
          songName: manualInputSongName,
          originalUrl: 'manual-input',
          url: 'manual-input',
        }

        if (existingIndex >= 0) {
          const updatedSongs = [...extractedSongs]
          updatedSongs[existingIndex] = manualEntry
          setExtractedSongs(updatedSongs)
        } else {
          setExtractedSongs([...extractedSongs, manualEntry])
        }

        const urlIndex = selectedUrls.findIndex((s) => s.song === manualInputSongName)
        let nextSelectedUrls
        if (urlIndex >= 0) {
          nextSelectedUrls = [...selectedUrls]
          nextSelectedUrls[urlIndex] = { song: manualInputSongName, url: 'manual-input' }
        } else {
          nextSelectedUrls = [...selectedUrls, { song: manualInputSongName, url: 'manual-input' }]
        }
        setSelectedUrls(nextSelectedUrls)

        setShowManualInput(false)
        setManualInputSongName('')
        setManualLyricsText('')
        setError('')

        if (currentStep === 'select') {
          if (currentSongIndex < validSongs.length - 1) {
            const nextIndex = currentSongIndex + 1
            setCurrentSongIndex(nextIndex)
            if (songSearchHistory[validSongs[nextIndex]]) {
              setSearchResults(songSearchHistory[validSongs[nextIndex]])
            }
          } else {
            const songsWithUrls = nextSelectedUrls.filter((s) => s.url !== 'manual-input')
            if (songsWithUrls.length > 0) {
              await validateLyrics(songsWithUrls)
            } else {
              setCurrentStep('review')
            }
          }
        }
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Error processing manual lyrics')
    } finally {
      setLoading(false)
    }
  }

  const handleSearchAllSites = async (songName) => {
    setLoading(true)
    setError('')
    setLoadingMessage(`Searching all sites for "${songName}"...`)

    try {
      const response = await axios.post('/api/search-all', {
        song_name: songName,
      })

      if (response.data && response.data.length > 0) {
        setSearchResults(response.data)
        setSongSearchHistory((prev) => ({
          ...prev,
          [songName]: response.data,
        }))
      } else {
        setError('No additional results found. Try entering lyrics manually.')
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Error searching all sites')
    } finally {
      setLoading(false)
    }
  }

  const handleReselectResult = async (url) => {
    const songName = reselectingSongName || validSongs[currentSongIndex]
    if (loading) return

    setLoading(true)
    setError('')

    try {
      const response = await axios.post('/api/extract-lyrics', {
        urls: [url],
      })

      const existingUrlIndex = selectedUrls.findIndex((s) => s.song === songName)
      let updatedUrls
      if (existingUrlIndex >= 0) {
        updatedUrls = [...selectedUrls]
        updatedUrls[existingUrlIndex] = { song: songName, url }
      } else {
        updatedUrls = [...selectedUrls, { song: songName, url }]
      }
      setSelectedUrls(updatedUrls)

      const existingExtractedIndex = extractedSongs.findIndex((s) => s.songName === songName)
      let updatedExtracted
      if (existingExtractedIndex >= 0) {
        updatedExtracted = [...extractedSongs]
        updatedExtracted[existingExtractedIndex] = {
          ...response.data[0],
          songName: songName,
          originalUrl: url,
        }
      } else {
        updatedExtracted = [
          ...extractedSongs,
          {
            ...response.data[0],
            songName: songName,
            originalUrl: url,
          },
        ]
      }

      setExtractedSongs(updatedExtracted)
      setReselectingSongName('')
      setError('')
      setCurrentStep('review')
    } catch (err) {
      setError(err.response?.data?.detail || 'Error validating lyrics')
    } finally {
      setLoading(false)
    }
  }

  const validateLyrics = async (songUrls) => {
    setLoading(true)
    setError('')

    try {
      const response = await axios.post('/api/extract-lyrics', {
        urls: songUrls.map((s) => s.url),
      })

      const results = response.data.map((result, index) => ({
        ...result,
        songName: songUrls[index].song,
        originalUrl: songUrls[index].url,
      }))

      setExtractedSongs(results)
      setCurrentStep('review')
    } catch (err) {
      setError(err.response?.data?.detail || 'Error validating lyrics')
    } finally {
      setLoading(false)
    }
  }

  const validateLyricsWithPreloaded = async (songUrls, existingSongsOverride = null) => {
    setLoading(true)
    setError('')
    setLoadingMessage('Finalizing lyrics extraction...')

    const currentExtracted = existingSongsOverride || extractedSongs

    try {
      const results = []
      const urlsToFetch = []
      const urlsToFetchIndices = []

      songUrls.forEach((item, index) => {
        const existing = currentExtracted.find((s) => s.songName === item.song && s.success)
        if (item.url === 'manual-input' || item.url === 'cached' || existing?.fromCache) {
          if (existing) {
            results[index] = existing
          }
        } else if (preloadedLyrics[item.url]) {
          results[index] = preloadedLyrics[item.url]
        } else {
          urlsToFetch.push(item.url)
          urlsToFetchIndices.push({ index, song: item.song, url: item.url })
        }
      })

      if (urlsToFetch.length > 0) {
        setLoadingMessage(
          `Extracting ${urlsToFetch.length} remaining song${urlsToFetch.length > 1 ? 's' : ''}...`
        )

        const response = await axios.post('/api/extract-lyrics', {
          urls: urlsToFetch,
        })

        response.data.forEach((result, fetchIndex) => {
          const { index, song, url } = urlsToFetchIndices[fetchIndex]
          results[index] = {
            ...result,
            songName: song,
            originalUrl: url,
          }
        })
      }

      const finalResults = results.filter((r) => r !== undefined)
      setExtractedSongs(finalResults)
      setCurrentStep('review')
      setPreloadedLyrics({})
    } catch (err) {
      setError(err.response?.data?.detail || 'Error validating lyrics')
    } finally {
      setLoading(false)
    }
  }

  const saveSongToCache = async (song, { markSaved = false } = {}) => {
    if (!song?.success || !song?.lyrics) return
    const songName = song.songName || song.title
    try {
      if (markSaved) {
        setSaveStates((prev) => ({ ...prev, [songName]: 'saving' }))
      }
      await axios.post('/api/cache/save', {
        song_name: songName,
        title: song.title,
        lyrics: song.lyrics,
        artist: song.artist || null,
        song_id: song.cachedId || null,
        source_url:
          song.originalUrl && song.originalUrl !== 'cached' && song.originalUrl !== 'studio'
            ? song.originalUrl
            : null,
      })
      if (markSaved) {
        setSaveStates((prev) => ({ ...prev, [songName]: 'saved' }))
      }
    } catch (e) {
      console.log('cache save failed for', songName, e)
      if (markSaved) {
        setSaveStates((prev) => ({ ...prev, [songName]: 'idle' }))
      }
    }
  }

  const handleSaveFromPreview = async () => {
    if (!previewSong) return
    await saveSongToCache(previewSong, { markSaved: true })
  }

  const handlePreviewLyricsChange = (newLyrics) => {
    if (!previewSong) return
    const updated = { ...previewSong, lyrics: newLyrics }
    setPreviewSong(updated)
    setExtractedSongs((prev) =>
      prev.map((s) => (s.songName === previewSong.songName ? { ...s, lyrics: newLyrics } : s))
    )
    setSaveStates((prev) => ({ ...prev, [previewSong.songName]: 'idle' }))
  }

  const handleGenerate = async (customSongs = null) => {
    setLoading(true)
    setError('')

    const successfulSongs = (customSongs || extractedSongs).filter((s) => s.success)

    if (successfulSongs.length === 0) {
      setError('No valid songs to generate presentation')
      setLoading(false)
      return
    }

    try {
      const response = await axios.post(
        '/api/generate',
        {
          urls: successfulSongs.map((s) => s.originalUrl || 'studio'),
          validated_songs: successfulSongs.map((s) => ({
            title: s.title,
            lyrics: s.lyrics,
          })),
        },
        {
          responseType: 'blob',
        }
      )

      const url = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', 'lyrics_presentation.pptx')
      document.body.appendChild(link)
      link.click()
      link.remove()

      await Promise.allSettled(successfulSongs.map((song) => saveSongToCache(song)))

      setSongs([''])
      setCurrentStep('input')
      setSearchResults([])
      setSelectedUrls([])
      setValidSongs([])
      setCurrentSongIndex(0)
      setExtractedSongs([])
      setSongSearchHistory({})
      setLibraryCandidates({})
      setPreloadedLyrics({})
      setPreloadingUrls(new Set())
      setSuccessToast(
        `Downloaded ${successfulSongs.length} song${successfulSongs.length > 1 ? 's' : ''} as PPTX & saved to your library.`
      )
    } catch (err) {
      setError(err.response?.data?.detail || 'Error generating presentation')
    } finally {
      setLoading(false)
    }
  }

  const activeSongName =
    currentStep === 'reselect'
      ? reselectingSongName || validSongs[currentSongIndex]
      : validSongs[currentSongIndex]
  const currentCandidates = libraryCandidates[validSongs[currentSongIndex]] || []
  const selectProgressPct =
    validSongs.length > 0 ? Math.round(((currentSongIndex + 1) / validSongs.length) * 100) : 0

  return (
    <div className="min-h-screen w-full bg-[#f4f0ec] text-[#252122] flex flex-col">
      {/* Loading Overlay */}
      <AnimatePresence>{loading && <LoadingOverlay message={loadingMessage} />}</AnimatePresence>

      {/* Full-screen Slide Studio */}
      {currentStep === 'review' && (
        <SlideStudio
          songs={extractedSongs}
          loading={loading}
          onDownload={(groupedSongs) => handleGenerate(groupedSongs)}
          onBack={() => {
            if (validSongs.length > 0) {
              const firstName = validSongs[0]
              setCurrentSongIndex(0)
              setSearchResults(songSearchHistory[firstName] || [])
              setCurrentStep('select')
            } else {
              setCurrentStep('input')
            }
          }}
          onReselect={handleReselect}
          onManualInput={handleManualInput}
          onRemove={handleRemoveSong}
        />
      )}

      {/* Main Layout (Input / Select / Reselect) */}
      {currentStep !== 'review' && (
        <>
          {/* Top Brand Bar */}
          <header className="w-full border-b border-[#d8cec6] bg-[#f4f0ec]/90 backdrop-blur-sm sticky top-0 z-20">
            <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  if (currentStep !== 'input' && !loading) {
                    setError('')
                    setCurrentStep('input')
                  }
                }}
                className="font-display text-2xl tracking-wide text-[#252122] hover:text-[#fc5702] transition-colors cursor-pointer"
              >
                LYRICS TO SLIDES
              </button>

              <div className="flex items-center gap-3">
                <span className="hidden sm:inline-flex items-center gap-1.5 font-ui text-xs font-semibold uppercase tracking-wider text-[#6e686a]">
                  <Zap size={13} className="text-[#fc5702]" />
                  16:9 Worship PPTX
                </span>
                {currentStep === 'input' && filledSongCount > 0 && (
                  <Button size="sm" onClick={handleSearch} disabled={loading}>
                    Build {filledSongCount}
                    <ArrowRight size={14} className="arrow-nudge" />
                  </Button>
                )}
              </div>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 w-full max-w-4xl mx-auto px-5 sm:px-8 py-10 sm:py-14">
            {/* Success Toast (Peak-End Rule) */}
            <AnimatePresence>
              {successToast && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="mb-8 px-5 py-3.5 rounded-2xl bg-[#25d572] border-2 border-[#252122] brutal-shadow-sm flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 text-sm font-bold text-[#252122]">
                    <CheckCircle2 size={18} strokeWidth={2.5} />
                    <span>{successToast}</span>
                  </div>
                  <button
                    onClick={() => setSuccessToast('')}
                    aria-label="Dismiss message"
                    className="p-1 rounded-full hover:bg-[#252122]/10 transition-colors cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Progress Steps (Select / Reselect) */}
            {currentStep !== 'input' && <ProgressSteps currentStep={currentStep} />}

            {/* Error Banner */}
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="mb-6 p-4 bg-[#fc5702]/12 border-2 border-[#fc5702] rounded-2xl flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="text-[#fc5702] flex-shrink-0 mt-0.5" size={18} />
                    <p className="text-[#252122] text-sm font-semibold">{error}</p>
                  </div>
                  <button
                    onClick={() => setError('')}
                    aria-label="Dismiss error"
                    className="text-[#252122]/60 hover:text-[#252122] cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <PageTransition pageKey={currentStep}>
              {/* ==================== INPUT STEP ==================== */}
              {currentStep === 'input' && (
                <div className="relative">
                  {/* Editorial Hero */}
                  <div className="relative text-center mb-10 sm:mb-12">
                    {/* Tilted Sky-Blue Sticker */}
                    <div className="inline-block mb-3 -rotate-2 animate-sticker-wipe">
                      <span className="inline-block px-3.5 py-1 bg-[#91ceef] text-[#252122] font-ui text-xs sm:text-[13px] font-bold uppercase tracking-[0.12em] border-2 border-[#252122]">
                        For Worship Teams
                      </span>
                    </div>

                    <h1 className="font-display text-[52px] sm:text-[74px] md:text-[86px] leading-[0.98] text-[#252122] max-w-3xl mx-auto">
                      NLF Chennai City Church
                    </h1>
                  </div>

                  {/* Song List Workspace Container (Law of Common Region) */}
                  <FadeIn delay={0.08}>
                    <section className="bg-[#f2e9e2] rounded-[28px] border-2 border-[#252122] brutal-shadow-lg p-5 sm:p-8 max-w-2xl mx-auto">
                      <div className="flex items-center justify-between gap-3 mb-4">
                        <span className="font-ui text-xs font-bold uppercase tracking-[0.14em] text-[#252122]/70">
                          Song Setlist
                        </span>
                        <span className="font-ui text-xs font-semibold text-[#6e686a]">
                          {filledSongCount === 0
                            ? 'Tip: paste a multi-line list'
                            : `${filledSongCount} song${filledSongCount > 1 ? 's' : ''} queued`}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {songs.map((song, index) => {
                          const isFilled = song.trim() !== ''
                          const showRemove = songs.length > 1 && (isFilled || index < songs.length - 1)
                          return (
                            <div key={index} className="flex items-center gap-2.5 group/row">
                              <span
                                className={`w-9 h-9 rounded-xl border-2 flex items-center justify-center font-ui text-xs font-bold tabular-nums flex-shrink-0 transition-colors ${
                                  isFilled
                                    ? 'bg-[#252122] text-[#f1e044] border-[#252122]'
                                    : 'bg-[#f4f0ec] text-[#6e686a] border-[#d8cec6]'
                                }`}
                              >
                                {String(index + 1).padStart(2, '0')}
                              </span>

                              <div className="relative flex-1">
                                <Input
                                  ref={(el) => (inputRefs.current[index] = el)}
                                  type="text"
                                  placeholder={
                                    index === 0
                                      ? 'e.g., Goodness of God'
                                      : index === 1
                                      ? 'Add another song...'
                                      : 'Another song...'
                                  }
                                  value={song}
                                  onChange={(e) => handleSongChange(index, e.target.value)}
                                  onPaste={(e) => handleSongPaste(index, e)}
                                  onKeyDown={(e) => handleKeyDown(index, e)}
                                  className={showRemove ? 'pr-10' : ''}
                                />
                                {showRemove && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSongRow(index)}
                                    aria-label={`Remove song ${index + 1}`}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#6e686a] hover:text-[#fc5702] hover:bg-[#f2e9e2] transition-colors cursor-pointer"
                                  >
                                    <X size={15} strokeWidth={2.5} />
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      {/* Primary CTA (Von Restorff Effect) */}
                      <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                        <Button
                          onClick={handleSearch}
                          disabled={loading || filledSongCount === 0}
                          className="w-full flex-1"
                          size="lg"
                        >
                          <span>
                            {filledSongCount > 1
                              ? `Search ${filledSongCount} Songs`
                              : 'Search for Songs'}
                          </span>
                          <ArrowRight size={18} strokeWidth={2.5} className="arrow-nudge" />
                        </Button>
                      </div>

                      <p className="mt-3 text-center font-ui text-[11px] font-semibold uppercase tracking-wider text-[#6e686a]">
                        Press <span className="text-[#252122]">Enter</span> for next song ·{' '}
                        <span className="text-[#252122]">⌘ / Ctrl + Enter</span> to search
                      </p>
                    </section>
                  </FadeIn>
                </div>
              )}

              {/* ==================== SELECT & RESELECT STEP ==================== */}
              {(currentStep === 'select' || currentStep === 'reselect') && (
                <div className="max-w-2xl mx-auto">
                  {/* Header + Goal-Gradient Progress */}
                  <div className="text-center mb-8">
                    {currentStep === 'select' && (
                      <div className="mb-3 flex flex-col items-center gap-2">
                        <Badge variant="sky">
                          Song {currentSongIndex + 1} of {validSongs.length}
                        </Badge>
                        {validSongs.length > 1 && (
                          <div className="w-44 h-2 rounded-full bg-[#d7cdc5] border border-[#252122] overflow-hidden">
                            <motion.div
                              className="h-full bg-[#252122]"
                              initial={false}
                              animate={{ width: `${selectProgressPct}%` }}
                              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <h2 className="font-display text-4xl sm:text-5xl text-[#252122] leading-[1.02]">
                      {currentStep === 'reselect' ? 'PICK ANOTHER SOURCE' : 'SELECT LYRICS SOURCE'}
                    </h2>
                    <p className="mt-2.5 text-base font-semibold text-[#252122]/75">
                      For{' '}
                      <span className="px-2 py-0.5 rounded-lg bg-[#f1e044] text-[#252122] border border-[#252122]">
                        {activeSongName}
                      </span>
                    </p>

                    {/* Preloading status pill (Doherty Threshold feedback) */}
                    {currentStep === 'select' &&
                      (preloadingUrls.size > 0 || Object.keys(preloadedLyrics).length > 0) && (
                        <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#25d572]/20 border border-[#252122]/30 text-xs font-semibold text-[#252122]">
                          <span className="w-2 h-2 rounded-full bg-[#25d572] border border-[#252122] animate-pulse" />
                          {preloadingUrls.size > 0
                            ? `Preloading lyrics in background (${Object.keys(preloadedLyrics).length} ready)`
                            : `${Object.keys(preloadedLyrics).length} song${
                                Object.keys(preloadedLyrics).length !== 1 ? 's' : ''
                              } preloaded`}
                        </div>
                      )}
                  </div>

                  {/* Saved Library Candidates (Law of Common Region) */}
                  {currentCandidates.length > 0 && (
                    <section className="mb-7 p-5 rounded-3xl bg-[#25d572]/15 border-2 border-[#252122]">
                      <div className="flex items-center gap-2 mb-3">
                        <BookmarkCheck size={16} className="text-[#252122]" strokeWidth={2.5} />
                        <span className="font-ui text-xs font-bold uppercase tracking-[0.14em] text-[#252122]">
                          Saved in Your Library · Instant
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {currentCandidates.map((cand) => (
                          <div
                            key={cand.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => !loading && handleSelectLibraryCandidate(cand)}
                            onKeyDown={(e) => {
                              if ((e.key === 'Enter' || e.key === ' ') && !loading) {
                                e.preventDefault()
                                handleSelectLibraryCandidate(cand)
                              }
                            }}
                            className={`p-4 rounded-2xl bg-white border-2 border-[#252122] brutal-shadow-sm brutal-press-sm cursor-pointer ${
                              loading ? 'opacity-50 cursor-not-allowed' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 mb-1">
                              <span className="font-bold text-[#252122]">{cand.title}</span>
                              <Badge variant="success" className="flex-shrink-0">
                                {cand.match_type === 'other_version'
                                  ? 'Other version'
                                  : cand.match_type === 'lyric_match'
                                  ? 'Lyric match'
                                  : 'Instant'}
                              </Badge>
                            </div>
                            {cand.first_lines && (
                              <p className="text-sm text-[#252122]/70 font-medium line-clamp-1">
                                {cand.first_lines}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Web Search Results */}
                  <div>
                    {currentCandidates.length > 0 && (
                      <p className="font-ui text-xs font-bold uppercase tracking-[0.14em] text-[#6e686a] mb-3 px-1">
                        Or pick a fresh version from the web
                      </p>
                    )}

                    <StaggeredList className="space-y-3">
                      {searchResults.map((result, index) => {
                        const domain = getDomain(result.link)
                        return (
                          <StaggeredItem
                            key={result.link || index}
                            onClick={() => {
                              if (loading) return
                              if (currentStep === 'reselect') {
                                handleReselectResult(result.link)
                              } else {
                                handleSelectResult(result.link)
                              }
                            }}
                          >
                            <Card
                              hover={!loading}
                              className={loading ? 'opacity-50 cursor-not-allowed' : ''}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <CardHeader className="mb-1">
                                    <CardTitle>{result.title}</CardTitle>
                                  </CardHeader>
                                  {domain && (
                                    <p className="font-ui text-[11px] font-bold uppercase tracking-wider text-[#fc5702] mb-1.5">
                                      {domain}
                                    </p>
                                  )}
                                  <CardContent>
                                    <p className="line-clamp-2">{result.snippet}</p>
                                  </CardContent>
                                </div>
                                <span className="w-8 h-8 rounded-full border-2 border-[#252122] bg-[#f4f0ec] flex items-center justify-center flex-shrink-0 mt-0.5">
                                  <ArrowRight size={14} strokeWidth={2.5} />
                                </span>
                              </div>
                            </Card>
                          </StaggeredItem>
                        )
                      })}
                    </StaggeredList>
                  </div>

                  {/* Calm Footer Action Bar (Hick's Law + Law of Proximity) */}
                  <div className="mt-8 pt-6 border-t-2 border-[#d8cec6] flex flex-wrap items-center justify-between gap-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={loading}
                      onClick={() => {
                        setError('')
                        if (currentStep === 'reselect') {
                          setCurrentStep('review')
                        } else if (currentSongIndex > 0) {
                          const prevIndex = currentSongIndex - 1
                          setCurrentSongIndex(prevIndex)
                          setSearchResults(songSearchHistory[validSongs[prevIndex]] || [])
                        } else {
                          setCurrentStep('input')
                        }
                      }}
                    >
                      <ArrowLeft size={14} strokeWidth={2.5} />
                      {currentStep === 'reselect' ? 'Back to Studio' : 'Back'}
                    </Button>

                    {currentStep === 'select' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="sky"
                          size="sm"
                          onClick={() => handleSearchAllSites(validSongs[currentSongIndex])}
                          disabled={loading}
                        >
                          <Globe size={14} strokeWidth={2.5} />
                          Search All Sites
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleManualInput(validSongs[currentSongIndex])}
                          disabled={loading}
                        >
                          <FileText size={14} strokeWidth={2.5} />
                          Paste Manually
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </PageTransition>
          </main>
        </>
      )}

      {/* Slide Preview Modal */}
      <SlidePreview
        isOpen={!!previewSong}
        onClose={() => setPreviewSong(null)}
        title={previewSong?.title || previewSong?.songName || ''}
        lyrics={previewSong?.lyrics || ''}
        startIndex={previewStartIndex}
        onLyricsChange={handlePreviewLyricsChange}
        onSave={handleSaveFromPreview}
        saveState={previewSong ? saveStates[previewSong.songName] || 'idle' : 'idle'}
        saveLabel={previewSong?.fromCache ? 'Update in Library' : 'Save to Library'}
      />

      {/* Manual Lyrics Input Modal */}
      <AnimatedModal
        isOpen={showManualInput}
        onClose={() => setShowManualInput(false)}
        title="PASTE LYRICS MANUALLY"
        subtitle={`For "${manualInputSongName}"`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowManualInput(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSubmitManualLyrics}
              disabled={loading || !manualLyricsText.trim()}
            >
              Add Lyrics
              <ArrowRight size={14} strokeWidth={2.5} className="arrow-nudge" />
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Textarea
            placeholder={`Paste the song lyrics here...\n\nSection markers like [Verse 1] or [Chorus] and ad-libs like (oh) will be cleaned automatically.`}
            value={manualLyricsText}
            onChange={(e) => setManualLyricsText(e.target.value)}
            rows={12}
          />

          <div className="bg-[#91ceef]/25 border-2 border-[#252122] rounded-2xl p-4">
            <p className="font-ui text-xs font-bold uppercase tracking-wider text-[#252122] mb-2 flex items-center gap-1.5">
              <Sparkles size={14} /> Auto-cleanup included
            </p>
            <ul className="text-xs sm:text-sm text-[#252122]/80 font-medium space-y-1 list-disc list-inside">
              <li>Metadata, section markers ([Verse], [Chorus]), and ad-libs are stripped</li>
              <li>Lines are grouped into clean 16:9 worship slides automatically</li>
            </ul>
          </div>
        </div>
      </AnimatedModal>
    </div>
  )
}

export default App
