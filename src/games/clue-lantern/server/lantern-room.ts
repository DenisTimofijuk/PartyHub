import type { Server } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { CLUE_LIMIT, lanternDefaults, type LanternSettings, type LanternReply,
  type LanternState, type LanternPrivate, type LanternClue, type LanternReviewGroup } from '../shared/lantern.js';
import { cleanGuess, lanternWords, matchesAnswer, normalizeWord, type LanternWord } from './lantern-words.js';

type Phase = Exclude<LanternState['phase'], 'lobby' | 'finished'>;
type Result = NonNullable<NonNullable<LanternState['round']>['result']>;
type Card = { text: string; clues: LanternClue[]; manual: boolean; shown: boolean };
interface Review {
  // Manual groups are partitions of immutable automatic groups, so splitting cannot break exact matches.
  base: LanternClue[][];
  groups: number[][];
  revision: number;
  ready: Set<string>;
}
interface Round {
  key: number;
  guesser: LobbyPlayer;
  word: LanternWord;
  phase: Phase;
  submissions: Map<string, string[]>;
  review: Review | null;
  cards: Card[];
  points: number;
  deadline: number | null;
  result: Result | null;
}

function shuffled<T>(values: readonly T[], random: () => number): T[] {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function readSettings(value: LanternSettings | null | undefined): LanternSettings | null {
  if (!value || ![1, 2, 3].includes(value.turns) || ![30, 45, 60].includes(value.writing)
    || ![30, 45, 60].includes(value.guessing) || !['easy', 'mixed', 'hard'].includes(value.difficulty)) return null;
  return { turns: value.turns, writing: value.writing, guessing: value.guessing, difficulty: value.difficulty };
}

// Optional short durations and deterministic draws are used only by local verification.
export interface LanternTestOptions {
  writingMs?: number;
  guessingMs?: number;
  random?: () => number;
}

export function attachLanternRoom(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string,
  online: () => LobbyPlayer[], options: LanternTestOptions = {}): LobbyGame {
  const random = options.random ?? Math.random;
  let settings: LanternSettings = { ...lanternDefaults };
  let match: LanternState['match'] = null;
  let round: Round | null = null;
  let players: LobbyPlayer[] = [];
  let deck: LanternWord[] = [];
  let number = 0;
  let sequence = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slots = () => players.length <= 4 ? 2 : 1;
  const phase = (): LanternState['phase'] => round?.phase ?? (match ? 'finished' : 'lobby');
  const nextReveal = (): 'one' | 'all' | null => !round || round.phase !== 'guessing'
    || round.cards.every(card => card.shown) ? null : round.points === 3 ? 'one' : 'all';

  function snapshot(): LanternState {
    return {
      phase: phase(), settings, match, serverNow: Date.now(),
      roster: (match ? players : online()).map(player => ({
        id: player.id, nickname: player.nickname, online: player.sockets.size > 0,
        submitted: round?.submissions.has(player.id) ?? false,
        ...(round?.review ? { ready: round.review.ready.has(player.id) && player.sockets.size > 0 } : {}),
      })),
      round: round ? {
        key: round.key, number, guesser: round.guesser.id, deadline: round.deadline,
        cards: round.cards.map(({ shown, text }, index) => shown ? { index, text } : { index }),
        points: round.points, nextReveal: nextReveal(), result: round.result,
      } : null,
    };
  }

  function privateFor(player: LobbyPlayer): LanternPrivate | null {
    if (!round || round.phase === 'result' || !players.includes(player)) return null;
    const { key, guesser, word, phase, submissions } = round;
    if (player === guesser) return { key, role: 'guesser' };
    if (round.review) return { key, role: 'writer', target: { en: word.en, lt: word.lt },
      review: { revision: round.review.revision, groups: privateGroups(round.review), ready: round.review.ready.has(player.id) } };
    if (phase !== 'writing') return null;
    return { key, role: 'writer', target: { en: word.en, lt: word.lt },
      slots: slots(), submitted: submissions.get(player.id) ?? [] };
  }

  function push(sendPrivate = false) {
    io.to(watchers).emit('lantern:state', snapshot());
    if (sendPrivate) for (const player of players) {
      const state = privateFor(player);
      for (const id of player.sockets) io.to(id).emit('lantern:private', state);
    }
  }

  function clearTimer() { clearTimeout(timer); timer = undefined; }
  function arm(current: Round, duration: number) {
    clearTimer();
    current.deadline = Date.now() + duration;
    const tick = () => {
      if (round !== current || current.deadline === null) return;
      if (!expire()) timer = setTimeout(tick, Math.max(1, current.deadline - Date.now()));
    };
    timer = setTimeout(tick, duration);
  }

  function expire() {
    if (!round || round.deadline === null || Date.now() < round.deadline) return false;
    if (round.phase === 'writing') startReview(round);
    else if (round.phase === 'guessing') resolve(round, 'timeout');
    return true;
  }

  function begin() {
    number++;
    round = {
      key: ++sequence, guesser: players[(number - 1) % players.length], word: deck[number - 1],
      phase: 'writing', submissions: new Map(), review: null, cards: [], points: 3, deadline: null, result: null,
    };
    arm(round, options.writingMs ?? settings.writing * 1000);
    push(true);
  }

  function reset() {
    clearTimer();
    match = round = null;
    players = [];
    deck = [];
    number = 0;
  }

  function reviewGroups(review: Review) {
    return review.groups.map(ids => ({ id: ids[0], clues: ids.flatMap(id => review.base[id]), manual: ids.length > 1 }));
  }

  function privateGroups(review: Review): LanternReviewGroup[] {
    return reviewGroups(review).map(({ id, clues, manual }) => ({
      id, manual, words: [...new Set(clues.map(clue => clue.text))], repeated: clues.length > 1,
    }));
  }

  function startReview(current: Round) {
    const groups = new Map<string, LanternClue[]>();
    for (const player of players) for (const text of current.submissions.get(player.id) ?? []) {
      const key = normalizeWord(text);
      const clue = { text, author: player.nickname };
      const group = groups.get(key);
      if (group) group.push(clue);
      else groups.set(key, [clue]);
    }
    const base = [...groups.values()];
    if (!base.length) return resolve(current, 'empty');
    clearTimer();
    current.deadline = null;
    current.phase = 'review';
    current.review = { base, groups: base.map((_, id) => [id]), revision: 0, ready: new Set() };
    push(true);
  }

  function openClues(current: Round, review: Review) {
    // Use one existing spelling per card. The full authored set is only public in results.
    const all: Card[] = reviewGroups(review).map(({ clues, manual }) => ({ clues, manual, text: clues[0].text, shown: false }));
    const unique = shuffled(all.filter(group => group.clues.length === 1), random);
    const repeat = shuffled(all.filter(group => group.clues.length > 1), random);
    current.cards = [...unique, ...repeat];
    current.review = null;
    if (!unique.length) {
      current.points = 2;
      repeat[0].shown = true;
    } else for (const group of unique.slice(0, 2)) group.shown = true;
    current.phase = 'guessing';
    arm(current, options.guessingMs ?? settings.guessing * 1000);
    push(true);
  }

  function finishIfReady() {
    const current = round;
    if (!current?.review) return false;
    const review = current.review;
    const connected = players.filter(player => player !== current.guesser && player.sockets.size > 0);
    if (!connected.length || !connected.every(player => review.ready.has(player.id))) return false;
    openClues(current, review);
    return true;
  }

  function resolve(current: Round, outcome: Result['outcome'], guess: string | null = null) {
    if (!match || current.phase === 'result') return;
    clearTimer();
    current.phase = 'result';
    current.deadline = null;
    const earned = outcome === 'correct' ? current.points : 0;
    match = { ...match, score: match.score + earned, correct: match.correct + Number(earned > 0),
      full: match.full + Number(earned === 3) };
    current.result = { target: { en: current.word.en, lt: current.word.lt }, outcome, guess, earned,
      clues: current.cards.map(({ text, clues, manual, shown }) => ({ text, clues, manual, used: shown })) };
    push(true);
  }

  function clean(value: unknown, limit: number, pattern: RegExp) {
    if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
    const text = value.trim().normalize('NFC');
    return pattern.test(text) ? text : null;
  }

  return {
    attach(socket, member) {
      let last = -Infinity;
      function act(reply: (result: LanternReply) => void, operation: () => string | void) {
        if (typeof reply !== 'function') return;
        expire();
        const now = performance.now();
        if (now - last < 120) return reply({ ok: false, message: 'Please wait a moment.' });
        last = now;
        const message = operation();
        reply(message ? { ok: false, message } : { ok: true });
      }
      const hostOnly = 'Only the host can do that.';
      const stale = 'That action is not available in this round.';
      socket.on('lantern:settings', (value, reply) => act(reply, () => {
        if (!socket.data.host) return hostOnly;
        if (match) return stale;
        const updated = readSettings(value);
        if (!updated) return 'Choose one of the listed settings.';
        settings = updated;
        push();
      }));
      socket.on('lantern:start', reply => act(reply, () => {
        if (!socket.data.host) return hostOnly;
        if (round) return stale;
        const roster = online();
        if (roster.length < 3 || roster.length > 8) return 'Clue Lantern needs 3–8 connected players.';
        players = shuffled(roster, random);
        deck = shuffled(lanternWords.filter(word => settings.difficulty === 'mixed' || word.difficulty === settings.difficulty), random);
        number = 0;
        match = { key: ++sequence, rounds: players.length * settings.turns, score: 0, correct: 0, full: 0 };
        begin();
      }));
      socket.on('lantern:lobby', reply => act(reply, () => {
        if (!socket.data.host) return hostOnly;
        if (phase() !== 'finished') return stale;
        reset();
        push();
      }));
      socket.on('lantern:next', (request, reply) => act(reply, () => {
        if (!socket.data.host) return hostOnly;
        if (!round || round.phase !== 'result' || request?.key !== round.key || !match) return stale;
        if (number === match.rounds) {
          round = null;
          deck = [];
          push(true);
        } else begin();
      }));
      socket.on('lantern:clues', (request, reply) => act(reply, () => {
        const player = member();
        if (!round || round.phase !== 'writing' || request?.key !== round.key || !player
          || player === round.guesser || !players.includes(player) || round.submissions.has(player.id)) return stale;
        const clues = request.clues;
        if (!Array.isArray(clues) || clues.length !== slots()) return 'Enter a clue in each field.';
        const words: string[] = [];
        for (const clue of clues) {
          const word = clean(clue, CLUE_LIMIT, /^\p{L}[\p{L}\p{M}]*$/u);
          if (!word) return 'Use one word per clue, with letters only.';
          if (matchesAnswer(round.word, word)) return 'A clue cannot be the secret word or an accepted answer.';
          if (words.some(previous => normalizeWord(previous) === normalizeWord(word))) return 'Your two clues must be different.';
          words.push(word);
        }
        round.submissions.set(player.id, words);
        if (round.submissions.size === players.length - 1) startReview(round);
        else push(true);
      }));
      function reviewingWriter(key: number | undefined) {
        const player = member();
        return round?.review && round.key === key && player && player !== round.guesser && players.includes(player)
          ? { review: round.review, player } : null;
      }
      const reviewChanged = 'The groups changed. Check them and try again.';
      socket.on('lantern:review-edit', (request, reply) => act(reply, () => {
        const context = reviewingWriter(request?.key);
        if (!context) return stale;
        const { review } = context;
        if (request.revision !== review.revision) return reviewChanged;
        if (request.action === 'group') {
          if (!Array.isArray(request.ids) || request.ids.length < 2 || request.ids.length > review.groups.length) return stale;
          const selected = new Set(request.ids);
          const groups = review.groups.filter(ids => selected.has(ids[0]));
          if (selected.size !== request.ids.length || groups.length !== selected.size) return stale;
          review.groups = [...review.groups.filter(ids => !selected.has(ids[0])), groups.flat().sort((a, b) => a - b)];
        } else if (request.action === 'split') {
          const group = review.groups.find(ids => ids[0] === request.id);
          if (!group || group.length < 2) return stale;
          review.groups = [...review.groups.filter(ids => ids !== group), ...group.map(id => [id])];
        } else return stale;
        review.groups.sort((a, b) => a[0] - b[0]);
        review.revision++;
        review.ready.clear();
        push(true);
      }));
      socket.on('lantern:review-ready', (request, reply) => act(reply, () => {
        const context = reviewingWriter(request?.key);
        if (!context || typeof request.ready !== 'boolean') return stale;
        const { review, player } = context;
        if (request.revision !== review.revision) return reviewChanged;
        if (request.ready) review.ready.add(player.id);
        else review.ready.delete(player.id);
        if (!finishIfReady()) push(true);
      }));
      socket.on('lantern:review-finish', (request, reply) => act(reply, () => {
        if (!socket.data.host) return hostOnly;
        if (!round?.review || request?.key !== round.key) return stale;
        openClues(round, round.review);
      }));
      socket.on('lantern:reveal', (request, reply) => act(reply, () => {
        if (!round || round.phase !== 'guessing' || request?.key !== round.key || request.points !== round.points
          || member() !== round.guesser) return stale;
        const reveal = nextReveal();
        if (!reveal) return stale;
        if (reveal === 'one') round.cards.find(card => !card.shown)!.shown = true;
        else for (const card of round.cards) card.shown = true;
        round.points--;
        push();
      }));
      socket.on('lantern:guess', (request, reply) => act(reply, () => {
        if (!round || round.phase !== 'guessing' || request?.key !== round.key || member() !== round.guesser) return stale;
        if (request.guess === null) return resolve(round, 'pass');
        const guess = cleanGuess(request.guess);
        if (!guess) return 'Enter an answer in English or Lithuanian.';
        resolve(round, matchesAnswer(round.word, guess) ? 'correct' : 'wrong', guess);
      }));
    },
    watch(socket) { expire(); socket.emit('lantern:state', snapshot()); },
    admit(player) {
      if (match && (!player || !players.includes(player))) {
        return 'A match is in progress. Join when the host returns to the lobby.';
      }
      if (!match && online().length >= 8) return 'This room already has eight connected players.';
    },
    joined(socket, player, wasOffline) {
      expire();
      if (wasOffline) push();
      socket.emit('lantern:state', snapshot());
      socket.emit('lantern:private', privateFor(player));
    },
    disconnected() { if (!finishIfReady()) push(); },
    canForgetPlayers: () => !match,
    forgetPlayer() { /* The platform owns lobby identities. */ },
    dispose: reset,
  };
}
