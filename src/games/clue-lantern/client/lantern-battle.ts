import { mountTeamVictory } from '../../../client/celebration/team-victory.js';
import { LANTERN_TEAMS, type LanternBattleView, type LanternLaneView, type LanternMember } from '../shared/lantern.js';
import { localizedTeam, clock, element, escape, flame, guesser, outcomeLabels, renderCards, reviewProgress, nextVoteLabel, writersFor } from './lantern-view.js';
import './battle.css';

function memberList(players: LanternMember[], label: string) {
  return `<ul class="lantern-team-members" aria-label="${label}">${players.map(player => `
    <li data-online="${player.online}"><i aria-hidden="true"></i><b>${escape(player.nickname)}</b><small>${player.online ? 'Prisijungęs' : 'Atsijungęs'}</small></li>`).join('')}</ul>`;
}

export function renderTeams(roster: LanternMember[]) {
  const unassigned = roster.filter(p => !p.team);
  return LANTERN_TEAMS.map(team => {
    const players = roster.filter(p => p.team === team);
    return `<section class="lantern-team-lobby" data-team="${team}"><h3>${localizedTeam(team)} <span>${players.length}</span></h3>
      ${players.length ? memberList(players, `${localizedTeam(team)} players`) : '<p>Žaidėjų nėra / No players</p>'}</section>`;
  }).join('') + (unassigned.length ? `<p class="lantern-unassigned">Choosing a team: ${unassigned.map(p => escape(p.nickname)).join(' · ')}</p>` : '');
}

const phases = { writing: 'Rašo / Writing', review: 'Peržiūra / Review', guessing: 'Spėja / Guessing', result: 'Rezultatas / Result', waiting: 'Laukia / Waiting' };
const timerIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2" stroke-linecap="round"/></svg>';

function roundContent(lane: LanternLaneView) {
  if (lane.phase === 'waiting') return `<div class="lantern-battle-wait">${flame}
    <h3>Laukiama / Waiting</h3><p>Reikia 2 narių. Laikas nesustoja. / Need 2 teammates.</p></div>`;
  const round = lane.round!;
  if (lane.phase === 'guessing') return `<div class="lantern-battle-clues">
    <p class="lantern-kicker">Užuominos / Clues</p><div class="lantern-rail">${renderCards(round.cards)}</div>
    <p class="lantern-footnote">Vienas spėjimas telefone / One guess</p></div>`;
  if (lane.phase === 'result' && round.result) {
    const { target, outcome, earned, guess } = round.result;
    return `<div class="lantern-battle-answer"><p class="lantern-kicker">${outcomeLabels[outcome]} · +${earned}</p>
      <h3><span lang="lt">${escape(target.lt)}</span><span lang="en">${escape(target.en)}</span></h3>
      <p>${guess === null ? 'No final guess' : `Final guess: <b>${escape(guess)}</b>`}</p>
      <p class="lantern-footnote">Balsuokite telefone / Vote</p></div>`;
  }
  const reviewing = lane.phase === 'review';
  const writers = writersFor(lane);
  return `<div class="lantern-battle-work">
    <div class="lantern-battle-lamp">${flame}</div>
    <div><p class="lantern-kicker">${reviewing ? 'Tikrinamos užuominos / Review' : 'Po vieną žodį / One word'}</p>
      <ul class="lantern-envelopes" aria-label="${reviewing ? 'Writer readiness' : 'Writer progress'}">${writers.map(p => {
    const marked = reviewing ? p.approved : p.submitted;
    return `<li ${marked ? 'data-sealed' : ''}><div class="lantern-envelope" aria-hidden="true"><span>${marked ? '✓' : '✦'}</span></div>
          <strong>${escape(p.nickname)}</strong><small>${!p.online ? 'Atsijungęs' : reviewing ? (marked ? 'Patvirtino' : 'Tikrina') : (marked ? 'Pateikta' : 'Rašo')}</small></li>`;
  }).join('')}</ul>
      <p class="lantern-battle-progress">${reviewing ? reviewProgress(lane) : `${writers.filter(p => p.submitted).length} of ${writers.length} writers submitted`}</p>
    </div></div>`;
}

