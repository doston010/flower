import React, { useEffect, useMemo, useRef, useState } from 'react';
import languages from './data/languageData.json';
import FlowerCanvas from './components/FlowerCanvas';
import { TOTAL_SENTENCES } from './three/petalCoordinates';

const PHASE_LIST = [
  { id: 'bud', label: 'bud', dotClass: 'dot-bud' },
  { id: 'stem', label: 'stem', dotClass: 'dot-stem' },
  { id: 'bloom', label: 'bloom', dotClass: 'dot-bloom' },
  { id: 'quote', label: 'quote', dotClass: 'dot-quote' },
];

export default function App() {
  // Start assembling from bud -> stem -> bloom -> quote automatically on entry
  const [timeline, setTimeline] = useState(0.0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [activePhase, setActivePhase] = useState('bud');
  const [autoRotate, setAutoRotate] = useState(true);
  const [hoveredWord, setHoveredWord] = useState(null);
  const [selectedLangId, setSelectedLangId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [focusTrigger, setFocusTrigger] = useState(null);

  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);

  // Growth animation loop when user replays or plays the bloom sequence
  useEffect(() => {
    if (!isPlaying) return;
    lastTimeRef.current = performance.now();

    const tick = (now) => {
      const dt = (now - lastTimeRef.current) / 1000;
      lastTimeRef.current = now;

      setTimeline((prev) => {
        const next = Math.min(1, prev + dt / 7.5);
        if (next < 0.25) setActivePhase('bud');
        else if (next < 0.55) setActivePhase('stem');
        else if (next < 0.88) setActivePhase('bloom');
        else setActivePhase('quote');

        if (next >= 1) {
          setIsPlaying(false);
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [isPlaying]);

  const phaseProgress = useMemo(() => {
    const bud = Math.min(1, timeline / 0.26);
    const stem = Math.min(1, Math.max(0, (timeline - 0.18) / 0.36));
    const bloom = Math.min(1, Math.max(0, (timeline - 0.44) / 0.48));
    const quote = Math.min(1, Math.max(0, (timeline - 0.85) / 0.15));
    return { bud, stem, bloom, quote };
  }, [timeline]);

  const visibleSentences = useMemo(() => {
    const budCount = Math.round(1986 * phaseProgress.bud);
    const stemCount = Math.round(3200 * phaseProgress.stem);
    const bloomCount = Math.round(17000 * phaseProgress.bloom);
    return Math.min(TOTAL_SENTENCES, budCount + stemCount + bloomCount);
  }, [phaseProgress]);

  const visibleLanguages = useMemo(() => {
    if (visibleSentences === 0) return 0;
    if (visibleSentences >= 117 * 3) return languages.length;
    return Math.min(languages.length, Math.max(1, Math.floor(visibleSentences / 3)));
  }, [visibleSentences]);

  const handlePhaseClick = (phaseId) => {
    setIsPlaying(false);
    setSelectedLangId(null);
    setActivePhase(phaseId);
    if (phaseId === 'bud') setTimeline(0.28);
    else if (phaseId === 'stem') setTimeline(0.56);
    else if (phaseId === 'bloom') setTimeline(0.92);
    else setTimeline(1.0);

    setFocusTrigger({ type: 'phase', phase: phaseId, seq: Date.now() });
  };

  const handleReplay = () => {
    setSelectedLangId(null);
    setTimeline(0.0);
    setActivePhase('bud');
    setIsPlaying(true);
    setFocusTrigger({ type: 'phase', phase: 'quote', seq: Date.now() });
  };

  const handlePickLanguage = (lang, wordIndex = -1) => {
    if (selectedLangId === lang.id && wordIndex < 0) {
      setSelectedLangId(null);
      setFocusTrigger({ type: 'phase', phase: 'quote', seq: Date.now() });
      return;
    }
    setTimeline(1.0);
    setIsPlaying(false);
    setActivePhase('quote');
    setSelectedLangId(lang.id);
    setHoveredWord(null);
    setAutoRotate(false);
    setDrawerOpen(false);
    setFocusTrigger({ type: 'language', langId: lang.id, wordIndex, seq: Date.now() });
  };

  const filteredLanguages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return languages;
    return languages.filter(
      (l) =>
        l.language.toLowerCase().includes(q) ||
        l.phrase.toLowerCase().includes(q) ||
        l.native.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const selectedLanguage = selectedLangId !== null ? languages[selectedLangId] : null;

  const formattedClock = useMemo(() => {
    const totalSec = Math.round(timeline * 504); // 08:24 max matching reference aesthetic
    const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }, [timeline]);

  return (
    <div className="app-shell">
      {/* Top macOS-style minimal header bar */}
      <header className="top-bar">
        <div className="window-dots" aria-hidden="true">
          <span className="mac-dot red" />
          <span className="mac-dot yellow" />
          <span className="mac-dot green" />
        </div>

        <div className="top-title">Language_of_Love</div>

        <div className="top-actions">
          <button
            type="button"
            className={`hud-btn ${drawerOpen ? 'active' : ''}`}
            onClick={() => setDrawerOpen((v) => !v)}
            title="Browse all 117 languages"
          >
            117 languages
          </button>
          <button
            type="button"
            className={`hud-btn ${autoRotate ? 'active' : ''}`}
            onClick={() => setAutoRotate((v) => !v)}
            title="Toggle slow 3D rotation"
          >
            {autoRotate ? 'orbit: on' : 'orbit: off'}
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={handleReplay}
            title="Replay bud → stem → bloom animation"
          >
            replay
          </button>
        </div>
      </header>

      {/* Main 3D Viewport */}
      <main className="stage">
        <FlowerCanvas
          languages={languages}
          phaseProgress={phaseProgress}
          selectedLangId={selectedLangId}
          focusTrigger={focusTrigger}
          autoRotate={autoRotate}
          onHoverWord={setHoveredWord}
          onSelectWord={handlePickLanguage}
        />

        {/* Top-left Sentence & Language Counters */}
        <div className="hud-counters">
          <div className="counter-block">
            <div className="counter-label">sentences</div>
            <div className="counter-value">
              <span className="num-main">{visibleSentences.toLocaleString('en-US')}</span>
              <span className="num-total"> / {TOTAL_SENTENCES.toLocaleString('en-US')}</span>
            </div>
          </div>

          <button
            type="button"
            className="counter-block clickable"
            onClick={() => setDrawerOpen((v) => !v)}
            title="Click to inspect or find any language"
          >
            <div className="counter-label">languages</div>
            <div className="counter-value">
              <span className="num-main">{visibleLanguages}</span>
              <span className="num-total"> / {languages.length}</span>
            </div>
          </button>

          {selectedLanguage && (
            <div className="selected-pill">
              <div className="selected-pill-lang">
                {selectedLanguage.language} <span className="selected-native">({selectedLanguage.native})</span>
              </div>
              <div className="selected-pill-phrase">“{selectedLanguage.phrase}”</div>
              <button
                type="button"
                className="clear-pill-btn"
                onClick={() => {
                  setSelectedLangId(null);
                  setAutoRotate(true);
                  setFocusTrigger({ type: 'phase', phase: 'quote', seq: Date.now() });
                }}
              >
                show all ×
              </button>
            </div>
          )}
        </div>

        {/* Zoom / Interaction Hint (hidden during language zoom or drawer open) */}
        {!selectedLanguage && !drawerOpen && (
          <div className="zoom-hint">
            drag to orbit • scroll to zoom in &amp; read words
          </div>
        )}

        {/* Floating hover inspector */}
        {hoveredWord && (
          <div
            className="hover-tooltip"
            style={{
              left: `${Math.min(window.innerWidth - 260, hoveredWord.x + 16)}px`,
              top: `${Math.max(54, hoveredWord.y - 54)}px`,
            }}
          >
            <span className="tooltip-lang">{hoveredWord.lang.language}</span>
            <span className="tooltip-phrase">{hoveredWord.lang.phrase}</span>
          </div>
        )}

        {/* Language Explorer Drawer */}
        {drawerOpen && (
          <aside className="lang-drawer">
            <div className="drawer-header">
              <span>117 Languages</span>
              <button type="button" className="drawer-close" onClick={() => setDrawerOpen(false)}>
                ×
              </button>
            </div>
            <input
              type="text"
              className="drawer-search"
              placeholder="Search language or phrase (e.g. Uzbek)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <div className="drawer-list">
              {filteredLanguages.map((item) => {
                const isActive = selectedLangId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`drawer-item ${isActive ? 'selected' : ''}`}
                    onClick={() => handlePickLanguage(item)}
                  >
                    <div className="drawer-item-top">
                      <span className="drawer-lang">{item.language}</span>
                      <span className="drawer-native">{item.native}</span>
                    </div>
                    <div className="drawer-phrase">{item.phrase}</div>
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Poetic Quote Overlay (hidden during single-word isolation so frame stays clean) */}
        <div
          className="quote-overlay"
          style={{
            opacity: activePhase === 'quote' && !selectedLanguage ? Math.max(0.95, phaseProgress.quote) : 0,
            pointerEvents: 'none',
          }}
        >
          <p className="quote-line">Love has no language,</p>
          <p className="quote-line">yet every language knows how to express it.</p>
        </div>
      </main>

      {/* Bottom Phase Bar */}
      <footer className="bottom-bar">
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${Math.round(timeline * 100)}%` }} />
        </div>
        <div className="bottom-content">
          <div className="phase-tabs">
            {PHASE_LIST.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`phase-btn ${activePhase === p.id ? 'active' : ''}`}
                onClick={() => handlePhaseClick(p.id)}
              >
                <span className={`phase-dot ${p.dotClass}`} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>

          <div className="bottom-right">
           <span className="powered-by">
  powered by <strong>Botirov D.</strong> to{' '}
  <strong
    style={{
      position: 'relative',
      display: 'inline-block',
    }}
  >
    <span
      style={{
        position: 'absolute',
        top: '-0.65em',
        left: '100%',
        transform: 'translateX(-50%)',
        fontSize: '0.55em',
        fontWeight: 'normal',
        opacity: 0.75,
        lineHeight: 1,
      }}
    >
      47
    </span>
    Ag
  </strong>
</span>
            <span className="footer-sep">•</span>
            <span className="timer-readout">{formattedClock}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
