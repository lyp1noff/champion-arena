export const TOURNAMENT_STATUS = {
  DRAFT: "draft",
  UPCOMING: "upcoming",
  STARTED: "started",
  FINISHED: "finished",
} as const;

export type TOURNAMENT_STATUS = (typeof TOURNAMENT_STATUS)[keyof typeof TOURNAMENT_STATUS];

export const APPLICATION_STATUS = {
  PENDING: "pending",
  APPROVED: "approved",
  RETURNED: "returned",
  REJECTED: "rejected",
  WITHDRAWN: "withdrawn",
} as const;
export type APPLICATION_STATUS = (typeof APPLICATION_STATUS)[keyof typeof APPLICATION_STATUS];

export const ROUND_TYPE = {
  FINAL: "final",
  SEMIFINAL: "semifinal",
  QUARTERFINAL: "quarterfinal",
  ROUND: "round",
} as const;

export type ROUND_TYPE = (typeof ROUND_TYPE)[keyof typeof ROUND_TYPE];

export const MATCH_STATUS = {
  NOT_STARTED: "not_started",
  STARTED: "started",
  FINISHED: "finished",
} as const;

export type MATCH_STATUS = (typeof MATCH_STATUS)[keyof typeof MATCH_STATUS];

export const BRACKET_STATUS = {
  PENDING: "pending",
  STARTED: "started",
  FINISHED: "finished",
} as const;

export type BRACKET_STATUS = (typeof BRACKET_STATUS)[keyof typeof BRACKET_STATUS];

export interface Athlete {
  id: number;
  last_name: string;
  first_name: string;
  gender: string;
  birth_date: string;
  age: string;
  coaches_id: number[];
  coaches_last_name: string[];
}

export type AthleteCreate = Omit<Athlete, "id" | "coaches_last_name" | "age">;
export type AthleteUpdate = Partial<AthleteCreate>;

export interface Tournament {
  id: number;
  name: string;
  location: string;
  status: TOURNAMENT_STATUS;
  start_date: string;
  end_date: string;
  registration_start_date: string;
  registration_end_date: string;
  image_url: string;
  /** Set once Tatami took the bootstrap snapshot; closes coach registration. */
  bootstrapped_at?: string | null;
}

export type TournamentCreate = Omit<Tournament, "id" | "status" | "image_url"> & {
  image_url?: string;
};

export type TournamentUpdate = Partial<TournamentCreate>;

export interface Application {
  athlete_id: number;
  category_id: number;
  tournament_id: number;
}

export interface ApplicationResponse extends Application {
  id: number;
  status: APPLICATION_STATUS;
  comment: string | null;
  review_comment: string | null;
  /** Coach who submitted it from the cabinet; null when entered by the admin. */
  coach_id: number | null;
  created_at: string;
  updated_at: string;
  athlete: Athlete;
  category: Category;
  events: ApplicationEvent[];
}

export type ApplicationReviewAction = "return" | "reject" | "unapprove" | "reopen";

export type Participant = {
  id: number;
  athlete_id: number;
  seed: number;
  last_name: string;
  first_name: string;
  coaches_last_name: string[];
};

export type BracketType = "round_robin" | "single_elimination";
export type Bracket = {
  id: number;
  tournament_id: number;
  category: string;
  type: BracketType;
  group_id?: number;
  display_name?: string;
  status: BRACKET_STATUS;
  version?: number;
  participants: Participant[];
  place_1?: BracketMatchAthlete | null;
  place_2?: BracketMatchAthlete | null;
  place_3_a?: BracketMatchAthlete | null;
  place_3_b?: BracketMatchAthlete | null;
  /** Round robin group table, ordered by position; null for single elimination. */
  standings?: StandingRow[] | null;
};

export type TieBreak =
  | "head_to_head"
  | "scored"
  | "conceded"
  | "ippon_for"
  | "ippon_against"
  | "wazaari_for"
  | "wazaari_against";

export interface StandingRow {
  athlete_id: number;
  position: number;
  bouts: number;
  wins: number;
  draws: number;
  losses: number;
  /** Group points: win 3, draw with points 1, scoreless draw 0. */
  points: number;
  scored: number;
  conceded: number;
  ippon_for: number | null;
  ippon_against: number | null;
  wazaari_for: number | null;
  wazaari_against: number | null;
  /** Criterion that separated this athlete from others with the same wins. */
  tie_break: TieBreak | null;
  /** No criterion separated the tie: the athletes share the position. */
  unresolved: boolean;
}
export type BracketUpdate = Partial<Bracket>;