export function mountLanternBattle(root: HTMLElement) {
  root.innerHTML = `<div class="lantern-battle-lanes">${LANTERN_TEAMS.map(team => `
    <section class="lantern-battle-lane lantern-panel edge-glow" data-team="${team}" aria-label="${localizedTeam(team)}">
      <span class="edge-glow-sweep" aria-hidden="true"></span>
      <header class="lantern-battle-head">
        <h2>${localizedTeam(team)} <strong data-lane-score aria-label="Score">0</strong></h2>
        <div><span class="lantern-phase-badge" data-lane-phase></span>
          <span class="lantern-phase-time" hidden>${timerIcon}<strong class="lantern-clock" data-lane-clock role="timer" aria-label="${localizedTeam(team)} phase time remaining"></strong></span></div>
      </header>
      <p class="lantern-battle-round" data-lane-round></p>
      <div class="lantern-battle-paper" data-lane-body></div>
      <footer><p class="lantern-vote-status" data-lane-votes role="status" hidden></p><div data-lane-roster></div>
        <button type="button" class="lantern-secondary" data-battle-action="${team}" hidden>Finish ${localizedTeam(team)} review…</button>
      </footer>
    </section>`).join('')}</div>
    <section class="lantern-battle-victory" aria-labelledby="victory-title" hidden></section>
    <div class="lantern-stage-controls lantern-battle-results-controls" hidden>
      <button type="button" class="lantern-primary" data-battle-action="replay">Dar kartą / Replay</button>
      <button type="button" class="lantern-secondary" data-battle-action="lobby">Į laukiamąjį / Lobby</button>
    </div>`;
  const live = element(root, '.lantern-battle-lanes');
  const controls = element(root, '.lantern-battle-results-controls');
  const victory = mountTeamVictory(element(root, '.lantern-battle-victory'), 'Clue Lantern');
  const lanes = LANTERN_TEAMS.map(team => {
    const panel = element(root, `[data-team="${team}"]`);
    const localClock = clock(element(panel, '[data-lane-clock]'));
    let key = '';
    return {
      offline() { localClock(); },
      render(battle: LanternBattleView | undefined, serverNow: number, host: boolean, busy: boolean) {
        const lane = battle?.teams[team];
        const round = lane?.round;
        panel.toggleAttribute('data-edge-glow', lane?.phase === 'guessing');
        element(panel, '.lantern-phase-time').hidden = (round?.deadline == null && round?.pausedMs === undefined) || lane?.phase === 'result';
        localClock(round?.deadline, serverNow, `${round?.key}:${lane?.phase}`, round?.pausedMs);
        const recovery = element<HTMLButtonElement>(panel, '[data-battle-action]');
        recovery.hidden = !host || lane?.phase !== 'review';
        recovery.disabled = busy;
        const votes = element(panel, '[data-lane-votes]');
        votes.hidden = !round?.next;
        votes.textContent = round?.next ? nextVoteLabel(round.next) + (round.next.total < 2 ? ' · Waiting for teammates' : '') : '';
        if (!lane) { key = ''; return; }
        element(panel, '[data-lane-score]').textContent = String(battle?.scores[team] ?? 0);
        element(panel, '[data-lane-phase]').textContent = round?.pausedMs !== undefined ? '⏸ Laukiama / Paused' : phases[lane.phase];
        const chosen = guesser(lane);
        element(panel, '[data-lane-round]').textContent = round
          ? `Raundas ${round.number} · Spėjikas: ${chosen?.nickname ?? '—'}${chosen && !chosen.online ? ' (offline)' : ''}` : 'Between rounds';
        const updated = JSON.stringify([round?.key, lane.phase, lane.roster]);
        if (key !== updated) {
          key = updated;
          element(panel, '[data-lane-body]').innerHTML = roundContent(lane);
          element(panel, '[data-lane-roster]').innerHTML = memberList(lane.roster, `${localizedTeam(team)} connections`);
        }
      },
    };
  });

  return {
    render(battle: LanternBattleView | undefined, serverNow: number, host: boolean, busy: boolean) {
      const finished = Boolean(battle && battle.deadline === null);
      root.hidden = !battle;
      live.hidden = !battle || finished;
      controls.hidden = !host || !finished;
      for (const button of controls.querySelectorAll('button')) button.disabled = busy;
      lanes.forEach(lane => lane.render(battle, serverNow, host, busy));
      victory(battle && { ...battle, phase: finished ? 'finished' : 'playing' });
    },
    offline() { lanes.forEach(lane => lane.offline()); },
  };
}
