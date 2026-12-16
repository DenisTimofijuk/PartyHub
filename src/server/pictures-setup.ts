import type { Server, Socket } from 'socket.io';
import { isPictureTeam, type PictureAssignment, type PictureReply, type PictureSetup, type PictureTeam } from '../shared/codenames-pictures.js';
import type { ClientEvents, JoinRequest, ServerEvents } from '../shared/lobby.js';
import type { LobbyPlayer, SocketData } from './lobby.js';

type SetupSocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
type Member = { player: LobbyPlayer; team: PictureTeam };

export function attachPicturesSetup(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string) {
  const members = new Map<string, Member>();
  const spymaster: Record<PictureTeam, string | undefined> = { red: undefined, blue: undefined };

  const role = ({ player, team }: Member): PictureAssignment['role'] => spymaster[team] === player.id ? 'spymaster' : 'operative';
  const assignment = (member: Member): PictureAssignment => ({ team: member.team, role: role(member) });
  const fail = (message: string): PictureReply => ({ ok: false, message });

  function snapshot(): PictureSetup {
    const setup: PictureSetup = { red: { players: [], ready: false }, blue: { players: [], ready: false } };
    for (const member of members.values()) {
      const connected = member.player.sockets.size > 0;
      const assigned = role(member);
      // Keep a vacant-but-reserved spymaster visible; reconnecting operatives return to the roster.
      if (connected || assigned === 'spymaster') {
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

  function release(member: Member) {
    if (role(member) === 'spymaster') spymaster[member.team] = undefined;
  }

  function changed(member: Member) {
    io.to([...member.player.sockets]).emit('pictures:assignment', assignment(member));
    publish();
  }

  return {
    register(player: LobbyPlayer, { team }: JoinRequest) {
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
      socket.on('pictures:team', (team, reply) => {
        if (typeof reply !== 'function') return;
        const member = currentMember();
        if (!member || !isPictureTeam(team)) return reply(fail('Join the lobby and choose Red or Blue.'));
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        if (team !== member.team) {
          release(member);
          member.team = team;
          changed(member);
        }
        reply({ ok: true });
      });
      socket.on('pictures:spymaster', (claim, reply) => {
        if (typeof reply !== 'function') return;
        const member = currentMember();
        if (!member || typeof claim !== 'boolean') return reply(fail('Join a team to change your role.'));
        if (!allowAction()) return reply(fail('Please wait a moment and try again.'));
        const isSpymaster = role(member) === 'spymaster';
        if (claim !== isSpymaster) {
          const holder = spymaster[member.team];
          if (claim && holder && members.get(holder)?.player.sockets.size) {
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
    },
    joined(socket: SetupSocket, player: LobbyPlayer, wasOffline: boolean) {
      const member = members.get(player.id)!;
      socket.emit('pictures:assignment', assignment(member));
      if (wasOffline) publish();
    },
    disconnected(_socket: SetupSocket, player: LobbyPlayer) {
      if (!player.sockets.size) publish();
    },
    canForgetPlayers: () => true,
    forgetPlayer(id: string) {
      const member = members.get(id);
      if (member) release(member);
      members.delete(id);
    },
    dispose() {
      members.clear();
      spymaster.red = spymaster.blue = undefined;
    },
  };
}
