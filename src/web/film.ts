// The film: a handful of scenes about two people. One place, dialogue and silence, no narration.
//
// The opposite of a caption. Nothing here says what happened or how anyone feels; a line appears
// with the speaker's face, there is a pause, the other one answers or does not. Pauses are part
// of the script, and the scene keeps moving (water, lights, a drink) while nothing is said.
// Between scenes the years pass as a single card. Scripts are written by hand per life
// (scenes.ts and the files in scenes/).

import { drawFace, FACE_H, FACE_W } from './faces';
import { drawInsert, INSERT_W } from './inserts';
import { drawGlyph, drawPerson, GLYPHS, lookFor, portrait, portraitOf, type Look } from './pixel';
import type { Film, FilmScene, Mood, Side, Stance, Step } from './scenes';
import { drawBack, drawFront, soundOf, stageOf, standInFront, type Stage } from './sets';
import * as sound from './sound';
import type { Ctx } from './types';

export interface FilmPlayer {
  active(): boolean;
  /**
   * Play these scenes in order, starting at `from`. `review` shows the file and line being played.
   * `film` is the cast of a film written from scratch; without it the scenes are about the life on screen.
   */
  start(scenes: FilmScene[], from?: number, review?: boolean, film?: Film): void;
  stop(): void;
  frame(dt: number): void;
  next(): void;
  toggleSound(): void;
  /** Pause or carry on. */
  togglePause(): void;
  toggleFullscreen(): void;
  /** Review: move by lines (±1) or by scenes (±1). */
  jump(lines: number, scenes: number): void;
  resize(): void;
}

/** Characters of dialogue typed per second. Slower than reading speed on purpose. */
const TYPE_RATE = 24;
/** The narrowest a set is drawn: the scenes place people up to about 110 pixels from the middle. */
const SET_W = 290;
/** Whether the words on screen should say tap or click. */
const TOUCH = window.matchMedia('(pointer: coarse)').matches;

type G = CanvasRenderingContext2D;
interface Actor {
  key: string;
  mode: Stance | 'walking';
  /** Where they are and where they are going, in pixels from the middle of the set. */
  off: number;
  to: number;
  home: number;
  /** Walking off: they are gone when they arrive. */
  leaving: boolean;
  face: Side | null;
  bottle: boolean;
  sip: number;
  emote: { glyph: string; t0: number; s: number } | null;
  hold: string;
  slump: boolean;
  /** Running, not walking. */
  fast: boolean;
  /** The way they last turned to look at someone speaking; they stay that way until someone else speaks. */
  turned: Side | null;
}
/** Someone in a scene, from the simulated life or from a film's own cast. */
interface Person { id: number; name: string; look: Look; born: number; scale: number; voice: number }

