import {
  PICTURE_CARD_COUNT, type PictureClue, type PictureClueIntent, type PictureKey, type PicturePlay,
  type PictureReveal, type PictureSelectIntent, type PictureTeam, type PictureVote,
} from '../shared/codenames-pictures.js';

const CONSENSUS_MS = 3000;
const otherTeam = (team: PictureTeam): PictureTeam => team === 'red' ? 'blue' : 'red';
type Voter = Pick<PictureVote, 'id' | 'nickname'>;

// The room handles authentication, timeouts and socket delivery. This round owns the rules.
export class PicturesRound {
  private turn = 1;
  private step = 1;
  private team: PictureTeam;
  private clue: PictureClue | null = null;
  private guessesLeft = 0;
  private winner: PictureTeam | null = null;
  private votes = new Map<string, PictureVote>();
  private pending: { card: number; deadline: number; step: number } | null = null;
  private revealed: PictureReveal[] = [];

  constructor(private readonly key: PictureKey) { this.team = key.startingTeam; }

  get activeTeam() { return this.team; }
  get deadline() { return this.pending?.deadline ?? null; }

  private clearSelections() {
    this.step++;
    this.pending = null;
    for (const vote of this.votes.values()) {
      vote.card = null;
      vote.revision = 0;
    }
  }

  setOperatives(voters: Voter[]) {
    if (this.winner || (voters.length === this.votes.size && voters.every(voter => this.votes.has(voter.id)))) return false;
    this.votes = new Map(voters.map(voter => [voter.id, { ...voter, card: null, revision: 0 }]));
    this.clearSelections();
    return true;
  }

  submitClue(intent: PictureClueIntent): string | undefined {
    if (this.winner || this.clue || intent?.turn !== this.turn) return 'This turn is not waiting for that clue.';
    const word = typeof intent.word === 'string' && intent.word.length <= 40 ? intent.word.trim() : '';
    if (!/^[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*$/u.test(word)
      || !Number.isInteger(intent.count) || intent.count < 1 || intent.count > 8) {
      return 'Enter one word and a count from 1 to 8.';
    }
    this.clue = { word, count: intent.count };
    this.guessesLeft = intent.count + 1;
    this.clearSelections();
  }

  private agreedCard() {
    const card = this.votes.values().next().value?.card;
    return card != null && [...this.votes.values()].every(v => v.card === card) ? card : null;
  }

  select(id: string, intent: PictureSelectIntent, now: number): string | undefined {
    const vote = this.votes.get(id);
    if (!this.clue || this.winner || !vote || intent?.step !== this.step || intent.revision !== vote.revision) {
      return 'That selection is no longer current.';
    }
    const card = intent.card;
    if (!Number.isInteger(card) || card < 1 || card > PICTURE_CARD_COUNT || this.revealed.some(r => r.card === card)) {
      return 'Choose an unrevealed card.';
    }
    vote.card = vote.card === card ? null : card;
    vote.revision++;
    const agreed = this.agreedCard();
    this.pending = agreed === null ? null : { card: agreed, deadline: now + CONSENSUS_MS, step: this.step };
  }

  commitDue(now: number) {
    const pending = this.pending;
    if (!pending || now < pending.deadline) return false;
    this.pending = null;
    if (this.winner || !this.clue || pending.step !== this.step || this.agreedCard() !== pending.card
      || this.revealed.some(r => r.card === pending.card)) return false;

    const role = this.key.cells[pending.card - 1];
    this.revealed.push({ card: pending.card, role });
    this.guessesLeft--;
    this.clearSelections();
    if (role === 'assassin') this.winner = otherTeam(this.team);
    else if ((role === 'red' || role === 'blue')
      && !this.key.cells.some((cell, index) => cell === role && !this.revealed.some(r => r.card === index + 1))) {
      this.winner = role;
    } else if (role !== this.team || this.guessesLeft === 0) {
      this.team = otherTeam(this.team);
      this.turn++;
      this.clue = null;
      this.guessesLeft = 0;
      this.votes.clear();
    }
    if (this.winner) this.votes.clear();
    return true;
  }

  snapshot(now: number): PicturePlay {
    return {
      turn: this.turn, step: this.step, activeTeam: this.team,
      stage: this.winner ? 'finished' : this.clue ? 'guess' : 'clue',
      clue: this.clue, guessesLeft: this.guessesLeft, winner: this.winner,
      votes: [...this.votes.values()].map(vote => ({ ...vote })),
      countdown: this.pending ? { card: this.pending.card, seconds: Math.max(1, Math.ceil((this.pending.deadline - now) / 1000)) } : null,
      // Project revealed cells only. Never copy or spread key state into this payload.
      revealed: [...this.revealed],
    };
  }
}
