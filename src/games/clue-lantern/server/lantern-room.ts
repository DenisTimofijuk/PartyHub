import type { Server } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { CLUE_LIMIT, LANTERN_TEAMS, LANTERN_MINUTES, lanternDefaults, type LanternSettings, type LanternReply,
  type LanternState, type LanternPrivate, type LanternClue, type LanternReviewGroup, type LanternLaneView,
  type LanternRoundView, type LanternTeam, type LanternMember } from '../shared/lantern.js';
import { cleanGuess, lanternWords, matchesAnswer, normalizeWord, type LanternWord } from './lantern-words.js';

type Phase = Exclude<LanternLaneView['phase'], 'waiting'>;
type Result = NonNullable<LanternRoundView['result']>;
interface Review {
  // Manual groups partition immutable automatic groups: splitting never breaks exact matches.
  base: LanternClue[][];
  groups: number[][];
  revision: number;
  approvals: Set<string>;
}
interface Round {
  key: number;
  guesser: LobbyPlayer;
  word: LanternWord;
  phase: Phase;
  submissions: Map<string, string[]>;
  review: Review | null;
  groups: Result['clues'];
  deadline: number | null;
  pausedMs?: number;
  result: Result | null;
  nextVotes: Set<string>;
}
interface Lane {
  players: LobbyPlayer[];
  cursor: number;
  number: number;
  score: number;
  round: Round | null;
}
interface Battle {
  key: number;
  deadline: number;
  finished: boolean;
  teams: Record<LanternTeam, Lane>;
}

const connected = (player: LobbyPlayer) => player.sockets.size > 0;
const slots = (lane: Lane) => lane.players.length <= 4 ? 2 : 1;
const createLane = (players: LobbyPlayer[]): Lane => ({ players, cursor: 0, number: 0, score: 0, round: null });