export function createFilm(root: HTMLElement, ctx: Ctx, on: { done(): void; without(): void }): FilmPlayer {
  root.innerHTML = `
    <div class="film-pic">
      <canvas class="pixel-canvas"></canvas>
      <div class="film-title"><div class="film-title-text"></div><div class="film-title-sub"></div></div>
    </div>
    <div class="film-top">
      <button class="film-pause" type="button" title="Pause or play (P)"></button>
      <button class="film-sound" type="button" title="Sound on or off (M)"></button>
      <button class="film-full" type="button" title="Full screen (F)"></button>
      <button class="film-skip" type="button" title="Leave the film">Leave ▸▸</button>
    </div>
    <div class="film-scrub-label"></div>
    <div class="film-scrub"></div>
    <div class="film-hint">${TOUCH ? 'it plays by itself · tap to go sooner' : 'it plays by itself · space or click to go sooner · P to pause'}</div>
    <div class="film-paused" hidden>paused<small>${TOUCH ? 'tap' : 'click or press P'} to carry on</small></div>
    <div class="film-review" hidden></div>
    <div class="film-box" hidden>
      <div class="film-face"></div>
      <div class="film-words"><div class="film-name"></div><div class="film-line"></div></div>
    </div>
    <div class="film-gate" hidden>
      <div class="film-title-text"></div>
      <div class="film-title-sub"></div>
      <button class="big" type="button">▶ Play</button>
      <small>with sound</small>
    </div>
    <div class="film-end" hidden>
      <div class="film-without-line"></div>
      <div class="film-without"></div>
      <div class="film-end-text"></div>
      <div class="film-actions">
        <button class="again" type="button">↺ Watch again</button>
        <button class="see big" type="button">See the life without them ▶</button>
        <button class="back" type="button">Back</button>
      </div>
    </div>`;
  const pic = root.querySelector<HTMLElement>('.film-pic')!;
  const canvas = root.querySelector('canvas')!;
  const g = canvas.getContext('2d')!;
  const titleEl = root.querySelector<HTMLElement>('.film-title')!;
  const box = root.querySelector<HTMLElement>('.film-box')!;
  const face = root.querySelector<HTMLElement>('.film-face')!;
  const nameEl = root.querySelector<HTMLElement>('.film-name')!;
  const lineEl = root.querySelector<HTMLElement>('.film-line')!;
  const endEl = root.querySelector<HTMLElement>('.film-end')!;
  const reviewEl = root.querySelector<HTMLElement>('.film-review')!;
  const withoutEl = root.querySelector<HTMLElement>('.film-without')!;
  const withoutLine = root.querySelector<HTMLElement>('.film-without-line')!;
  const endText = root.querySelector<HTMLElement>('.film-end-text')!;
  const endActions = root.querySelector<HTMLElement>('.film-actions')!;
  const seeBtn = root.querySelector<HTMLElement>('.see')!;
  /** "Without them": when each card appears and goes, in seconds from the start of the ending. */
  let without: { el: HTMLElement; on: number; off: number }[] = [];
  let withoutTimes = { take: 0, last: 0 };
  let faceCanvas: HTMLCanvasElement | null = null;
  let faceMood: Mood = 'flat';
  let faceWho = '';
  const soundBtn = root.querySelector<HTMLElement>('.film-sound')!;
  const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2z"/>';
  const showSound = () => {
    soundBtn.innerHTML = sound.isMuted()
      ? `${ICON}<path d="M11 6l4 4m0-4l-4 4" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>`
      : `${ICON}<path d="M11 5.5c1.2 1.4 1.2 3.6 0 5M12.8 3.8c2.2 2.4 2.2 6 0 8.4" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>`;
    soundBtn.setAttribute('aria-label', sound.isMuted() ? 'Sound is off' : 'Sound is on');
  };
  const scrubEl = root.querySelector<HTMLElement>('.film-scrub')!;
  const scrubLabel = root.querySelector<HTMLElement>('.film-scrub-label')!;
  showSound();
  soundBtn.addEventListener('click', () => { sound.unlock(); sound.setMuted(!sound.isMuted()); showSound(); });

  // Opened from a link, the film waits for a click: until there is one the browser lets nothing make a sound.
  const gateEl = root.querySelector<HTMLElement>('.film-gate')!;
  /** The scene to start at once there has been a click, or null when the film is not waiting for one. */
  let waiting: number | null = null;
  function startWaiting(): void {
    const from = waiting;
    waiting = null;
    gateEl.hidden = true;
    if (from === null) return;
    sound.unlock();
    open(from);
    keepAwake();
  }

  // Pause: time stops for the script, the people and the sound; the picture stays.
  let paused = false;
  const pauseBtn = root.querySelector<HTMLElement>('.film-pause')!;
  const pausedEl = root.querySelector<HTMLElement>('.film-paused')!;
  const showPause = () => {
    pauseBtn.innerHTML = paused
      ? '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>'
      : '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>';
    pauseBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
    pausedEl.hidden = !paused;
  };
  function setPaused(p: boolean): void {
    if (p === paused) return;
    paused = p;
    sound.hold(p);
    showPause();
    keepAwake();
  }
  showPause();
  pauseBtn.addEventListener('click', () => { sound.unlock(); setPaused(!paused); });

  // Full screen, where the browser allows it (not on an iPhone).
  const fullBtn = root.querySelector<HTMLElement>('.film-full')!;
  const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
  const page = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const isFull = () => !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
  const canFull = !!(page.requestFullscreen ?? page.webkitRequestFullscreen) && (doc.fullscreenEnabled ?? true);
  fullBtn.hidden = !canFull;
  const showFull = () => {
    fullBtn.innerHTML = isFull()
      ? '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4"/></svg>'
      : '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/></svg>';
    fullBtn.setAttribute('aria-label', isFull() ? 'Leave full screen' : 'Full screen');
  };
  function toggleFull(): void {
    if (!canFull) return;
    if (isFull()) void (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.());
    else if (page.requestFullscreen) void page.requestFullscreen().catch(() => { /* refused */ });
    else page.webkitRequestFullscreen?.();
  }
  showFull();
  document.addEventListener('fullscreenchange', showFull);
  document.addEventListener('webkitfullscreenchange', showFull);
  fullBtn.addEventListener('click', toggleFull);

  // Keep the screen on while the film plays, where the browser allows it. The browser lets go of the
  // lock when the tab is hidden, so it is asked for again when the tab comes back.
  type Lock = { release(): Promise<void>; released: boolean };
  const wake = (navigator as Navigator & { wakeLock?: { request(kind: 'screen'): Promise<Lock> } }).wakeLock;
  let lock: Lock | null = null;
  let asking = false;
  function keepAwake(): void {
    if (!wake) return;
    const want = on_ && waiting === null && !paused && document.visibilityState === 'visible';
    if (want && (!lock || lock.released) && !asking) {
      asking = true;
      wake.request('screen')
        .then((l) => { lock = l; if (!(on_ && !paused)) void l.release(); })
        .catch(() => { /* refused, or battery saver */ })
        .finally(() => { asking = false; });
    } else if (!want && lock && !lock.released) {
      void lock.release();
      lock = null;
    }
  }
  document.addEventListener('visibilitychange', keepAwake);
  const scratch = document.createElement('canvas');
  scratch.width = 48;
  scratch.height = 56;
  const sg = scratch.getContext('2d')!;

  let W = 320;
  let H = 180;
  /** How much of the set is in view, and from where. A set is never drawn narrower than SET_W; on a phone
   *  only part of it fits, and the picture moves along it to keep the people in view. */
  let V = 320;
  let pan = 0;
  let panReady = false;
  let px = 2;
  let list: FilmScene[] = [];
  /** The cast of a film written from scratch, or null when the scenes are about the life on screen. */
  let film: Film | null = null;
  let si = 0;
  let scene: FilmScene | null = null;
  let on_ = false;
  let review = false;
  let i = 0;
  /** Seconds into the current step, and into the scene. */
  let t = 0;
  let clock = 0;
  let typed = -1;
  let faceKey = '';
  let actors: Actor[] = [];
  let speaking: string | null = null;
  /** 0 to 1: the scene going to black, at the end of a scene or under the last words. */
  let veil = 0;
  /** After the last step of a scene: fading out, then the card for the years between scenes. */
  let after: 'none' | 'fade' | 'between' = 'none';
  let afterT = 0;
  /** 0 to 1: the picture coming up out of black, which waits until the title card has gone. */
  let shown = 0;
  /** A close-up over the scene. */
  let insert: { name: string; t0: number; s: number; who?: string } | null = null;

  const view = () => ctx.view();
  /** The person the film is told from, and the one it is about. */
  const youKey = () => (film ? film.you : 'YOU');
  const themKey = () => (film ? scene!.otherName.toUpperCase() : 'THEM');
  /** Who is taken away at the end: the person the scene is with, unless the script names someone else. */
  const takenKey = () => (film && scene!.take ? scene!.take : themKey());
  const yearNow = () => (film ? scene!.year : ctx.yearOf(scene!.week));
  const cityNow = () => (film ? scene!.city ?? film.city : ctx.cityAt(view().data.ego.cities, Math.max(0, scene!.week)));
  function person(key: string): Person {
    const wear = scene?.wear[key] ?? {};
    if (film) {
      const m = film.cast.get(key);
      if (m) return { id: [...film.cast.keys()].indexOf(key) + 1, name: m.name, look: { ...m.look, ...wear }, born: m.born, scale: m.scale, voice: m.voice };
      return { id: 99, name: key, look: { ...lookFor(7), ...wear }, born: 2000, scale: 1, voice: 220 };
    }
    const d = view().data;
    if (key === 'YOU') return { id: d.ego.id, name: d.ego.name.split(' ')[0], look: { ...lookFor(d.ego.id), ...wear }, born: d.ego.born, scale: 1, voice: 196 };
    const p = view().people.get(scene!.other);
    return { id: scene!.other, name: (p?.name ?? scene!.otherName).split(' ')[0], look: { ...lookFor(scene!.other), ...wear }, born: p?.born ?? 2000, scale: 1, voice: 262 };
  }
  const ageOf = (p: Person) => yearNow() - p.born;
  const greyOf = (p: Person) => Math.min(1, Math.max(0, (ageOf(p) - 45) / 22));
  /** Children are the same sprites, smaller. */
  const sizeOf = (p: Person) => (ageOf(p) < 13 ? 0.72 : ageOf(p) < 16 ? 0.86 : 1) * p.scale;
  const actorOf = (key: string): Actor | undefined => actors.find((a) => a.key === key);

  function resize(): void {
    const cw = pic.clientWidth || window.innerWidth;
    const ch = pic.clientHeight || window.innerHeight;
    // Upright screens get a picture of their own above the words (see .film-pic), closer in than the whole
    // set, at a scale that is a whole number of the screen's own pixels.
    const upright = root.clientHeight > root.clientWidth * 1.25;
    const dpr = window.devicePixelRatio || 1;
    const scale = upright ? Math.max(1, Math.floor(Math.min(cw / 150, ch / 170) * dpr) / dpr) : Math.max(2, Math.round(Math.min(ch / 170, cw / 300)));
    px = scale;
    V = Math.ceil(cw / scale);
    W = Math.max(V, SET_W);
    panReady = false;
    H = Math.ceil(ch / scale);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = `${W * scale}px`;
    canvas.style.height = `${H * scale}px`;
    g.imageSmoothingEnabled = false;
  }

  /** Move the picture along the set: everyone in it if they fit, otherwise whoever is speaking. */
  function look(st: Stage, dt: number): void {
    const max = W - V;
    if (max <= 0) { pan = 0; canvas.style.transform = ''; return; }
    const here = actors.filter((a) => a.mode !== 'away' && !a.leaving).map((a) => st.cx + (a.mode === 'walking' ? a.to : a.off));
    let want = panReady ? null : st.cx;
    if (here.length) {
      const lo = Math.min(...here) - 14;
      const hi = Math.max(...here) + 14;
      const sp = speaking ? actorOf(speaking) : undefined;
      if (hi - lo <= V) want = (lo + hi) / 2;
      else if (sp && sp.mode !== 'away') want = Math.min(hi - V / 2, Math.max(lo + V / 2, st.cx + sp.off));
      else if (!panReady) want = (lo + hi) / 2;
    }
    if (want !== null) {
      const to = Math.min(max, Math.max(0, want - V / 2));
      pan = panReady ? pan + (to - pan) * (1 - Math.exp(-dt * 2.4)) : to;
    }
    panReady = true;
    const dpr = window.devicePixelRatio || 1;
    canvas.style.transform = `translateX(${-Math.round(pan * px * dpr) / dpr}px)`;
  }

  const stage = (): Stage => stageOf(scene!.set, W, H);
  const edge = (st: Stage, side: Side | 'door'): number => (side === 'left' ? -(st.cx + 14) : side === 'right' ? W - st.cx + 16 : st.door);

  // ------------------------------------------------------------------ the script

  function showReview(): void {
    reviewEl.hidden = !review;
    if (!review || !scene) return;
    const s = scene.steps[i];
    reviewEl.innerHTML = '';
    const where = document.createElement('div');
    where.textContent = `${scene.file}:${s?.line ?? 0} · ${si + 1} of ${list.length} · ${scene.status}`;
    reviewEl.append(where);
    for (const note of [scene.notes, s?.flag ? `FLAG: ${s.flag}` : '']) {
      if (!note) continue;
      const n = document.createElement('div');
      n.className = note.startsWith('FLAG') ? 'flag' : 'note';
      n.textContent = note;
      reviewEl.append(n);
    }
    const keys = document.createElement('div');
    keys.className = 'note';
    keys.textContent = '← → lines · [ ] scenes';
    reviewEl.append(keys);
  }

  /** What a step does to the people in the scene. `now` skips the walking, for jumping about in review. */
  function act(s: Step, st: Stage, now: boolean): void {
    if (s.t === 'give') { const y = actorOf(youKey()); if (y) y.bottle = true; return; }
    if (s.t === 'show') { if (!now) insert = { name: s.name, t0: clock, s: s.s, who: s.who }; return; }
    if (s.t !== 'enter' && s.t !== 'leave' && s.t !== 'walk' && s.t !== 'sit' && s.t !== 'stand' && s.t !== 'face' && s.t !== 'emote' && s.t !== 'drink' && s.t !== 'hold' && s.t !== 'pose') return;
    const a = actorOf(s.who);
    if (!a) return;
    if (s.t === 'enter') {
      a.to = s.to ?? a.home;
      a.fast = false;
      a.off = now ? a.to : edge(st, s.from);
      a.mode = now ? 'standing' : 'walking';
      a.leaving = false;
    } else if (s.t === 'leave') {
      a.to = edge(st, s.to);
      a.fast = !!s.run;
      a.leaving = !now;
      a.mode = now ? 'away' : 'walking';
    } else if (s.t === 'walk') {
      a.to = s.x;
      a.home = s.x;
      if (now) a.off = s.x; else a.mode = 'walking';
      a.leaving = false;
    } else if (s.t === 'sit') a.mode = 'sitting';
    else if (s.t === 'stand') a.mode = 'standing';
    else if (s.t === 'face') { a.face = s.dir === 'auto' || s.dir === 'door' ? null : s.dir; if (a.face) a.turned = a.face; }
    else if (s.t === 'emote') { if (!now) { a.emote = { glyph: s.glyph, t0: clock, s: s.s }; if (s.glyph === 'ring') sound.ring(); } }
    else if (s.t === 'drink') { if (!now) a.sip = clock; }
    else if (s.t === 'hold') a.hold = s.item === 'none' ? '' : s.item;
    else if (s.t === 'pose') a.slump = s.pose === 'slump';
  }

  function begin(k: number): void {
    i = k;
    t = 0;
    typed = -1;
    const s = scene!.steps[i];
    const st = stage();
    speaking = s.t === 'say' && !s.off ? s.who : null;
    box.hidden = s.t !== 'say';
    titleEl.classList.toggle('on', s.t === 'title' || s.t === 'card');
    titleEl.classList.toggle('card', s.t === 'card');
    if (s.t === 'title' || s.t === 'card') {
      titleEl.querySelector('.film-title-text')!.textContent = s.text;
      titleEl.querySelector('.film-title-sub')!.textContent = s.t === 'title' ? s.sub ?? '' : '';
    } else if (s.t === 'say') {
      const key = s.off ? 'off' : `${s.who}${si}`;
      faceMood = s.mood ?? (s.off ? 'flat' : film?.cast.get(s.who)?.mood ?? 'flat');
      if (faceKey !== key) {
        faceKey = key;
        faceCanvas = s.off ? null : faceFor();
        faceWho = s.off ? '' : s.who;
        face.replaceChildren(...(faceCanvas ? [faceCanvas] : []));
      }
      paintFace();
      box.classList.toggle('you', s.who === youKey() && !s.off);
      box.classList.toggle('voice', !!s.off);
      nameEl.textContent = s.off === 'phone' ? `${s.who} · on the phone` : s.off ? `${s.who} · from inside` : person(s.who).name;
      lineEl.textContent = '';
    } else if (s.t === 'end') {
      if (film) endFilm(s.text); else endLife(s.text);
      endText.classList.remove('on');
      endActions.classList.remove('on');
      endEl.hidden = false;
    } else act(s, st, false);
    showReview();
    showScrub();
  }

  function card(el: HTMLCanvasElement | null, name: string, note: string, main: boolean): HTMLElement {
    const c = document.createElement('div');
    c.className = `film-card${main ? ' main' : ''}${el ? '' : ' thing'}`;
    const label = document.createElement('span');
    label.innerHTML = `<b></b><small></small>`;
    label.querySelector('b')!.textContent = name;
    label.querySelector('small')!.textContent = note;
    c.append(...(el ? [el] : []), label);
    return c;
  }
  function schedule(cards: HTMLElement[], line: string): void {
    without = cards.map((el, k) => ({ el, on: 2.2 + k * 0.5, off: 0 }));
    const take = 2.2 + cards.length * 0.5 + 4.5;
    without.forEach((c, k) => { c.off = take + 1.2 + k * 1.3; });
    withoutTimes = { take, last: take + 1.2 + cards.length * 1.3 + 1.5 };
    withoutEl.replaceChildren(...cards);
    withoutLine.textContent = line;
    withoutLine.className = 'film-without-line';
  }
  /** Without them, for a simulated life: the one person and everyone who reached you through them, and then not. */
  function endLife(text: string): void {
    const d = view().data;
    const name = person('THEM').name;
    const ids = d.story.beats.find((x) => x.scene === 'without')?.stage ?? [scene!.other];
    const seen = d.arcs.people.find((p) => p.id === scene!.other)?.seen ?? 0;
    const friends = d.people.filter((p) => !p.kin && p.peak >= d.levels[1]).length;
    const led = Math.max(0, ids.length - 1);
    schedule(
      ids.map((id, k) => {
        const arc = d.arcs.people.find((p) => p.id === id);
        return card(portrait(id, k === 0 ? 5 : 4), (view().people.get(id)?.name ?? '').split(' ')[0], k === 0 ? `seen ${seen.toLocaleString('en-US')} times` : `${arc?.tag ?? ''} · seen ${arc?.seen ?? 0}`, k === 0);
      }),
      led > 0
        ? `${friends} people were your friend at some point. ${led === 1 ? 'One' : led} of them reached you through ${name}.`
        : `${friends} people were your friend at some point. ${name} was one.`,
    );
    endText.textContent = text.replace('{seen}', seen.toLocaleString('en-US')).replace('{led}', String(led));
    seeBtn.hidden = false;
    seeBtn.textContent = 'See the life without them ▶';
  }
  /** Without them, for a film written from scratch: the list is in the script (GONE lines). */
  function endFilm(text: string): void {
    const them = person(takenKey());
    schedule(
      [
        card(portraitOf(them.look, 5, greyOf(them)), them.name, '', true),
        ...scene!.gone.map((x) => {
          const m = film!.cast.get(x.name.toUpperCase());
          return card(m ? portraitOf(m.look, 4) : null, x.name, x.note, false);
        }),
      ],
      scene!.endLine,
    );
    endText.textContent = text;
    // With a life to go with the film, the way out leads into it.
    seeBtn.hidden = !film!.life;
    seeBtn.textContent = `Explore ${person(themKey()).name}'s life ▶`;
  }

  /** A face for the dialogue box: a larger portrait of the same person, at the age they are. */
  function faceFor(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = FACE_W;
    c.height = FACE_H;
    c.style.imageRendering = 'pixelated';
    return c;
  }
  /** Redraw the face: its expression, and a blink now and then. */
  function paintFace(): void {
    if (!faceCanvas || !faceWho) return;
    const p = person(faceWho);
    drawFace(faceCanvas.getContext('2d')!, p.look, { mood: faceMood, blink: (clock + p.id * 0.37) % 4.2 < 0.14, grey: greyOf(p) });
  }

  /** The bar along the bottom: one piece per scene, filled as far as the film has got. */
  function buildScrub(): void {
    scrubEl.replaceChildren(...list.map((sc, k) => {
      const seg = document.createElement('i');
      seg.style.flexGrow = String(Math.max(4, sc.steps.length));
      const num = document.createElement('span');
      num.textContent = String(k + 1);
      seg.append(document.createElement('b'), num);
      return seg;
    }));
  }
  function showScrub(): void {
    [...scrubEl.children].forEach((seg, k) => {
      const fill = seg.firstElementChild as HTMLElement;
      fill.style.width = `${k < si ? 100 : k > si ? 0 : (100 * (i + 1)) / scene!.steps.length}%`;
      seg.classList.toggle('now', k === si);
    });
  }
  /** Go to a step of a scene, with everyone where the script would have them by then. */
  function seek(k: number, to: number): void {
    titleEl.classList.remove('on');
    open(Math.min(list.length - 1, Math.max(0, k)));
    const target = Math.min(scene!.steps.length - 1, Math.max(0, to));
    if (target === 0) return;
    clock = 3;
    shown = 1;
    const st = stage();
    for (let n = 0; n < target; n++) act(scene!.steps[n], st, true);
    begin(target);
  }
  function scrubTo(ev: PointerEvent): void {
    const segs = [...scrubEl.children] as HTMLElement[];
    const k = segs.findIndex((seg) => { const r = seg.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX <= r.right; });
    if (k < 0) return;
    const r = segs[k].getBoundingClientRect();
    const to = Math.floor(((ev.clientX - r.left) / r.width) * list[k].steps.length);
    if (k !== si || to !== i) seek(k, to);
  }
  /** The name of the scene under the pointer, above the bar. */
  function labelAt(ev: PointerEvent): void {
    const segs = [...scrubEl.children] as HTMLElement[];
    const k = segs.findIndex((seg) => { const r = seg.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX <= r.right; });
    if (k < 0) return;
    const sc = list[k];
    scrubLabel.textContent = `${k + 1}. ${sc.name}${film && sc.year ? ` · ${sc.year}` : ''}`;
    const box = root.getBoundingClientRect();
    const half = scrubLabel.offsetWidth / 2 + 8;
    scrubLabel.style.left = `${Math.min(box.width - half, Math.max(half, ev.clientX - box.left))}px`;
    scrubLabel.classList.add('on');
  }
  scrubEl.addEventListener('pointerdown', (ev) => { sound.unlock(); scrubEl.setPointerCapture(ev.pointerId); scrubTo(ev); labelAt(ev); });
  scrubEl.addEventListener('pointermove', (ev) => { labelAt(ev); if (ev.buttons & 1) scrubTo(ev); });
  scrubEl.addEventListener('pointerleave', () => scrubLabel.classList.remove('on'));

  function open(k: number): void {
    si = k;
    scene = list[si];
    const st = (() => { resize(); return stage(); })();
    clock = 0;
    veil = 0;
    shown = 0;
    insert = null;
    after = 'none';
    faceKey = '';
    sound.ambience(scene.props.includes('crowd') ? 'party' : soundOf(scene.set, scene.time));
    sound.music(scene.music || (film ? 'warm' : 'none'));
    endEl.hidden = true;
    titleEl.classList.remove('card');
    const bottles = scene.props.includes('bottles');
    const awayAtStart = scene.places.find((p) => p.who === 'THEM')?.stance === 'away';
    actors = scene.places.map((p) => {
      const home = p.x ?? st.spots[p.who] ?? 0;
      // Someone who walks in with two bottles hands one over; someone already sitting has their own.
      const bottle = bottles && (p.who === 'THEM' || (p.stance !== 'away' && !awayAtStart));
      return { key: p.who, mode: p.stance, off: home, to: home, home, leaving: false, face: null, bottle, sip: -9, emote: null, hold: '', slump: false, fast: false, turned: null };
    });
    begin(0);
  }

  const step = (): Step => scene!.steps[i];
  const lineDone = () => {
    const s = step();
    return s.t !== 'say' || t * TYPE_RATE >= s.text.length;
  };
  const moving = (s: Step): boolean => (s.t === 'enter' || s.t === 'leave' || s.t === 'walk') && s.wait && actorOf(s.who)?.mode === 'walking';
  function advance(): void {
    if (i < scene!.steps.length - 1) begin(i + 1);
    else if (step().t !== 'end' && after === 'none') {
      // The scene is over: to black, then the years between, then the next one.
      after = 'fade';
      afterT = 0;
      box.hidden = true;
      speaking = null;
    }
  }
  /** Space or a click: finish the line being typed, or move on. A pause can be cut short too. */
  function next(): void {
    if (after === 'between') { afterT = 99; return; }
    if (after !== 'none') return;
    const s = step();
    if (s.t === 'end') { t = Math.max(t, withoutTimes.last + 3); return; }
    if (s.t === 'say' && !lineDone()) { t = s.text.length / TYPE_RATE + 0.01; return; }
    if (moving(s)) {
      // Someone is walking: put them where they were going, and carry on.
      const a = actorOf((s as { who: string }).who)!;
      a.off = a.to;
      a.mode = a.leaving ? 'away' : 'standing';
      a.leaving = false;
    }
    advance();
  }

  /** The card between two scenes of a simulated life: how long passed, and how often the two saw each other in it. */
  function between(): { text: string; sub: string } {
    const a = list[si];
    const b = list[si + 1];
    const yrs = ctx.yearOf(b.week) - ctx.yearOf(a.week);
    const num = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];
    const text = `${num[yrs] ?? yrs} year${yrs === 1 ? '' : 's'}`;
    const weeks = view().data.arcs.people.find((p) => p.id === a.other)?.seenAt;
    if (!weeks || a.week < 0) return { text, sub: '' };
    const c = weeks.filter((w) => w > a.week && w < b.week).length;
    const name = person('THEM').name;
    return { text, sub: c === 0 ? `You and ${name} do not see each other once.` : `You and ${name} see each other ${c === 1 ? 'once' : `${c} times`}.` };
  }

  // ------------------------------------------------------------------ people

  /** Which way someone looks: where they are walking, where they were told to, at whoever is speaking, or at the nearest person. */
  function facing(a: Actor): Side {
    if (a.mode === 'walking') return a.to >= a.off ? 'right' : 'left';
    if (a.face) return a.face;
    const others = actors.filter((b) => b !== a && b.mode !== 'away');
    const talker = speaking && speaking !== a.key ? others.find((b) => b.key === speaking) : undefined;
    // Turn to whoever is speaking, and stay turned that way afterwards: turning back at once reads as a twitch.
    if (talker) a.turned = talker.off >= a.off ? 'right' : 'left';
    if (a.turned) return a.turned;
    const target = others.sort((p, q) => Math.abs(p.off - a.off) - Math.abs(q.off - a.off))[0];
    if (!target) return a.key === youKey() ? 'left' : 'right';
    return target.off >= a.off ? 'right' : 'left';
  }

  /** Draw one person at their place: sitting on the set's edge, or on their feet. */
  function actor(a: Actor, st: Stage): void {
    if (a.mode === 'away') return;
    const p = person(a.key);
    const lk = p.look;
    const s = sizeOf(p);
    const x = st.cx + a.off;
    const left = facing(a) === 'left';
    const k = left ? 0 : 1;
    sg.clearRect(0, 0, 48, 56);
    // In the scratch canvas the hip of someone sitting, or the feet of someone standing, is at (24, 40).
    if (a.mode === 'sitting') {
      // A taller person's extra height is in the legs, so their torso ends a row higher. Drawn that much
      // lower, the torso meets the thighs; otherwise a row of the narrow standing legs shows in between.
      const base = 47 + (lk.tall ?? 0);
      const breathe = !a.slump && Math.sin(clock * 0.9 + p.id * 2) > 0.96 ? 1 : 0;
      const opts = { pose: 'stand' as const, frame: Math.floor(clock * 2), outfit: 'casual' as const, grey: greyOf(p), flip: left, shut: a.slump, call: a.hold === 'call', phone: a.hold === 'phone' };
      // The bob: everything above the waist rises a pixel, and the bottom row of the torso stays where it
      // is, so the body stretches by a row and nothing is drawn twice or opens up underneath.
      // Slumped: forward and down, head on the desk.
      if (breathe) {
        sg.save();
        sg.beginPath();
        sg.rect(0, 39, 48, 1);
        sg.clip();
        drawPerson(sg, 24, base, lk, opts);
        sg.restore();
      }
      sg.save();
      sg.beginPath();
      sg.rect(0, 0, 48, 40 - breathe);
      sg.clip();
      drawPerson(sg, 24 + (a.slump ? (left ? -4 : 4) : 0), base - breathe + (a.slump ? 6 : 0), lk, opts);
      sg.restore();
      if (st.legs > 0) {
        const hang = scene!.set === 'pier' || scene!.set === 'steps';
        const len = Math.round(st.legs / s);
        if (hang) {
          // On an edge, facing out: legs straight down, one of them swinging.
          const swing = Math.sin(clock * 1.3 + k * 1.7) > 0.7 ? 1 : 0;
          const leg = (lx: number, n: number) => {
            sg.fillStyle = lk.pants;
            sg.fillRect(lx, 40, 2, n);
            if (lk.shorts) { sg.fillStyle = lk.skin; sg.fillRect(lx, 42, 2, n - 2); }
            sg.fillStyle = lk.shoes ?? '#15151a';
            sg.fillRect(lx, 40 + n, 3, 1);
          };
          leg(21, len);
          leg(25 + (k ? swing : 0), len - (k ? 0 : swing));
        } else {
          // On a seat, from the side: thighs forward, knees bent, feet on the floor.
          const d = left ? -1 : 1;
          const knee = d > 0 ? 29 : 17;
          // The thighs lie on top of the seat, so the whole person is drawn that much higher.
          // The body rests on the thighs: the thighs run forward under the torso, and the shins drop from the knee.
          const shinOf = (kx: number, dim: boolean) => {
            sg.fillStyle = lk.shorts ? lk.skin : lk.pants;
            sg.fillRect(kx, 43, 2, len);
            sg.fillStyle = lk.shoes ?? '#15151a';
            sg.fillRect(d > 0 ? kx : kx - 1, 43 + len, 3, 1);
            if (dim) { sg.fillStyle = 'rgba(0,0,0,0.3)'; sg.fillRect(kx - 1, 43, 4, len + 1); }
          };
          shinOf(knee - d * 3, true);
          sg.fillStyle = lk.pants;
          sg.fillRect(d > 0 ? 21 : 17, 40, 10, 3);
          shinOf(knee, false);
        }
      }
      if (a.bottle) {
        const up = clock - a.sip >= 0 && clock - a.sip < 1.6;
        sg.fillStyle = '#4f8a63';
        if (up) {
          sg.fillRect(k === 0 ? 19 : 27, 25, 2, 4);
          sg.fillStyle = lk.skin;
          sg.fillRect(k === 0 ? 18 : 28, 29, 2, 2);
        } else {
          const bx = k === 0 ? 16 : 30;
          sg.fillRect(bx, 35, 2, 4);
          sg.fillRect(bx, 33, 1, 2);
        }
      }
      held(a, left, 33);
      g.drawImage(scratch, 0, 0, 48, 56, Math.round(x - 24 * s), Math.round(st.seatY - (40 + lift(st)) * s), Math.round(48 * s), Math.round(56 * s));
    } else {
      drawPerson(sg, 24, 40, lk, { pose: a.mode === 'walking' ? 'walk' : 'stand', frame: Math.floor(clock * (a.fast ? 12 : 6)), outfit: 'casual', grey: greyOf(p), flip: left, call: a.hold === 'call', phone: a.hold === 'phone' });
      if (a.bottle && a.key === 'THEM') {
        sg.fillStyle = '#4f8a63';
        sg.fillRect(29, 31, 2, 4);
        sg.fillRect(32, 31, 2, 4);
      }
      held(a, left, 27);
      g.drawImage(scratch, 0, 0, 48, 56, Math.round(x - 24 * s), Math.round(st.standY - 40 * s), Math.round(48 * s), Math.round(56 * s));
    }
  }
  /** Something in the front hand, drawn on the scratch canvas at hand height `y`. */
  function held(a: Actor, left: boolean, y: number): void {
    if (!a.hold) return;
    const d = left ? -1 : 1;
    const hx = 24 + d * 7;
    // A phone is part of the sprite (the arm has to bend to hold it), so nothing is added here.
    if (a.hold === 'phone') return;
    if (a.hold === 'racket') {
      sg.fillStyle = '#2a2d33';
      sg.fillRect(hx, y - 3, 1, 7);
      sg.fillStyle = '#c44536';
      sg.fillRect(hx - 2, y - 11, 5, 8);
      sg.fillStyle = '#e9e2d2';
      sg.fillRect(hx - 1, y - 10, 3, 6);
    } else if (a.hold === 'flowers') {
      // A small bouquet in brown paper, held at the bottom of the paper, the heads up by the chest.
      const fx = 24 + d * 4;
      const fy = y + 2;
      sg.fillStyle = '#4f8a63';
      sg.fillRect(fx, fy - 2, 1, 2);
      sg.fillRect(fx - d, fy - 3, 1, 2);
      sg.fillStyle = '#c9a77c';
      sg.fillRect(fx - 1, fy, 3, 2);
      sg.fillRect(fx, fy + 2, 1, 1);
      sg.fillStyle = '#e0607e';
      sg.fillRect(fx - 1, fy - 4, 2, 2);
      sg.fillStyle = '#f7f1e6';
      sg.fillRect(fx + 1, fy - 5, 2, 2);
      sg.fillStyle = '#d93b4a';
      sg.fillRect(fx - d * 2, fy - 5, 2, 2);
    } else if (a.hold === 'cup') {
      sg.fillStyle = '#c44536';
      sg.fillRect(hx, y, 2, 3);
    }
  }
  /** How far a seated person is raised so that their thighs are on the seat, not in it. */
  const lift = (st: Stage): number => (st.legs > 0 && scene!.set !== 'pier' && scene!.set !== 'steps' ? 3 : 0);
  /** The top of someone's head on the canvas. */
  function headTop(a: Actor, st: Stage): number {
    const p = person(a.key);
    const s = sizeOf(p);
    const hs = p.look.hairStyle;
    const hair = hs === 6 ? 3 : hs === 8 ? 2 : hs === 5 || hs === 7 || hs === 9 ? 1 : 0;
    return Math.round((a.mode === 'sitting' ? st.seatY - (15 + lift(st)) * s : st.standY - 22 * s) - (p.look.tall ?? 0) - hair);
  }

  function draw(dt = 0): void {
    const st = stage();
    look(st, dt);
    const x0 = Math.round(pan);
    const env = { g, W, H, clock, time: scene!.time, props: scene!.props, city: cityNow() };
    drawBack(scene!.set, env, st);
    const late = standInFront(scene!.set);
    for (const a of actors) if (!late || a.mode === 'sitting') actor(a, st);
    drawFront(scene!.set, env, st);
    if (late) for (const a of actors) if (a.mode !== 'sitting') actor(a, st);

    for (const a of actors) {
      if (a.mode === 'away') continue;
      const x = Math.round(st.cx + a.off);
      const top = headTop(a, st);
      // A sign over someone's head, in a small speech bubble so it shows against any background.
      if (a.emote) {
        const age = clock - a.emote.t0;
        const rows = GLYPHS[a.emote.glyph];
        if (age > a.emote.s) a.emote = null;
        else if (rows) {
          const fade = Math.min(1, age * 5, (a.emote.s - age) * 3);
          const pop = age < 0.12 ? 1 : 0;
          const gw = rows[0].length;
          const gh = rows.length;
          const bw = gw + 6;
          const bh = gh + 4;
          const bx = x - Math.floor(bw / 2) + 5;
          const by = top - bh - 5 + pop;
          g.globalAlpha = fade;
          g.fillStyle = '#04060c';
          g.fillRect(bx, by - 1, bw, bh + 2);
          g.fillRect(bx - 1, by, bw + 2, bh);
          g.fillRect(bx + 2, by + bh + 1, 3, 1);
          g.fillRect(bx + 2, by + bh + 2, 2, 1);
          g.fillStyle = '#f7f3ea';
          g.fillRect(bx, by, bw, bh);
          g.fillRect(bx + 2, by + bh, 3, 1);
          g.fillRect(bx + 2, by + bh + 1, 1, 1);
          // Sleep drifts, a phone shakes, the rest hold still.
          const wob = a.emote.glyph === 'ring' ? Math.round(Math.sin(age * 40)) : 0;
          const drift = a.emote.glyph === 'z' ? Math.floor(age * 1.5) % 2 : 0;
          const ink = a.emote.glyph === 'heart' ? '#d6455a' : a.emote.glyph === 'idea' ? '#ffd23f' : a.emote.glyph === 'sweat' ? '#3b7fb0' : '#1b1d2a';
          drawGlyph(g, a.emote.glyph, bx + 3 + wob, by + 2 - drift, ink);
          g.globalAlpha = 1;
        }
      }
      // Breath in the cold.
      if (scene!.props.includes('breath') && a.mode !== 'walking') {
        const ph = (clock * 0.45 + person(a.key).id * 0.31) % 1;
        if (ph < 0.35) {
          const dir = facing(a) === 'left' ? -1 : 1;
          drawGlyph(g, 'puff', x + dir * (5 + Math.round(ph * 12)) - 2, top + 6 - Math.round(ph * 8), `rgba(230,236,244,${0.45 * (1 - ph / 0.35)})`);
        }
      }
    }
    // A small mark over whoever is speaking, so the face in the box has a body in the scene.
    // Not while a sign is over their head: the sign's bubble already marks them, and the two would overlap.
    const sp = speaking ? actorOf(speaking) : undefined;
    if (sp && sp.mode !== 'away' && !sp.emote) {
      const x = Math.round(st.cx + sp.off);
      const top = headTop(sp, st) - 6;
      // Light with a dark edge, so it shows on a pale wall as well as a night sky.
      const bob = Math.sin(clock * 4) > 0 ? 0 : 1;
      g.fillStyle = '#04060c';
      g.fillRect(x - 4, top - 2 + bob, 9, 3);
      g.fillRect(x - 3, top + 1 + bob, 7, 1);
      g.fillRect(x - 2, top + 2 + bob, 5, 1);
      g.fillRect(x - 1, top + 3 + bob, 3, 1);
      g.fillStyle = '#ffd166';
      g.fillRect(x - 3, top - 1 + bob, 7, 2);
      g.fillRect(x - 2, top + 1 + bob, 5, 1);
      g.fillRect(x - 1, top + 2 + bob, 3, 1);
    }
    // Dark at the edges, and in and out of black.
    const dim = V < W ? 8 : 18;
    for (let k = 0; k < dim; k += 2) {
      g.fillStyle = `rgba(4,6,12,${0.3 * (1 - k / dim)})`;
      g.fillRect(x0 + k, 0, 2, H);
      g.fillRect(x0 + V - k - 2, 0, 2, H);
    }
    if (insert) {
      const age = clock - insert.t0;
      if (age > insert.s) insert = null;
      else drawInsert(g, insert.name, Math.round(x0 + V / 2 - INSERT_W / 2), 12, clock, Math.min(1, age * 3, (insert.s - age) * 2), insert.who ? { ...person(insert.who).look, glasses: undefined } : undefined);
    }
    const v = Math.max(1 - shown, veil);
    if (v > 0) {
      g.fillStyle = `rgba(4,6,12,${v})`;
      g.fillRect(0, 0, W, H);
    }
  }

  function frame(dt: number): void {
    if (!on_ || waiting !== null || !scene) return;
    if (paused) { draw(); return; }
    t += dt;
    clock += dt;
    // Everyone who is walking keeps walking, whatever the script is doing.
    const speed = film ? 30 : 17;
    for (const a of actors) {
      if (a.mode !== 'walking') continue;
      const dir = a.to >= a.off ? 1 : -1;
      a.off += dir * dt * speed * (a.fast ? 2.6 : 1);
      if ((a.to - a.off) * dir <= 0) { a.off = a.to; a.mode = a.leaving ? 'away' : 'standing'; a.leaving = false; }
    }
    if (after === 'fade') {
      afterT += dt;
      veil = Math.min(1, Math.max(veil, afterT / 2.2));
      if (afterT >= 2.2) {
        titleEl.classList.remove('on');
        if (si >= list.length - 1) { leave(); return; }
        if (film) { open(si + 1); return; }
        after = 'between';
        afterT = 0;
        const b = between();
        titleEl.classList.remove('card');
        titleEl.querySelector('.film-title-text')!.textContent = b.text;
        titleEl.querySelector('.film-title-sub')!.textContent = b.sub;
        titleEl.classList.add('on');
      }
    } else if (after === 'between') {
      afterT += dt;
      if (afterT >= 5) {
        titleEl.classList.remove('on');
        open(si + 1);
        return;
      }
    } else {
      const s = step();
      // The picture stays black behind a title card, and comes up once it has gone.
      shown = s.t === 'title' ? 0 : Math.min(1, shown + dt / 2);
      if (s.t === 'card') veil = Math.min(0.86, veil + dt * 0.7);
      else if (s.t !== 'end' && veil > 0) veil = Math.max(0, veil - dt * 0.8);
      if (s.t === 'title' || s.t === 'card') { if (t >= s.hold) advance(); }
      else if (s.t === 'pause') { if (t >= s.s) advance(); }
      else if (s.t === 'enter' || s.t === 'leave' || s.t === 'walk') { if (!moving(s)) advance(); }
      else if (s.t === 'sit' || s.t === 'stand' || s.t === 'give') { if (t >= (film ? 0.7 : 1.2)) advance(); }
      else if (s.t === 'drink' || s.t === 'face' || s.t === 'emote' || s.t === 'hold' || s.t === 'pose' || s.t === 'show') advance();
      else if (s.t === 'say') {
        const n = Math.min(s.text.length, Math.floor(t * TYPE_RATE));
        if (n !== typed) {
          if (n > 0) {
            const voice = s.off ? film?.cast.get(s.who.toUpperCase())?.voice ?? 147 : person(s.as ?? s.who).voice;
            sound.blip(voice, s.text[n - 1], !!s.off);
          }
          typed = n;
          lineEl.textContent = s.text.slice(0, n);
        }
        paintFace();
        // A line stays up long enough to read twice, then the quiet after it.
        const read = s.text.length / TYPE_RATE + Math.max(1.4, s.text.split(' ').length * 0.3) + (s.after ?? 1);
        if (t >= read) advance();
      } else if (s.t === 'end') {
        veil = Math.min(0.92, veil + dt * 0.7);
        withoutLine.classList.toggle('on', t > 1 && t < withoutTimes.last);
        for (const c of without) {
          c.el.classList.toggle('on', t >= c.on);
          c.el.classList.toggle('gone', t >= c.off);
        }
        if (t >= withoutTimes.take && t < withoutTimes.last) withoutLine.textContent = `Take ${person(takenKey()).name} away.`;
        endText.classList.toggle('on', t >= withoutTimes.last);
        endActions.classList.toggle('on', t >= withoutTimes.last + 2.5);
      }
    }
    draw(dt);
  }

  root.addEventListener('click', (ev) => {
    sound.unlock();
    if (waiting !== null) { startWaiting(); return; }
    if ((ev.target as HTMLElement).closest('button, .film-scrub')) return;
    if (paused) { setPaused(false); return; }
    next();
  });
  function leave(): void {
    setPaused(false);
    sound.quiet();
    on_ = false;
    keepAwake();
    root.hidden = true;
    titleEl.classList.remove('on');
    on.done();
  }
  root.querySelector('.film-skip')!.addEventListener('click', leave);
  root.querySelector('.back')!.addEventListener('click', leave);
  seeBtn.addEventListener('click', () => {
    if (film) { leave(); return; }
    setPaused(false); sound.quiet(); on_ = false; keepAwake(); root.hidden = true; titleEl.classList.remove('on'); on.without();
  });
  root.querySelector('.again')!.addEventListener('click', () => { setPaused(false); open(0); });

  return {
    active: () => on_,
    start(scenes, from = 0, rev = false, cast) {
      if (!scenes.length) return;
      // Starting from a button is a click, which is what lets the browser play sound.
      sound.unlock();
      list = scenes;
      film = cast ?? null;
      review = rev;
      on_ = true;
      setPaused(false);
      const first = Math.min(scenes.length - 1, Math.max(0, from));
      // Started from a button there has already been a click. Reviewing goes straight in.
      waiting = rev || navigator.userActivation?.hasBeenActive ? null : first;
      gateEl.hidden = waiting === null;
      gateEl.querySelector('.film-title-text')!.textContent = cast?.title ?? scenes[first].name;
      gateEl.querySelector('.film-title-sub')!.textContent = cast?.about ?? '';
      keepAwake();
      root.hidden = false;
      titleEl.classList.remove('on');
      buildScrub();
      if (waiting === null) open(first);
    },
    stop() { waiting = null; setPaused(false); sound.quiet(); on_ = false; keepAwake(); root.hidden = true; },
    frame,
    next() { sound.unlock(); if (waiting !== null) startWaiting(); else if (paused) setPaused(false); else next(); },
    togglePause() { sound.unlock(); if (waiting !== null) startWaiting(); else setPaused(!paused); },
    toggleFullscreen: toggleFull,
    toggleSound() { sound.unlock(); sound.setMuted(!sound.isMuted()); showSound(); },
    jump(lines, scenes) {
      if (!on_ || waiting !== null || !scene) return;
      if (scenes) { seek(si + scenes, 0); return; }
      // By line: to the nearest step where something is said or shown. A walk, a pause or a sign over a head
      // moves on by itself, so stopping on one would only play it again.
      const stop = (sc: FilmScene, k: number) => { const t = sc.steps[k].t; return t === 'say' || t === 'title' || t === 'card' || t === 'end'; };
      let k = i + Math.sign(lines);
      while (k >= 0 && k < scene.steps.length && !stop(scene, k)) k += Math.sign(lines);
      if (k >= scene.steps.length) return;
      if (k >= 0) { seek(si, k); return; }
      if (si === 0) { seek(0, 0); return; }
      // Before the first line of a scene: the last line of the one before.
      const prev = list[si - 1];
      let last = prev.steps.length - 1;
      while (last > 0 && !stop(prev, last)) last--;
      seek(si - 1, last);
    },
    resize: () => { if (on_) resize(); },
  };
}
