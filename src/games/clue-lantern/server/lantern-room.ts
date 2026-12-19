import type { Server } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { CLUE_LIMIT, GUESS_LIMIT, lanternDefaults, type LanternSettings, type LanternReply,
  type LanternState, type LanternPrivate } from '../shared/lantern.js';
import { lanternWords, normalizeWord, type LanternWord } from './lantern-words.js';

type Phase = Exclude<LanternState['phase'], 'lobby' | 'finished'>;
type Result = NonNullable<NonNullable<LanternState['round']>['result']>;
type Group = { text: string; authors: string[]; shown: boolean };
interface Round {
  key: number;
  guesser: LobbyPlayer;
  word: LanternWord;
  phase: Phase;
  submissions: Map<string, string[]>;
  cards: Group[];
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
    if (round.phase === 'writing') openClues(round);
    else if (round.phase === 'guessing') resolve(round, 'timeout');
    return true;
  }

  function begin() {
    number++;
    round = {
      key: ++sequence, guesser: players[(number - 1) % players.length], word: deck[number - 1],
      phase: 'writing', submissions: new Map(), cards: [], points: 3, deadline: null, result: null,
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

  function openClues(current: Round) {
    const groups = new Map<string, Group>();
    for (const player of players) for (const text of current.submissions.get(player.id) ?? []) {
      const key = normalizeWord(text);
      const group = groups.get(key);
      if (group) group.authors.push(player.nickname);
      else groups.set(key, { text, authors: [player.nickname], shown: false });
    }
    const all = [...groups.values()];
    const unique = shuffled(all.filter(group => group.authors.length === 1), random);
    const repeat = shuffled(all.filter(group => group.authors.length > 1), random);
    current.cards = [...unique, ...repeat];
    if (!current.cards.length) return resolve(current, 'empty');
    if (!unique.length) {
      current.points = 2;
      repeat[0].shown = true;
    } else for (const group of unique.slice(0, 2)) group.shown = true;
    current.phase = 'guessing';
    arm(current, options.guessingMs ?? settings.guessing * 1000);
    push(true);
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
      clues: current.cards.map(group => ({ text: group.text, authors: group.authors, used: group.shown })) };
    push(true);
  }

  function clean(value: unknown, limit: number, pattern: RegExp) {
    if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
    const text = value.trim().normalize('NFC');
    return pattern.test(text) ? text : null;
  }

  function matches(word: LanternWord, text: string) {
    const key = normalizeWord(text);
    return word.accepted.some(answer => normalizeWord(answer) === key);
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
          if (matches(round.word, word)) return 'A clue cannot be the secret word or an accepted answer.';
          if (words.some(previous => normalizeWord(previous) === normalizeWord(word))) return 'Your two clues must be different.';
          words.push(word);
        }
        round.submissions.set(player.id, words);
        if (round.submissions.size === players.length - 1) openClues(round);
        else push(true);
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
        const guess = clean(request.guess, GUESS_LIMIT, /^\p{L}[\p{L}\p{M}]*(?:[ '’-]+\p{L}[\p{L}\p{M}]*)*$/u);
        if (!guess) return 'Enter an answer in English or Lithuanian.';
        resolve(round, matches(round.word, guess) ? 'correct' : 'wrong', guess);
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
    disconnected() { push(); },
    canForgetPlayers: () => !match,
    forgetPlayer() { /* The platform owns lobby identities. */ },
    dispose: reset,
  };
}