function shuffled<T>(values: readonly T[], random: () => number): T[] {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function readSettings(value: LanternSettings | null | undefined): LanternSettings | null {
  if (!value || (value.mode !== 'cooperative' && value.mode !== 'battle') || !LANTERN_MINUTES.includes(value.minutes)
    || ![1, 2, 3].includes(value.turns) || ![30, 45, 60].includes(value.writing)
    || ![30, 45, 60].includes(value.guessing) || !['easy', 'mixed', 'hard'].includes(value.difficulty)) return null;
  return { mode: value.mode, minutes: value.minutes, turns: value.turns, writing: value.writing,
    guessing: value.guessing, difficulty: value.difficulty };
}

export interface LanternTestOptions {
  writingMs?: number;
  guessingMs?: number;
  battleMs?: number;
  random?: () => number;
  now?: () => number;
}

export function attachLanternRoom(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string,
  online: () => LobbyPlayer[], options: LanternTestOptions = {}): LobbyGame {
  const random = options.random ?? Math.random;
  const now = options.now ?? (() => performance.timeOrigin + performance.now());
  let settings: LanternSettings = { ...lanternDefaults };
  let coop: { key: number; rounds: number; lane: Lane } | null = null;
  let battle: Battle | null = null;
  const choices = new Map<string, LanternTeam>();
  let deck: LanternWord[] = [];
  const used = new Set<LanternWord>();
  let sequence = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armed = Infinity;

  const lanes = () => battle ? [battle.teams.red, battle.teams.blue] : coop ? [coop.lane] : [];
  const members = () => lanes().flatMap(lane => lane.players);
  const laneFor = (player?: LobbyPlayer) => player && lanes().find(lane => lane.players.includes(player));

  function roster(players: LobbyPlayer[], round?: Round | null): LanternMember[] {
    return players.map(player => {
      const team = settings.mode === 'battle' ? choices.get(player.id) : undefined;
      return {
        id: player.id, nickname: player.nickname, online: connected(player),
        submitted: round?.submissions.has(player.id) ?? false,
        ...(round?.review ? { approved: round.review.approvals.has(player.id) && connected(player) } : {}),
        ...(team ? { team } : {}),
      };
    });
  }

  function laneView(lane: Lane): LanternLaneView {
    const round = lane.round;
    return {
      phase: round?.phase ?? 'waiting', roster: roster(lane.players, round),
      round: round ? {
        key: round.key, number: lane.number, guesser: round.guesser.id, deadline: round.deadline,
        ...(round.pausedMs === undefined ? {} : { pausedMs: Math.min(round.pausedMs, Math.max(0, (battle?.deadline ?? Infinity) - now())) }),
        cards: round.phase === 'guessing' ? round.groups.filter(group => !group.eliminated).map(group => group.text) : [],
        result: round.result,
        ...(round.phase === 'result' ? { next: nextProgress(lane, round) } : {}),
      } : null,
    };
  }

  function snapshot(player?: LobbyPlayer): LanternState {
    const base = { settings, serverNow: now(), round: null, match: null };
    const ownRound = laneFor(player)?.round;
    const vote = player && ownRound?.phase === 'result' ? { nextVoted: ownRound.nextVotes.has(player.id) } : {};
    if (battle) {
      const team = player && laneFor(player) ? choices.get(player.id) : undefined;
      const own = team && !battle.finished ? laneView(battle.teams[team]) : undefined;
      // Displays see both public lanes. Player sockets get only their lane, never the opponent's review
      // progress, clues or result audit. Results and rosters are public on the shared display.
      const views = battle.finished ? {} : player ? (team ? { [team]: own } : {})
        : { red: laneView(battle.teams.red), blue: laneView(battle.teams.blue) };
      return { ...base, ...vote, phase: battle.finished ? 'finished' : own?.phase ?? 'battle',
        roster: own?.roster ?? roster(members()), round: own?.round ?? null, team,
        battle: { key: battle.key, deadline: battle.finished ? null : battle.deadline, teams: views,
          scores: { red: battle.teams.red.score, blue: battle.teams.blue.score },
          members: { red: battle.teams.red.players.map(p => p.nickname), blue: battle.teams.blue.players.map(p => p.nickname) },
        },
      };
    }
    if (coop) {
      const { key, rounds, lane } = coop;
      const view = laneView(lane);
      return { ...base, ...view, ...vote, phase: lane.round?.phase ?? 'finished',
        match: { key, rounds, score: lane.score, correct: lane.score } };
    }
    return { ...base, phase: 'lobby', roster: roster(online()), team: player && settings.mode === 'battle' ? choices.get(player.id) : undefined };
  }

  function privateFor(player: LobbyPlayer): LanternPrivate | null {
    if (battle?.finished) return null;
    const lane = laneFor(player);
    const round = lane?.round;
    if (!lane || !round || round.phase === 'result') return null;
    const { key, guesser, word, phase, submissions } = round;
    if (player === guesser) return { key, role: 'guesser' };
    if (round.review) return { key, role: 'writer', target: { en: word.en, lt: word.lt },
      review: { revision: round.review.revision, groups: privateGroups(round.review), approved: round.review.approvals.has(player.id) } };
    if (phase !== 'writing') return battle ? { key, role: 'writer' } : null;
    return { key, role: 'writer', target: { en: word.en, lt: word.lt },
      slots: slots(lane), submitted: submissions.get(player.id) ?? [] };
  }

  function push(sendPrivate = false) {
    const viewers = battle || settings.mode === 'battle' || coop?.lane.round?.phase === 'result' ? online() : [];
    io.to(watchers).except(viewers.flatMap(player => [...player.sockets])).emit('lantern:state', snapshot());
    for (const player of viewers) io.to([...player.sockets]).emit('lantern:state', snapshot(player));
    if (sendPrivate) for (const player of members()) {
      if (connected(player)) io.to([...player.sockets]).emit('lantern:private', privateFor(player));
    }
  }

  function arm() {
    const due = Math.min(battle && !battle.finished ? battle.deadline : Infinity,
      ...lanes().map(lane => lane.round?.deadline ?? Infinity));
    if (timer !== undefined && due === armed) return;
    clearTimeout(timer);
    armed = due;
    timer = Number.isFinite(due) ? setTimeout(() => {
      timer = undefined;
      tick();
    }, Math.max(1, due - now())).unref() : undefined;
  }

  function phaseFor(round: Round, phase: Phase, duration?: number) {
    round.phase = phase;
    round.pausedMs = undefined;
    round.deadline = duration === undefined ? null : Math.min(now() + duration, battle?.deadline ?? Infinity);
  }

  function begin(lane: Lane) {
    if (battle && (now() >= battle.deadline || lane.players.filter(connected).length < 2)) return false;
    const reserved = lanes().filter(other => other !== lane).map(other => other.round?.word);
    const available = deck.filter(word => !reserved.includes(word));
    const word = available.find(candidate => !used.has(candidate))
      ?? available[Math.floor(random() * available.length)];
    if (!word) return false;
    let index = lane.cursor;
    if (battle) while (!connected(lane.players[index])) index = (index + 1) % lane.players.length;
    lane.cursor = (index + 1) % lane.players.length;
    lane.number++;
    used.add(word);
    const round: Round = { key: ++sequence, guesser: lane.players[index], word, phase: 'writing',
      submissions: new Map(), review: null, groups: [], deadline: null, result: null, nextVotes: new Set() };
    lane.round = round;
    phaseFor(round, 'writing', options.writingMs ?? settings.writing * 1000);
    return true;
  }

  function reset() {
    coop = battle = null;
    deck = [];
    used.clear();
    arm();
  }

  function reviewGroups(review: Review) {
    return review.groups.map(ids => ({ id: ids[0], clues: ids.flatMap(id => review.base[id]), manual: ids.length > 1 }));
  }

  function privateGroups(review: Review): LanternReviewGroup[] {
    return reviewGroups(review).map(({ id, clues, manual }) => ({
      id, manual, words: [...new Set(clues.map(clue => clue.text))], repeated: clues.length > 1,
    }));
  }

  function startReview(lane: Lane, current: Round) {
    const groups = new Map<string, LanternClue[]>();
    for (const player of lane.players) for (const text of current.submissions.get(player.id) ?? []) {
      const key = normalizeWord(text);
      const clue = { text, author: player.nickname };
      const group = groups.get(key);
      if (group) group.push(clue);
      else groups.set(key, [clue]);
    }
    const base = [...groups.values()];
    if (!base.length) return resolve(lane, current, 'empty');
    const review = { base, groups: base.map((_, id) => [id]), revision: 0, approvals: new Set<string>() };
    if (battle && current.submissions.size === 1) return openClues(lane, current, review);
    phaseFor(current, 'review');
    current.review = review;
  }

  function finishWritingIfReady(lane: Lane) {
    const round = lane.round;
    if (round?.phase !== 'writing' || !round.submissions.size) return;
    const complete = battle
      ? lane.players.every(player => player === round.guesser || !connected(player) || round.submissions.has(player.id))
      : round.submissions.size === lane.players.length - 1;
    if (complete) startReview(lane, round);
  }

  // Freeze only the local guessing allowance. Competitive match time still runs.
  function syncGuesser(round: Round) {
    if (round.phase !== 'guessing') return false;
    const time = now();
    if (!connected(round.guesser) && round.deadline !== null && time < round.deadline) {
      round.pausedMs = round.deadline - time;
      round.deadline = null;
      return true;
    }
    if (connected(round.guesser) && round.pausedMs !== undefined) {
      round.deadline = Math.min(time + round.pausedMs, battle?.deadline ?? Infinity);
      round.pausedMs = undefined;
      return true;
    }
    return false;
  }

  function openClues(lane: Lane, current: Round, review: Review) {
    current.groups = shuffled(reviewGroups(review).map(({ clues, manual }) => ({
      text: clues[0].text, clues, manual, eliminated: clues.length > 1,
    })), random);
    current.review = null;
    if (current.groups.every(group => group.eliminated)) return resolve(lane, current, 'all-eliminated');
    phaseFor(current, 'guessing', options.guessingMs ?? settings.guessing * 1000);
    syncGuesser(current);
  }

  function finishReviewIfApproved(lane: Lane) {
    const current = lane.round;
    if (!current?.review) return;
    const review = current.review;
    const writers = lane.players.filter(player => player !== current.guesser && connected(player));
    if (writers.length && writers.every(player => review.approvals.has(player.id))) openClues(lane, current, review);
  }

  function resolve(lane: Lane, round: Round, outcome: Result['outcome'], guess: string | null = null) {
    const earned = Number(outcome === 'correct');
    lane.score += earned;
    round.result = { target: { en: round.word.en, lt: round.word.lt }, outcome, guess, earned, clues: round.groups };
    phaseFor(round, 'result');
  }

  function nextProgress(lane: Lane, round: Round) {
    const voters = lane.players.filter(connected);
    return { ready: voters.filter(player => round.nextVotes.has(player.id)).length, total: voters.length };
  }

  function advanceIfUnanimous(lane: Lane) {
    const round = lane.round;
    if (round?.phase !== 'result' || (battle && now() >= battle.deadline)) return false;
    const { ready, total } = nextProgress(lane, round);
    if (ready !== total || total < (battle ? 2 : 1)) return false;
    if (coop && lane.number === coop.rounds) {
      lane.round = null;
      deck = [];
      used.clear();
      return true;
    }
    return begin(lane);
  }

  function tick() {
    let changed = false;
    if (battle && !battle.finished && now() >= battle.deadline) {
      battle.finished = true;
      for (const lane of lanes()) lane.round = null;
      deck = [];
      used.clear();
      changed = true;
    } else if (!battle?.finished) for (const lane of lanes()) {
      const round = lane.round;
      if (round && round.deadline !== null && now() >= round.deadline) {
        if (battle && now() >= battle.deadline) return tick();
        if (round.phase === 'writing') startReview(lane, round);
        else if (round.phase === 'guessing') resolve(lane, round, 'timeout');
        changed = true;
      } else if (round && syncGuesser(round)) changed = true;
      else if (battle && !round) {
        if (begin(lane)) changed = true;
      }
    }
    if (battle && !battle.finished && now() >= battle.deadline) return tick();
    arm();
    if (changed) push(true);
  }

  function gameChanged() { arm(); push(true); }

  function stillLive(lane: Lane, round: Round) {
    const time = now();
    if ((battle && time >= battle.deadline) || (round.deadline !== null && time >= round.deadline)) {
      tick();
      return false;
    }
    return lane.round === round && round.pausedMs === undefined;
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
        tick();
        const now = performance.now();
        if (now - last < 120) return reply({ ok: false, message: 'Please wait a moment.' });
        last = now;
        const message = operation();
        reply(message ? { ok: false, message } : { ok: true });
      }
      const host = () => socket.data.host && socket.rooms.has(watchers) && !member();
      const lane = () => laneFor(member());
      const hostOnly = 'Only the host can do that.';
      const stale = 'That action is not available in this round.';
      socket.on('lantern:settings', (value, reply) => act(reply, () => {
        if (!host()) return hostOnly;
        if (coop || battle) return stale;
        const updated = readSettings(value);
        if (!updated) return 'Choose one of the listed settings.';
        settings = updated;
        push();
      }));
      socket.on('lantern:team', (team, reply) => act(reply, () => {
        const player = member();
        if (!player || socket.data.host || coop || battle || settings.mode !== 'battle') return stale;
        if (!LANTERN_TEAMS.includes(team)) return 'Choose Red or Blue.';
        choices.set(player.id, team);
        push();
      }));
      socket.on('lantern:shuffle', reply => act(reply, () => {
        if (!host()) return hostOnly;
        if (coop || battle || settings.mode !== 'battle') return stale;
        const players = online();
        if (players.length < 4 || players.length > 8) return 'Connect 4–8 players before shuffling.';
        const redCount = Math.floor(players.length / 2) + (players.length % 2 ? Math.floor(random() * 2) : 0);
        shuffled(players, random).forEach((player, index) => choices.set(player.id, index < redCount ? 'red' : 'blue'));
        push();
      }));
      socket.on('lantern:start', reply => act(reply, () => {
        if (!host()) return hostOnly;
        if (coop?.lane.round || (battle && !battle.finished)) return stale;
        const roster = online();
        if (settings.mode === 'battle') {
          const red = battle?.teams.red.players ?? roster.filter(player => choices.get(player.id) === 'red');
          const blue = battle?.teams.blue.players ?? roster.filter(player => choices.get(player.id) === 'blue');
          if (red.length < 2 || blue.length < 2 || (!battle && red.length + blue.length !== roster.length)
            || red.length + blue.length > 8) return 'Assign every player, with at least two on each team.';
          battle = { key: ++sequence, deadline: now() + (options.battleMs ?? settings.minutes * 60_000),
            finished: false, teams: { red: createLane(shuffled(red, random)), blue: createLane(shuffled(blue, random)) } };
        } else {
          if (roster.length < 3 || roster.length > 8) return 'Clue Lantern needs 3–8 connected players.';
          coop = { key: ++sequence, rounds: roster.length * settings.turns, lane: createLane(shuffled(roster, random)) };
        }
        deck = shuffled(lanternWords.filter(word => settings.difficulty === 'mixed' || word.difficulty === settings.difficulty), random);
        used.clear();
        for (const current of lanes()) begin(current);
        gameChanged();
      }));
      socket.on('lantern:lobby', reply => act(reply, () => {
        if (!host()) return hostOnly;
        if (!battle?.finished && (!coop || (coop.lane.round && coop.lane.round.pausedMs === undefined))) return stale;
        reset();
        push();
      }));
      socket.on('lantern:next-vote', (request, reply) => act(reply, () => {
        const player = member();
        const current = lane();
        const round = current?.round;
        if (!player || socket.data.host || !current || round?.phase !== 'result' || request?.key !== round.key
          || typeof request.ready !== 'boolean' || !stillLive(current, round)) return stale;
        if (round.nextVotes.has(player.id) === request.ready) return 'That vote is already recorded.';
        if (request.ready) round.nextVotes.add(player.id);
        else round.nextVotes.delete(player.id);
        advanceIfUnanimous(current);
        gameChanged();
      }));
      socket.on('lantern:clues', (request, reply) => act(reply, () => {
        const player = member();
        const current = lane();
        const round = current?.round;
        if (!round || !current || round.phase !== 'writing' || request?.key !== round.key || !player
          || player === round.guesser || round.submissions.has(player.id)) return stale;
        const clues = request.clues;
        if (!Array.isArray(clues) || clues.length !== slots(current)) return 'Enter a clue in each field.';
        const words: string[] = [];
        for (const clue of clues) {
          const word = clean(clue, CLUE_LIMIT, /^\p{L}[\p{L}\p{M}]*$/u);
          if (!word) return 'Use one word per clue, with letters only.';
          if (matchesAnswer(round.word, word)) return 'A clue cannot be the secret word or an accepted answer.';
          if (words.some(previous => normalizeWord(previous) === normalizeWord(word))) return 'Your two clues must be different.';
          words.push(word);
        }
        if (!stillLive(current, round)) return stale;
        round.submissions.set(player.id, words);
        finishWritingIfReady(current);
        gameChanged();
      }));
      function reviewingWriter(key: number | undefined) {
        const player = member();
        const current = lane();
        const round = current?.round;
        return current && round?.review && round.key === key && player && player !== round.guesser
          && stillLive(current, round) ? { review: round.review, player, current } : null;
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
        review.approvals.clear();
        push(true);
      }));
      socket.on('lantern:review-approve', (request, reply) => act(reply, () => {
        const context = reviewingWriter(request?.key);
        if (!context || typeof request.approved !== 'boolean') return stale;
        const { review, player, current } = context;
        if (request.revision !== review.revision) return reviewChanged;
        if (review.approvals.has(player.id) === request.approved) return 'That approval is already recorded.';
        if (request.approved) review.approvals.add(player.id);
        else review.approvals.delete(player.id);
        finishReviewIfApproved(current);
        gameChanged();
      }));
      socket.on('lantern:review-finish', (request, reply) => act(reply, () => {
        if (!host()) return hostOnly;
        const current = lanes().find(value => value.round?.key === request?.key);
        const round = current?.round;
        if (!current || !round?.review || !stillLive(current, round)) return stale;
        openClues(current, round, round.review);
        gameChanged();
      }));
      socket.on('lantern:guess', (request, reply) => act(reply, () => {
        const current = lane();
        const round = current?.round;
        if (!current || !round || round.phase !== 'guessing' || request?.key !== round.key || member() !== round.guesser) return stale;
        const guess = request.guess === null ? null : cleanGuess(request.guess);
        if (!guess && request.guess !== null) return 'Enter an answer in English or Lithuanian.';
        const outcome = guess === null ? 'pass' : matchesAnswer(round.word, guess) ? 'correct' : 'wrong';
        if (!stillLive(current, round)) return stale;
        resolve(current, round, outcome, guess);
        gameChanged();
      }));
    },
    watch(socket) {
      tick();
      socket.emit('lantern:state', snapshot(online().find(player => player.sockets.has(socket.id))));
    },
    admit(player) {
      if ((coop || battle) && !laneFor(player)) {
        return 'A match is in progress. Join when the host returns to the lobby.';
      }
      if (!coop && !battle && online().length >= 8) return 'This room already has eight connected players.';
    },
    joined(socket, player, wasOffline) {
      tick();
      const current = laneFor(player);
      if (wasOffline && current && advanceIfUnanimous(current)) gameChanged();
      else if (wasOffline) push();
      socket.emit('lantern:state', snapshot(player));
      socket.emit('lantern:private', privateFor(player));
    },
    disconnected(_socket, player) {
      tick();
      const current = laneFor(player);
      if (current) {
        if (battle && !connected(player) && player !== current.round?.guesser) finishWritingIfReady(current);
        finishReviewIfApproved(current);
        advanceIfUnanimous(current);
      }
      gameChanged();
    },
    canForgetPlayers: () => !coop && !battle,
    forgetPlayer(id) { choices.delete(id); },
    dispose() { reset(); choices.clear(); },
  };
}