export interface CoachAccount {
  user_id: number;
  username: string;
  is_active: boolean;
  password_set: boolean;
  /** Expiry of the currently valid invite/reset link, if any. */
  link_expires_at: string | null;
}

export interface Coach {
  id: number;
  first_name: string;
  last_name: string;
  athlete_count: number;
  account?: CoachAccount | null;
}

export interface PasswordLink {
  account: CoachAccount;
  token: string;
  expires_at: string;
}

export interface CurrentUser {
  username: string;
  role: "admin" | "coach" | string;
  coach_id: number | null;
}

export interface PasswordTokenInfo {
  username: string;
  purpose: "invite" | "reset";
  expires_at: string;
}

export type CoachInput = Pick<Coach, "first_name" | "last_name">;

export type BracketMatchAthlete = {
  id: number;
  first_name: string;
  last_name: string;
  coaches_last_name: string[];
};

export type Match = {
  id: string;
  round_type: ROUND_TYPE | string;
  stage?: "main" | "repechage";
  repechage_side?: "A" | "B" | null;
  repechage_step?: number | null;
  athlete1: BracketMatchAthlete | null;
  athlete2: BracketMatchAthlete | null;
  winner: BracketMatchAthlete | null;
  score_athlete1: number | null;
  score_athlete2: number | null;
  status: MATCH_STATUS;
  started_at?: string | null;
  ended_at?: string | null;
};

export type BracketMatch = {
  id: string;
  round_number: number;
  position: number;
  match: Match;
};

export type BracketMatches = BracketMatch[];

export type BracketMatchesFull = {
  category: string;
  type: BracketType;
  group_id?: number;
  display_name?: string;
  status: BRACKET_STATUS;
  bracket_id: number;
  matches: BracketMatch[];
};

export interface Category {
  id: number;
  name: string;
  min_age: number;
  max_age: number;
  gender: "male" | "female" | "any";
}

export type CategoryCreate = Omit<Category, "id">;

export interface ParticipantMove {
  participant_id: number;
  from_bracket_id: number;
  to_bracket_id: number;
}

export interface ParticipantReorder {
  bracket_id: number;
  participant_updates: Array<{ participant_id: number; new_seed: number }>;
}

export interface BracketCreate {
  tournament_id: number;
  category_id: number;
  group_id?: number;
  type?: string;
}

export interface BracketDelete {
  target_bracket_id?: number;
}

export type TimetableEntryType = "bracket" | "break" | "custom";

export interface TimetableEntry {
  id: number;
  tournament_id: number;
  entry_type: TimetableEntryType;
  day: number;
  tatami: number;
  start_time: string;
  end_time: string;
  order_index: number;
  title?: string | null;
  notes?: string | null;
  bracket_id?: number | null;
  bracket_display_name?: string | null;
  bracket_type?: BracketType | null;
}

// export interface CategoryCreate {
//   name: string;
//   age: number;
//   gender: string;
// }

// export type BracketWithCategory = {
//   bracket_id: number;
//   category: string;
//   matches: BracketMatch[];
// };

// --- Coach cabinet ---

export type CoachApplicationStatus = "pending" | "approved" | "returned" | "rejected" | "withdrawn";

export interface CoachAthlete {
  id: number;
  last_name: string;
  first_name: string;
  gender: "male" | "female" | string;
  birth_date: string | null;
  coaches_last_name: string[];
}

export interface CoachAthleteInput {
  last_name: string;
  first_name: string;
  gender: "male" | "female";
  birth_date: string;
}

/** Minimal view of any club athlete (no full birth date). */
export interface ClubAthlete {
  id: number;
  last_name: string;
  first_name: string;
  birth_year: number | null;
  coaches_last_name: string[];
  is_mine: boolean;
}

export interface CoachTournament {
  id: number;
  name: string;
  location: string;
  start_date: string;
  end_date: string;
  registration_start_date: string | null;
  registration_end_date: string | null;
  status: string;
  registration_open: boolean;
  my_applications: number;
}

export interface CoachCategory {
  id: number;
  name: string;
  min_age: number;
  max_age: number;
  gender: string;
}

export interface ApplicationEvent {
  actor: string;
  action: string;
  from_status: string | null;
  to_status: string;
  comment: string | null;
  created_at: string;
}

export interface CoachApplication {
  id: number;
  tournament_id: number;
  status: CoachApplicationStatus;
  comment: string | null;
  review_comment: string | null;
  athlete: { id: number; last_name: string; first_name: string; gender: string; birth_date: string | null };
  category: { id: number; name: string };
  created_at: string;
  updated_at: string;
  events: ApplicationEvent[];
  is_mine: boolean;
}
