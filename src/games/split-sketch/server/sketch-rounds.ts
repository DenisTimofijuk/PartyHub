import { randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { MAX_SKETCH_PLAYERS, MIN_SKETCH_PLAYERS, MIN_SKETCH_BATTLE_PLAYERS, MIN_SKETCH_TEAM_PLAYERS, SKETCH_MINUTES, SKETCH_TEAMS,
  type BattleState, type SketchMinutes, type SketchMode, type SketchReply, type SketchState,
  type SketchTeam, type SketchTeamStatus } from '../shared/sketch.js';
import { createSketchLane, fail, remaining, shuffle, type SketchDurations, type SketchLane, type Target } from './sketch-round.js';
export type { SketchDurations } from './sketch-round.js';

const defaultDurations: SketchDurations = { drawing: 90_000, guessing: 30_000 };
const opponent = (team: SketchTeam): SketchTeam => team === 'red' ? 'blue' : 'red';
type Team = { members: LobbyPlayer[]; lane: SketchLane };
type Battle = {
  id: string;
  due: number;
  finished: boolean;
  teams: Record<SketchTeam, Team>;
};

export function attachSketchRounds(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string,
  roster: () => LobbyPlayer[], targets: Target[], durations: SketchDurations = defaultDurations): LobbyGame {
  const playerSockets = (player: LobbyPlayer) =>
    [...player.sockets].filter(id => io.sockets.sockets.get(id)?.data.host === false);
  const connected = (player: LobbyPlayer) => playerSockets(player).length > 0;
  const players = () => roster().filter(connected);
  let coop: { id: string; length: number; lane: SketchLane } | undefined;
  let mode: SketchMode = 'cooperative';
  let minutes: SketchMinutes = 7;
  const choices = new Map<string, SketchTeam>();
  let battle: Battle | undefined;
  let clock: ReturnType<typeof setTimeout> | undefined;
  let armedDue = Infinity;
  const resultMs = durations.result ?? 3000;

  const teamFor = (player: LobbyPlayer): SketchTeam | null => battle
    ? SKETCH_TEAMS.find(team => battle!.teams[team].members.includes(player)) ?? null
    : choices.get(player.id) ?? null;
  function laneFor(player: LobbyPlayer | undefined) {
    if (!player) return undefined;
    if (!battle) return coop?.lane;
    const team = teamFor(player);
    return !battle.finished && team ? battle.teams[team].lane : undefined;
  }

  function coopState(): SketchState {
    if (!coop) return { phase: 'lobby' };
    const { id: gameId, length: totalRounds, lane } = coop;
    const view = lane.view();
    if (!view) return { phase: 'lobby', resume: { gameId, totalRounds, number: lane.counted + 1, score: lane.score } };
    const roster = [...new Set([...lane.participants(), ...players()])].map(player => ({ nickname: player.nickname, connected: connected(player) }));
    if (view.phase === 'result') {
      const { remainingMs: _, ...result } = view;
      return { ...result, gameId, totalRounds, roster };
    }
    return { ...view, gameId, totalRounds, roster };
  }

  const scores = (current: Battle) => ({ red: current.teams.red.lane.score, blue: current.teams.blue.lane.score });
  function battleState(): BattleState {
    if (!battle) return { phase: 'lobby', mode, minutes,
      roster: players().map(player => ({ nickname: player.nickname, team: teamFor(player) })) };
    if (battle.finished) {
      const nicknames = (team: SketchTeam) => battle!.teams[team].members.map(player => player.nickname);
      return { phase: 'finished', gameId: battle.id, scores: scores(battle),
        members: { red: nicknames('red'), blue: nicknames('blue') } };
    }
    const view = ({ lane }: Team) => lane.view(battle!.due)
      ?? { phase: 'waiting' as const, number: lane.counted + 1, score: lane.score };
    const presence = ({ members }: Team) => members.map(player => ({ nickname: player.nickname, connected: connected(player) }));
    return { phase: 'playing', gameId: battle.id, remainingMs: remaining(battle.due),
      teams: { red: view(battle.teams.red), blue: view(battle.teams.blue) },
      roster: { red: presence(battle.teams.red), blue: presence(battle.teams.blue) } };
  }

  function privateStatus(player: LobbyPlayer): SketchTeamStatus {
    const team = teamFor(player);
    if (!battle) return { phase: 'lobby', mode, team };
    return battle.finished ? { phase: 'finished', team, scores: scores(battle) } : { phase: 'playing', team };
  }
  const roleFor = (player: LobbyPlayer, restoreDraft = false) => laneFor(player)
    ?.roleFor(player, (battle ?? coop)!.id, restoreDraft, battle?.due, coop?.length) ?? null;
  function notifyRole(player: LobbyPlayer) {
    const recipients = playerSockets(player);
    if (recipients.length) io.to(recipients).emit('sketch:role', roleFor(player));
  }
  function notifyTeam(player: LobbyPlayer) {
    const recipients = playerSockets(player);
    if (recipients.length) io.to(recipients).emit('sketch:team-status', privateStatus(player));
  }
  const publishBattle = () => io.to(watchers).emit('sketch:battle', battleState());
  const publishRound = () => battle ? publishBattle() : io.to(watchers).emit('sketch:state', coopState());

  function publishPresence(player: LobbyPlayer) {
    const lane = laneFor(player);
    if (lane?.updatePresence()) {
      armClock();
      lane.participants().forEach(notifyRole);
    }
    if (!battle || (!battle.finished && teamFor(player))) publishBattle();
    if (!battle && lane?.round) publishRound();
  }

  function armClock() {
    const due = battle ? (battle.finished ? Infinity : Math.min(battle.due,
      ...SKETCH_TEAMS.map(team => battle!.teams[team].lane.round?.step.due ?? Infinity)))
      : coop?.lane.round?.step.due ?? Infinity;
    if (due === armedDue && clock !== undefined) return;
    clearTimeout(clock);
    clock = undefined;
    armedDue = due;
    if (Number.isFinite(due)) {
      clock = setTimeout(() => {
        clock = undefined;
        tick();
      }, Math.max(1, remaining(due))).unref();
    }
  }

  function startTeam(current: Battle, team: SketchTeam) {
    if (performance.now() >= current.due) return false;
    const { lane, members } = current.teams[team];
    // Reservation includes a round whose answer is still visible during results.
    const reserved = current.teams[opponent(team)].lane.round?.target;
    return lane.start(members, targets.filter(target => target !== reserved));
  }

  function tick() {
    if (battle && !battle.finished && performance.now() >= battle.due) {
      battle.finished = true;
      for (const team of SKETCH_TEAMS) battle.teams[team].lane.clear();
      armClock();
      publishBattle();
      players().forEach(player => { notifyTeam(player); notifyRole(player); });
      return;
    }
    const changed = new Set<LobbyPlayer>();
    let progressed = false;
    function advance(lane: SketchLane, team?: SketchTeam) {
      const step = lane.round?.step;
      if (!step || performance.now() < step.due) return;
      if (step.phase === 'drawing') lane.reveal(true);
      else if (step.phase === 'guessing') lane.finish('guessing-timeout', team ? resultMs : Infinity);
      else if (team) {
        lane.clear();
        startTeam(battle!, team);
      }
      progressed = true;
      (team ? battle!.teams[team].members : lane.participants()).forEach(player => changed.add(player));
    }
    if (battle && !battle.finished) {
      for (const team of SKETCH_TEAMS) {
        if (performance.now() >= battle.due) return tick();
        const lane = battle.teams[team].lane;
        if (lane.round) advance(lane, team);
        else if (startTeam(battle, team)) {
          progressed = true;
          lane.participants().forEach(player => changed.add(player));
        }
      }
      if (performance.now() >= battle.due) return tick();
    } else if (coop) advance(coop.lane);
    armClock();
    if (progressed) {
      publishRound();
      changed.forEach(notifyRole);
    }
  }

  function start(): SketchReply {
    const active = players();
    if (battle || coop?.lane.round) return fail('A round is already active.');
    if (mode === 'battle') {
      const red = active.filter(player => choices.get(player.id) === 'red');
      const blue = active.filter(player => choices.get(player.id) === 'blue');
      if (active.length > MAX_SKETCH_PLAYERS || red.length < MIN_SKETCH_TEAM_PLAYERS
        || blue.length < MIN_SKETCH_TEAM_PLAYERS || red.length + blue.length !== active.length) {
        return fail('Assign every connected player, with at least two on each team.');
      }
      const mostDrawers = Math.max(red.length, blue.length) - 1;
      // Either lane must have a compatible target even while the other lane holds a reservation.
      if (targets.filter(target => target.parts.length >= mostDrawers).length < 2) {
        return fail('Two different compatible targets are required.');
      }
      battle = { id: randomUUID(), due: performance.now() + (durations.battle ?? minutes * 60_000),
        finished: false, teams: {
          red: { members: red, lane: createSketchLane(connected, durations) },
          blue: { members: blue, lane: createSketchLane(connected, durations) },
        } };
      active.forEach(notifyTeam);
      tick();
      return { ok: true };
    }
    return startCoop(active);
  }

  function startCoop(active = players()): SketchReply {
    if (active.length < MIN_SKETCH_PLAYERS || active.length > MAX_SKETCH_PLAYERS) return fail('Connect 2–8 players to start a round.');
    const current = coop ?? { id: randomUUID(), length: active.length, lane: createSketchLane(connected, durations) };
    if (!current.lane.start(active, targets)) return fail('No target has enough parts for this group.');
    coop = current;
    armClock();
    publishRound();
    active.forEach(notifyRole);
    return { ok: true };
  }

  function clearGame() {
    coop = battle = undefined;
    armClock();
  }

  return {
    attach(socket, member) {
      const host = () => socket.data.host && socket.rooms.has(watchers) && !member();
      const player = () => socket.data.host ? undefined : member();
      socket.on('sketch:settings', (value, reply) => {
        if (typeof reply !== 'function') return;
        if (!host() || coop || battle) return reply(fail('Only the host can change settings in the lobby.'));
        if ((value?.mode !== 'cooperative' && value?.mode !== 'battle') || !SKETCH_MINUTES.includes(value?.minutes)) {
          return reply(fail('Choose a mode and 5, 7 or 10 minutes.'));
        }
        mode = value.mode;
        minutes = value.minutes;
        publishBattle();
        players().forEach(notifyTeam);
        reply({ ok: true });
      });
      socket.on('sketch:team', (team, reply) => {
        if (typeof reply !== 'function') return;
        const who = player();
        if (!who || coop || battle || mode !== 'battle') return reply(fail('Choose your team in the Team Battle lobby.'));
        if (!SKETCH_TEAMS.includes(team)) return reply(fail('Choose Red or Blue.'));
        choices.set(who.id, team);
        publishBattle();
        notifyTeam(who);
        reply({ ok: true });
      });
      socket.on('sketch:shuffle', reply => {
        if (typeof reply !== 'function') return;
        if (!host() || coop || battle || mode !== 'battle') return reply(fail('Only the host can shuffle teams in the lobby.'));
        const active = players();
        if (active.length < MIN_SKETCH_BATTLE_PLAYERS || active.length > MAX_SKETCH_PLAYERS) {
          return reply(fail('Connect 4–8 players before shuffling.'));
        }
        const redCount = Math.floor(active.length / 2) + (active.length % 2 ? randomInt(2) : 0);
        shuffle(active).forEach((who, index) => choices.set(who.id, index < redCount ? 'red' : 'blue'));
        publishBattle();
        active.forEach(notifyTeam);
        reply({ ok: true });
      });
      socket.on('sketch:start', reply => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can start a round.'));
        reply(start());
      });
      socket.on('sketch:next', (id, reply) => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can advance the round.'));
        tick();
        const round = coop?.lane.round;
        if (round?.step.phase !== 'result' || round.id !== id) return reply(fail('Wait for the current round result.'));
        if (coop!.lane.counted >= coop!.length) return reply(fail('Return to the lobby to play again.'));
        reply(startCoop());
      });
      socket.on('sketch:reset', (id, reply) => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can reset the round.'));
        tick();
        const lane = coop?.lane;
        if (!lane?.round || lane.round.id !== id) return reply(fail('That round is no longer active.'));
        if (lane.round.step.phase === 'result') return reply(fail('This round has finished.'));
        const previous = lane.participants();
        lane.clear();
        armClock();
        previous.forEach(notifyRole);
        publishRound();
        reply({ ok: true });
      });
      socket.on('sketch:lobby', (id, reply) => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can end the game.'));
        if ((!coop && !battle) || (battle ?? coop)!.id !== id) return reply(fail('That game is no longer active.'));
        clearGame();
        players().forEach(who => { notifyTeam(who); notifyRole(who); });
        publishRound();
        publishBattle();
        reply({ ok: true });
      });

      // The request names only the round. The authenticated identity selects its lane.
      const live = (lane: SketchLane, step: NonNullable<SketchLane['round']>['step']) => () => {
        if ((battle && performance.now() >= battle.due) || performance.now() >= step.due) {
          tick();
          return false;
        }
        return lane.round?.step === step && !(step.phase === 'guessing' && step.pausedMs !== undefined);
      };
      socket.on('sketch:draft', payload => {
        tick();
        const who = player(), lane = laneFor(who), step = lane?.round?.step;
        if (lane && step) lane.draft(who, payload?.roundId, payload?.strokes, live(lane, step));
      });
      let rejected: { id: string; retryAfter: number } | undefined;
      socket.on('sketch:submit', (payload, reply) => {
        if (typeof reply !== 'function') return;
        tick();
        const who = player(), lane = laneFor(who), round = lane?.round;
        if (!lane || !round || !who) return reply(fail('You are not assigned to draw in this round.'));
        const step = round.step;
        const firstSubmission = lane.drawingPresence(who);
        const outcome = lane.submit(who, payload?.roundId, payload?.strokes, live(lane, step), invalid => {
          if (invalid) rejected = { id: round.id, retryAfter: performance.now() + 150 };
          return rejected?.id === round.id && performance.now() < rejected.retryAfter;
        });
        if (outcome.ok && firstSubmission) {
          armClock();
          if (round.step !== step) lane.participants().forEach(notifyRole);
          else if (step.phase === 'drawing') notifyRole(who);
          publishRound();
        }
        reply(outcome);
      });
      socket.on('sketch:answer', (payload, reply) => {
        if (typeof reply !== 'function') return;
        tick();
        const who = player(), lane = laneFor(who), step = lane?.round?.step;
        if (!lane || !step) return reply(fail('Only the current guesser can answer.'));
        const outcome = lane.answer(who, payload?.roundId, payload?.text, live(lane, step), battle ? resultMs : Infinity);
        if (outcome.ok && outcome.correct) {
          armClock();
          publishRound();
          lane.participants().forEach(notifyRole);
        }
        reply(outcome);
      });
    },
    watch(socket) {
      tick();
      socket.emit('sketch:state', coopState());
      socket.emit('sketch:battle', battleState());
    },
    joined(socket, who, wasOffline) {
      tick();
      if (wasOffline || (!socket.data.host && playerSockets(who).length === 1)) publishPresence(who);
      if (!socket.data.host) socket.emit('sketch:team-status', privateStatus(who));
      socket.emit('sketch:role', socket.data.host ? null : roleFor(who, true));
    },
    disconnected(_socket, who) {
      tick();
      if (!connected(who)) publishPresence(who);
    },
    canForgetPlayers: () => !coop?.lane.round && !battle,
    forgetPlayer(id) { choices.delete(id); coop?.lane.forget(id); },
    dispose() { clearGame(); choices.clear(); },
  };
}
