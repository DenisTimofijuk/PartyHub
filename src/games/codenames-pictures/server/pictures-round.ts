import {
  PICTURE_CARD_COUNT, type PictureChoice, type PictureClue, type PictureClueIntent, type PictureKey, type PicturePlay,
  type PictureResult, type PictureReveal, type PictureSelectIntent, type PictureTeam, type PictureVote,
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
  private result: PictureResult | null = null;
  private votes = new Map<string, PictureVote>();
  private pending: { choice: PictureChoice; deadline: number; step: number } | null = null;
  private revealed: PictureReveal[] = [];

  private remainingAgents: Record<PictureTeam, number>;

  constructor(private readonly key: PictureKey, private readonly roundId: number,
    private readonly pictures: readonly string[] | null = null) {
    this.team = key.startingTeam;
    this.remainingAgents = {
      red: key.cells.filter(cell => cell === 'red').length,
      blue: key.cells.filter(cell => cell === 'blue').length,
    };
  }

  get finished() { return this.result !== null; }
  get activeTeam() { return this.team; }
  get deadline() { return this.pending?.deadline ?? null; }

  private get canEndTurn() {
    return !this.finished && this.clue !== null && this.guessesLeft < this.clue.count + 1;
  }

  private clearSelections() {
    this.step++;
    this.pending = null;
    for (const vote of this.votes.values()) {
      vote.choice = null;
      vote.revision = 0;
    }
  }

  setOperatives(voters: Voter[]) {
    if (this.finished || (voters.length === this.votes.size && voters.every(voter => this.votes.has(voter.id)))) return false;
    this.votes = new Map(voters.map(voter => [voter.id, { ...voter, choice: null, revision: 0 }]));
    this.clearSelections();
    return true;
  }

  submitClue(intent: PictureClueIntent): string | undefined {
    if (this.finished || this.clue || intent?.roundId !== this.roundId || intent.turn !== this.turn) return 'This turn is not waiting for that clue.';
    const word = typeof intent.word === 'string' && intent.word.length <= 40 ? intent.word.trim() : '';
    if (!/^[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*$/u.test(word)
      || !Number.isInteger(intent.count) || intent.count < 1 || intent.count > 8) {
      return 'Enter one word and a count from 1 to 8.';
    }
    this.clue = { word, count: intent.count };
    this.guessesLeft = intent.count + 1;
    this.clearSelections();
  }

  private agreedChoice() {
    const choice = this.votes.values().next().value?.choice;
    return choice != null && [...this.votes.values()].every(v => v.choice === choice) ? choice : null;
  }

  private validChoice(choice: PictureChoice) {
    return choice === 'end-turn' ? this.canEndTurn
      : Number.isInteger(choice) && choice >= 1 && choice <= PICTURE_CARD_COUNT
        && !this.revealed.some(reveal => reveal.card === choice);
  }

  private nextTurn() {
    this.clearSelections();
    this.team = otherTeam(this.team);
    this.turn++;
    this.clue = null;
    this.guessesLeft = 0;
    this.votes.clear();
  }

  select(id: string, intent: PictureSelectIntent, now: number): string | undefined {
    const vote = this.votes.get(id);
    if (!this.clue || this.finished || !vote || intent?.roundId !== this.roundId
      || intent.step !== this.step || intent.revision !== vote.revision) {
      return 'That selection is no longer current.';
    }
    const { choice } = intent;
    if (!this.validChoice(choice)) {
      return choice === 'end-turn' ? 'Make at least one guess before ending the turn.' : 'Choose an unrevealed card.';
    }
    vote.choice = vote.choice === choice ? null : choice;
    vote.revision++;
    const agreed = this.agreedChoice();
    this.pending = agreed === null ? null : { choice: agreed, deadline: now + CONSENSUS_MS, step: this.step };
  }

  commitDue(now: number) {
    const pending = this.pending;
    if (!pending || now < pending.deadline) return false;
    this.pending = null;
    const { choice } = pending;
    if (this.finished || !this.clue || pending.step !== this.step || this.agreedChoice() !== choice
      || !this.validChoice(choice)) return false;

    if (choice === 'end-turn') {
      this.nextTurn();
      return true;
    }

    const role = this.key.cells[choice - 1];
    this.revealed.push({ card: choice, role });
    this.guessesLeft--;
    if (role === 'assassin') this.result = { winner: otherTeam(this.team), reason: 'assassin' };
    else if ((role === 'red' || role === 'blue') && --this.remainingAgents[role] === 0) {
      this.result = { winner: role, reason: 'agents' };
    }

    if (this.finished) {
      this.guessesLeft = 0;
      this.clearSelections();
      this.votes.clear();
    } else if (role !== this.team || this.guessesLeft === 0) {
      this.nextTurn();
    } else {
      this.clearSelections();
    }
    return true;
  }

  snapshot(now: number): PicturePlay {
    return {
      pictures: this.pictures, roundId: this.roundId, turn: this.turn, step: this.step, activeTeam: this.team,
      stage: this.finished ? 'finished' : this.clue ? 'guess' : 'clue',
      clue: this.clue, guessesLeft: this.guessesLeft, result: this.result,
      canEndTurn: this.canEndTurn, remainingAgents: { ...this.remainingAgents },
      votes: [...this.votes.values()].map(vote => ({ ...vote })),
      countdown: this.pending ? { choice: this.pending.choice, seconds: Math.max(1, Math.ceil((this.pending.deadline - now) / 1000)) } : null,
      // Project revealed cells only. Never copy or spread key state into this payload.
      revealed: [...this.revealed],
    };
  }
}
