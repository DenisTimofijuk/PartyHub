import { randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { PICTURE_MIN_PLAYERS, isPictureTeam, picturesReady, type PicturePhase, type PictureAssignment, type PictureKey, type PictureReply, type PictureSetup, type PictureTeam, type PicturesJoinOptions } from '../shared/codenames-pictures.js';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyPlayer, SocketData } from '../../../server/lobby.js';
import type { PicturesDeck } from './pictures-deck.js';
import { PicturesRound } from './pictures-round.js';
import { generatePictureKey } from './pictures-key.js';

type SetupSocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
type Member = { player: LobbyPlayer; team: PictureTeam };

export function attachPicturesSetup(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string, deck: PicturesDeck) {
  let phase: PicturePhase = 'setup';
  // Distinguish stale intents even when the new round has matching turn/step numbers.
  let roundId = 1;
  let key: PictureKey | undefined;
  let round: PicturesRound | undefined;
  let clock: ReturnType<typeof setTimeout> | undefined;
  const members = new Map<string, Member>();
  const spymaster: Record<PictureTeam, string | undefined> = { red: undefined, blue: undefined };

  const role = ({ player, team }: Member): PictureAssignment['role'] => spymaster[team] === player.id ? 'spymaster' : 'operative';
  const assignment = (member: Member): PictureAssignment => ({ id: member.player.id, team: member.team, role: role(member) });
  const fail = (message: string): PictureReply => ({ ok: false, message });

  const playerSockets = (player: LobbyPlayer) =>
    [...player.sockets].filter(id => io.sockets.sockets.get(id)?.data.host === false);

  function snapshot(): PictureSetup {
    const setup: PictureSetup = { phase, roundId, pictureCount: deck.count, red: { players: [], ready: false }, blue: { players: [], ready: false } };
    for (const member of members.values()) {
      const connected = playerSockets(member.player).length > 0;
      const assigned = role(member);
      // During play keep the entire locked roster visible, even when a player drops.
      if (phase === 'playing' || connected || assigned === 'spymaster') {
        setup[member.team].players.push({ nickname: member.player.nickname, role: assigned, connected });
      }
    }
    for (const team of [setup.red, setup.blue]) {
      team.ready = team.players.some(player => player.connected && player.role === 'spymaster')
        && team.players.some(player => player.connected && player.role === 'operative');
    }
    return setup;
  }

  function publish() {
    io.to(watchers).emit('pictures:setup', snapshot());
  }

  function syncOperatives() {
    if (!round) return false;
    const team = round.activeTeam;
    const voters = [...members.values()]
      .filter(member => member.team === team && role(member) === 'operative'
        && playerSockets(member.player).length > 0)
      .map(({ player: { id, nickname } }) => ({ id, nickname }));
    return round.setOperatives(voters);
  }

  function playSnapshot(now: number) {
    const view = round!.snapshot(now);
    const team = [...members.values()].filter(member => member.team === view.activeTeam);
    const needed = view.stage === 'clue' ? team.filter(member => role(member) === 'spymaster')
      : view.stage === 'guess' && !view.votes.length ? team.filter(member => role(member) === 'operative') : [];
    const waitingFor = needed.filter(member => !playerSockets(member.player).length).map(member => member.player.nickname);
    return waitingFor.length ? { ...view, waitingFor } : view;
  }

  function publishPlay() {
    clearTimeout(clock);
    clock = undefined;
    if (!round) return;
    const current = round;
    const now = performance.now();
    io.to(watchers).emit('pictures:play', playSnapshot(now));
    const deadline = round.deadline;
    if (deadline === null) return;
    const remaining = deadline - now;
    const next = remaining <= 0 ? 1 : remaining - (Math.ceil(remaining / 1000) - 1) * 1000;
    clock = setTimeout(() => {
      if (round !== current) return;
      syncOperatives(); // Revalidate the electorate against current room membership.
      if (current.commitDue(performance.now())) syncOperatives(); // The active team may have changed.
      publishPlay();
    }, Math.max(1, Math.ceil(next))).unref();
  }

  function clearRound() {
    clearTimeout(clock);
    clock = undefined;
    round = undefined;
    key = undefined;
  }

  // Never send the key through the public watchers room or include it in a snapshot/ack.
  function sendKey(socket: SetupSocket, member: Member) {
    if (phase === 'playing' && key && !socket.data.host
      && member.player.sockets.has(socket.id) && role(member) === 'spymaster') {
      socket.emit('pictures:key', key);
    }
  }

  function sendStartingKeys() {
    for (const id of Object.values(spymaster)) {
      const member = id ? members.get(id) : undefined;
      if (!member) continue;
      for (const socketId of member.player.sockets) {
        const recipient = io.sockets.sockets.get(socketId);
        if (recipient) sendKey(recipient, member);
      }
    }
  }

  function release(member: Member) {
    if (role(member) === 'spymaster') spymaster[member.team] = undefined;
  }

  function publishAssignment(member: Member) {
    io.to([...member.player.sockets]).emit('pictures:assignment', assignment(member));
  }

  function changed(member: Member) {
    publishAssignment(member);
    publish();
  }

  return {
    register(player: LobbyPlayer, { team }: PicturesJoinOptions) {
      if (phase !== 'setup') return 'The game has already started. New players cannot join this round.';
      if (!isPictureTeam(team)) return 'Choose Red or Blue to join.';
      members.set(player.id, { player, team });
    },
    attach(socket: SetupSocket, currentPlayer: () => LobbyPlayer | undefined) {
      let windowEnd = 0;
      let actions = 0;
      // The socket only acts on its own registered identity. Role changes are synchronous.
      function allowAction() {
        const now = performance.now();
        if (now >= windowEnd) {
          windowEnd = now + 1000;
          actions = 0;
        }
        return ++actions <= 12;
      }
      function currentMember() {
        const player = currentPlayer();
        return player && members.get(player.id);
      }
      const isHostDisplay = () => socket.data.host && socket.rooms.has(watchers) && !currentPlayer();
      socket.on('pictures:randomize', (requestedRound, reply) => {
        if (typeof reply !== 'function') return;
        if (!isHostDisplay()) return reply(fail('Only the host display can randomize teams.'));
        if (requestedRound !== roundId) return reply(fail('That lobby is no longer current.'));
        if (phase !== 'setup') return reply(fail('Teams and roles are locked.'));
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        const connected = [...members.values()].filter(member => playerSockets(member.player).length > 0);
        if (connected.length < PICTURE_MIN_PLAYERS) return reply(fail('Connect at least four players to randomize teams.'));

        for (let i = connected.length - 1; i > 0; i--) {
          const j = randomInt(i + 1);
          [connected[i], connected[j]] = [connected[j], connected[i]];
        }
        const redSize = Math.floor(connected.length / 2) + (connected.length % 2 ? randomInt(2) : 0);
        connected.forEach((member, i) => { member.team = i < redSize ? 'red' : 'blue'; });
        // The first player in each shuffled team is a uniformly random spymaster.
        // Overwriting both seats also clears any disconnected player's old spymaster role.
        spymaster.red = connected[0].player.id;
        spymaster.blue = connected[redSize].player.id;
        connected.forEach(publishAssignment);
        publish();
        reply({ ok: true });
      });
      socket.on('pictures:start', (requestedRound, reply) => {
        if (typeof reply !== 'function') return;
        if (!isHostDisplay()) {
          return reply(fail('Only the host display can start the game.'));
        }
        if (requestedRound !== roundId) return reply(fail('That lobby is no longer current.'));
        if (phase !== 'setup') return reply(fail('The game has already started.'));
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        if (!picturesReady(snapshot())) return reply(fail('Both teams must be ready before starting.'));
        key = generatePictureKey();
        round = new PicturesRound(key, roundId, deck.draw());
        phase = 'playing';
        publish();
        sendStartingKeys();
        syncOperatives();
        publishPlay();
        reply({ ok: true });
      });
      socket.on('pictures:lobby', (requestedRound, reply) => {
        if (typeof reply !== 'function') return;
        if (!isHostDisplay()) return reply(fail('Only the host display can return to the lobby.'));
        if (requestedRound !== roundId || !round || (!round.finished && !playSnapshot(performance.now()).waitingFor?.length)) return reply(fail('This game has not finished.'));
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        clearRound();
        roundId++;
        phase = 'setup';
        publish();
        reply({ ok: true });
      });
      socket.on('pictures:clue', (intent, reply) => {
        if (typeof reply !== 'function') return;
        const member = currentMember();
        if (!round || socket.data.host || !member || role(member) !== 'spymaster' || member.team !== round.activeTeam) {
          return reply(fail('Only the active spymaster can give a clue.'));
        }
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        const error = round.submitClue(intent);
        if (error) return reply(fail(error));
        publishPlay();
        reply({ ok: true });
      });
      socket.on('pictures:select', (intent, reply) => {
        if (typeof reply !== 'function') return;
        const member = currentMember();
        if (!round || socket.data.host || !member || role(member) !== 'operative' || member.team !== round.activeTeam) {
          return reply(fail('Only active-team operatives can make a choice.'));
        }
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        const error = round.select(member.player.id, intent, performance.now());
        if (error) return reply(fail(error));
        publishPlay();
        reply({ ok: true });
      });
      socket.on('pictures:team', (intent, reply) => {
        if (typeof reply !== 'function') return;
        if (phase !== 'setup') return reply(fail('Teams and roles are locked.'));
        if (intent?.roundId !== roundId) return reply(fail('That lobby is no longer current.'));
        const member = currentMember();
        const { team } = intent;
        if (!member || !isPictureTeam(team)) return reply(fail('Join the lobby and choose Red or Blue.'));
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        if (team !== member.team) {
          release(member);
          member.team = team;
          changed(member);
        }
        reply({ ok: true });
      });
      socket.on('pictures:spymaster', (intent, reply) => {
        if (typeof reply !== 'function') return;
        if (phase !== 'setup') return reply(fail('Teams and roles are locked.'));
        if (intent?.roundId !== roundId) return reply(fail('That lobby is no longer current.'));
        const member = currentMember();
        const { claim } = intent;
        if (socket.data.host || !member || typeof claim !== 'boolean') {
          return reply(fail('Join a team from a player device to change your role.'));
        }
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        const isSpymaster = role(member) === 'spymaster';
        if (claim !== isSpymaster) {
          const holder = spymaster[member.team];
          const assigned = holder ? members.get(holder) : undefined;
          if (claim && assigned && playerSockets(assigned.player).length) {
            return reply(fail('Your team already has a connected spymaster.'));
          }
          spymaster[member.team] = claim ? member.player.id : undefined;
          changed(member);
        }
        reply({ ok: true });
      });
    },
    watch(socket: SetupSocket) {
      socket.emit('pictures:setup', snapshot());
      if (round) socket.emit('pictures:play', playSnapshot(performance.now()));
    },
    joined(socket: SetupSocket, player: LobbyPlayer, wasOffline: boolean) {
      const member = members.get(player.id)!;
      socket.emit('pictures:assignment', assignment(member));
      sendKey(socket, member);
      if (wasOffline || (!socket.data.host && playerSockets(player).length === 1)) publish();
      const changed = syncOperatives();
      if (round && (changed || wasOffline || (!socket.data.host && playerSockets(player).length === 1))) publishPlay();
    },
    disconnected(_socket: SetupSocket, player: LobbyPlayer) {
      if (!playerSockets(player).length) {
        publish();
        syncOperatives();
        if (round) publishPlay();
      }
    },
    canForgetPlayers: () => phase === 'setup',
    forgetPlayer(id: string) {
      const member = members.get(id);
      if (member) release(member);
      members.delete(id);
    },
    dispose() {
      clearRound();
      members.clear();
      spymaster.red = spymaster.blue = undefined;
    },
  };
}
