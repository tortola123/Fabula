export type BoardType = "storyboard" | "map" | "steps" | "flow" | "vision";
export type PictureStyle = "photos" | "cartoons" | "sketch" | "icons";
export type EquationMode = "drawn" | "typed" | "pen";
export type SceneLayout = "title" | "steps" | "picture";

export interface Settings {
  engine: "builtin" | "voiceos"; // who understands speech and draws: Fabula's own AI, or VoiceOS
  pictureStyle: PictureStyle; // default for new boards
  equations: EquationMode;
  autoConnect: boolean; // draw arrows on "because", "leads to", "so"
  newSceneOnPause: boolean;
  newSceneOnNext: boolean;
  appLanguage: string; // e.g. "en"
  speakLanguage: string; // "auto" or a language code
  interpret: boolean;
  targets: string[]; // languages listeners can pick
  captionsOnBoard: boolean;
  spokenVoice: boolean;
  translatePictures: boolean;
  showOriginal: boolean;
  saveTranscripts: boolean;
  askOtherSpeakers: boolean;
  reduceMotion: boolean;
  largeCaptions: boolean;
}

export interface Session {
  listening: boolean; // a session is running
  paused: boolean; // VoiceOS drawing is refused while paused
  elapsedMs: number; // time listened before the current run
  runningSince?: number; // when the current (unpaused) run started
}

export interface Caption {
  id: string;
  text: string;
  at: number;
  source: "voiceos" | "browser";
  final: boolean;
}

// Fabula's built-in drawing AI (speech -> board actions).
export interface BrainStatus {
  configured: boolean; // an AI key is set in .env.local
  provider?: string; // "groq" | "gemini" | "openrouter" | "ollama"
  model?: string;
  busy: boolean; // turning speech into drawing right now
  error?: string; // last problem, shown to the user
  lastAt?: number; // last successful drawing
  lastActions?: string[]; // what it just did, e.g. ["add_scene: The Storm"]
}

export interface Presentation {
  index: number; // scene on screen
  black: boolean;
  frozen: boolean;
  durationMin: number;
  startedAt?: number;
}

// An AI-generated picture attached to a panel or vision tile.
export interface Picture {
  status: "pending" | "ready" | "failed";
  prompt: string; // what the picture should show
  search?: string; // keywords used to find it on the internet
  url?: string; // /api/image/<file>, or a hotlinked Unsplash / Iconify URL
  source?: "unsplash" | "openverse" | "wikimedia" | "gemini" | "iconify";
  style?: PictureStyle; // style it was found for
  credit?: string; // photographer/artist + licence, shown on the picture
  link?: string; // photographer / original page of the picture
  sourceLink?: string; // e.g. unsplash.com
}

export type NodeRole = "problem" | "cause" | "effect" | "fix" | "actor" | "idea";

export interface Panel {
  id: string;
  kind: "panel";
  title: string;
  caption: string;
  emoji?: string;
  characters?: string[];
  mood?: "calm" | "tense" | "happy" | "sad" | "dark" | "epic";
  image?: Picture;
  layout?: SceneLayout;
  points?: ScenePoint[]; // "steps" layout: up to 3 sub-pictures
  notes?: string[]; // speaker notes, saved from what was said during this scene
  createdAt: number;
}

export interface ScenePoint {
  text: string;
  image?: Picture;
}

export interface MapNode {
  id: string;
  kind: "node";
  label: string;
  role: NodeRole;
  detail?: string;
  image?: Picture; // small icon on the sticky
  createdAt: number;
}

export interface Step {
  id: string;
  kind: "step";
  title: string;
  math?: string;
  explanation?: string;
  createdAt: number;
}

export interface Stage {
  id: string;
  kind: "stage";
  label: string;
  detail?: string;
  owner?: string;
  image?: Picture;
  createdAt: number;
}

// A tile on a vision board: one big AI picture with a handwritten caption.
export interface Tile {
  id: string;
  kind: "tile";
  caption: string;
  image: Picture;
  createdAt: number;
}

export type Item = Panel | MapNode | Step | Stage | Tile;

export interface Link {
  id: string;
  from: string; // item id
  to: string; // item id
  label?: string;
}

export interface Gap {
  id: string;
  text: string;
  resolved: boolean;
  createdAt: number;
}

// A freehand pen / highlighter stroke drawn on the board (board pixel coordinates).
export interface InkStroke {
  id: string;
  color: string;
  width: number;
  highlighter?: boolean;
  points: number[]; // x0, y0, x1, y1, ...
}

export interface Board {
  id: string;
  title: string;
  type: BoardType;
  summary?: string;
  answer?: string;
  items: Item[];
  links: Link[];
  gaps: Gap[];
  ink?: InkStroke[];
  folder?: string;
  style?: PictureStyle;
  equations?: EquationMode;
  pickedByUser?: boolean; // made in the app (not by VoiceOS); while empty, VoiceOS fills it instead of making another
  autoKind?: boolean; // made with "New board" (kind not chosen yet): VoiceOS may change its kind, e.g. to a storyboard for a story
  updatedAt: number;
}

export interface BoardSummary {
  id: string;
  title: string;
  type: BoardType;
  summary?: string;
  updatedAt: number;
  count: number; // number of items
  cover?: string; // first ready picture, for the home screen
  folder?: string;
}

export interface FabulaState {
  board: Board | null;
  history: BoardSummary[];
  settings: Settings;
  session: Session;
  captions: Caption[];
  present: Presentation;
  voiceosSeenAt?: number; // last time VoiceOS talked to Fabula
  brain: BrainStatus;
  lastEvent?: { action: string; at: number; label?: string };
}
